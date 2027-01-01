import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import type { PdfSdk } from "../src/pdf-sdk.js";

const HEADER = "%PDF-";
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

/**
 * The vendor's SDK kept to what the editor uses, over documents that are plain
 * text after a PDF header. Its viewport is a field: what is typed into it is one
 * edit, appended on saving as an incremental update is.
 */
class InMemoryDocument {
  private original?: Uint8Array;
  private history: { revision: string; text: string }[] = [];
  private position = 0;
  private revisions = 0;
  private tool: ReturnType<PdfSdk["useInteractionTool"]>;
  private readonly listeners = new Set<() => void>();
  version = 0;

  constructor(tool: ReturnType<PdfSdk["useInteractionTool"]>) {
    this.tool = tool;
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  private change() {
    this.version += 1;
    for (const listener of this.listeners) listener();
  }

  readonly load = async (bytes: Uint8Array) => {
    if (!text(bytes).startsWith(HEADER)) throw new Error("The PDF header was not found");
    this.original = bytes;
    this.history = [{ revision: this.mint(), text: "" }];
    this.position = 0;
    this.change();
  };
  private mint() {
    return `revision-${++this.revisions}`;
  }

  get status() {
    return this.original ? ("ready" as const) : ("initial" as const);
  }
  readonly revision = () => this.history[this.position]?.revision;
  get content() {
    return text(this.original!) + this.history[this.position]!.text;
  }
  readonly type = (added: string) => {
    const typed = this.history[this.position]!.text + added;
    this.history = [...this.history.slice(0, this.position + 1), { revision: this.mint(), text: typed }];
    this.position += 1;
    this.change();
  };

  get canUndo() {
    return this.position > 0;
  }
  get canRedo() {
    return this.position < this.history.length - 1;
  }
  readonly undo = () => this.move(-1);
  readonly redo = () => this.move(1);
  private move(by: number) {
    this.position += by;
    this.change();
  }

  get interactionTool() {
    return this.tool;
  }
  readonly setInteractionMode: ReturnType<PdfSdk["useSetInteractionMode"]> = (tool) => {
    this.tool = tool;
    this.change();
  };

  /** The document as it stands at the call: an edit made after it is in no later part of it. */
  readonly prepare = async () =>
    this.position === 0 ? this.original! : new TextEncoder().encode(this.content);
}

export interface InMemoryPdfSdk {
  sdk: PdfSdk;
  /** The text of each file handed to the user, in order. */
  downloads: string[];
  /** What `prepareDocument` waits for once it has the bytes; a rejection is its failure. */
  preparation: () => Promise<void>;
}

export function inMemoryPdfSdk(): InMemoryPdfSdk {
  const downloads: string[] = [];
  const LicenseKey = createContext("");
  const OpenDocument = createContext<InMemoryDocument | undefined>(undefined);
  const useDocument = () => {
    const document = useContext(OpenDocument);
    if (!document) throw new Error("Used outside PdfProviders");
    useSyncExternalStore(document.subscribe, () => document.version);
    return document;
  };

  const given: InMemoryPdfSdk = { sdk: undefined!, downloads, preparation: async () => undefined };
  const sdk: PdfSdk = (given.sdk = {
    CONTENT_POLICY_PRESET: {
      PDF_PRINTER: { text: "readonly", annotations: "readonly", links: "interactive", widgets: "readonly" },
      PDF_VIEWER: { text: "readonly", annotations: "readonly", links: "interactive", widgets: "interactive" },
      PDF_EDITOR: { text: "editable", annotations: "editable", links: "editable", widgets: "editable" },
    },
    PdfProviders: ({ children, licenseKey = "", initialInteractionTool = { type: "select" } }: { children?: ReactNode; licenseKey?: string; initialInteractionTool?: ReturnType<PdfSdk["useInteractionTool"]> }) => {
      const document = useMemo(() => new InMemoryDocument(initialInteractionTool), []);
      return (
        <LicenseKey.Provider value={licenseKey}>
          <OpenDocument.Provider value={document}>{children}</OpenDocument.Provider>
        </LicenseKey.Provider>
      );
    },
    Viewport: function Viewport() {
      const document = useDocument();
      const licenseKey = useContext(LicenseKey);
      if (document.status !== "ready") throw new Error("No document is loaded");
      return (
        <>
          <output aria-label="Pages">{document.content}</output>
          <output aria-label="Licensed to" data-key={licenseKey} />
          <input aria-label="Type on the page" value="" onChange={(event) => document.type(event.target.value)} />
        </>
      );
    } as unknown as PdfSdk["Viewport"],
    useDocumentRevision: () => useDocument().revision(),
    useDocumentRevisionGetter: () => useDocument().revision,
    useDocumentSaving: () => {
      const { prepare } = useDocument();
      return {
        prepareDocument: async () => {
          const bytes = await prepare();
          await given.preparation();
          return bytes;
        },
        downloadDocument: async () => void downloads.push(text(await prepare())),
        preparePageImages: async () => {
          throw new Error("Page images are not kept by the in-memory SDK");
        },
      };
    },
    useInteractionTool: () => useDocument().interactionTool,
    useLoadPdf: () => {
      const document = useDocument();
      return [{ status: document.status }, document.load];
    },
    useSetInteractionMode: () => useDocument().setInteractionMode,
    useUndoRedo: () => {
      const { canUndo, canRedo, undo, redo } = useDocument();
      return { canUndo, canRedo, undo, redo };
    },
    useViewportAutoFitScale: () => undefined,
  });
  return given;
}
