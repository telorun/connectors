import type { Host } from "@telorun/ui-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ConditionalSave, type SaveOutcome } from "./conditional-save.js";
import type { Deadline, StoredDocument } from "./document-address.js";
import { LOADING, withStatus } from "./message.js";
import type { PdfSdk } from "./pdf-sdk.js";

export const SELECT = { type: "select" } as const;
const ADD_TEXT = { type: "addText" } as const;

/** Where the last save stands; `settled` when none failed. */
type SaveState =
  | { phase: "settled" }
  | { phase: "saving" }
  | { phase: "conflict" }
  | { phase: "refused"; answer?: number; changed?: boolean };

/** One document open in the SDK, under its bar. Drawn within the SDK's provider, whose hooks it reads. */
export function OpenDocument({
  url,
  document,
  moved,
  host,
  sdk,
  deadline,
  onUnsaved,
  onUnreadable,
  onReopen,
}: {
  url: string;
  document: StoredDocument;
  /** The page names another address by now. */
  moved: boolean;
  host: Host;
  sdk: PdfSdk;
  deadline: Deadline;
  onUnsaved: (unsaved: boolean) => void;
  onUnreadable: () => void;
  onReopen: () => void;
}) {
  const [loadState, loadPdf] = sdk.useLoadPdf();
  const revision = sdk.useDocumentRevision();
  const currentRevision = sdk.useDocumentRevisionGetter();
  const { prepareDocument, downloadDocument } = sdk.useDocumentSaving();
  const { canUndo, canRedo, undo, redo } = sdk.useUndoRedo();
  const tool = sdk.useInteractionTool().type;
  const setInteractionMode = sdk.useSetInteractionMode();

  // What the address holds: absent until the document is open.
  const [stored, setStored] = useState<{ revision: string | undefined }>();
  const [save, setSave] = useState<SaveState>({ phase: "settled" });
  const [saving] = useState(() => new ConditionalSave(host, url, document.etag, deadline));
  const inFlight = useRef(false);
  // Aborted once this document is dropped: nothing is read, sent or drawn for it after that.
  const session = useRef(new AbortController());

  useEffect(() => {
    const dropped = new AbortController();
    session.current = dropped;
    loadPdf(document.bytes).then(
      () => !dropped.signal.aborted && setStored({ revision: currentRevision() }),
      (error) => {
        if (dropped.signal.aborted) return;
        console.error(`The PDF SDK could not open ${url}`, error);
        onUnreadable();
      },
    );
    return () => dropped.abort();
  }, []);

  // A save that has not succeeded holds the edits as unsaved even when all of them were undone:
  // the address may hold what it sent.
  const unsaved = (stored !== undefined && revision !== stored.revision) || save.phase !== "settled";
  useLayoutEffect(() => {
    onUnsaved(unsaved);
    // Reopening drops the edits the viewer chose to leave, in an editor that outlives the move.
    return unsaved ? host.holdUnsaved(onReopen) : undefined;
  }, [unsaved]);

  const prepare = async () => {
    // Read first: an edit made while the bytes are prepared may not be in them, so it stays unsaved.
    const prepared = currentRevision();
    return { bytes: await prepareDocument(), revision: prepared };
  };

  const send = async (dropped: AbortSignal): Promise<SaveOutcome> => {
    const outcome = await saving.save(prepare, dropped);
    if (outcome.status !== "stored") return outcome;
    setStored({ revision: outcome.revision });
    // An earlier attempt was stored: the edits made since are what this save was asked for.
    return outcome.repeated && !dropped.aborted && currentRevision() !== outcome.revision ? send(dropped) : outcome;
  };

  const onSave = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSave({ phase: "saving" });
    const dropped = session.current.signal;
    let outcome: SaveOutcome;
    try {
      outcome = await send(dropped);
    } catch (error) {
      console.error(`The PDF SDK could not prepare ${url} for saving`, error);
      outcome = { status: "refused", changed: saving.changed };
    }
    inFlight.current = false;
    if (dropped.aborted) return;
    if (outcome.status === "stored") return setSave({ phase: "settled" });
    if (outcome.status === "refused") {
      return setSave({ phase: "refused", answer: outcome.answer, changed: outcome.changed });
    }
    setSave({ phase: "conflict" });
    host.toast({ text: CONFLICT, tone: "danger" });
  };

  const onDownload = async () => {
    try {
      await downloadDocument();
    } catch (error) {
      console.error(`The PDF SDK could not write ${url} for download`, error);
      host.toast({ text: "The document could not be downloaded", tone: "danger" });
    }
  };

  if (loadState.status !== "ready") {
    return (
      <p className="sdk-pdf-message" role="status">
        {LOADING}
      </p>
    );
  }

  const notices = [
    save.phase === "conflict" && CONFLICT,
    save.phase === "refused" && withStatus("The document could not be saved", save.answer),
    moved && "The page now shows another document",
  ].filter((notice) => notice !== false);

  return (
    <div className="sdk-pdf-document">
      <div className="sdk-pdf-bar" role="toolbar" aria-label="PDF document">
        <button
          type="button"
          className="sdk-pdf-save"
          aria-busy={save.phase === "saving"}
          disabled={!unsaved || save.phase === "saving" || save.phase === "conflict"}
          onClick={onSave}
        >
          Save
        </button>
        <button type="button" disabled={!canUndo} onClick={undo}>
          Undo
        </button>
        <button type="button" disabled={!canRedo} onClick={redo}>
          Redo
        </button>
        <button type="button" aria-pressed={tool === "select"} onClick={() => setInteractionMode(SELECT)}>
          Select
        </button>
        <button type="button" aria-pressed={tool === "addText"} onClick={() => setInteractionMode(ADD_TEXT)}>
          Add text
        </button>
        {/* A save can be long: the edits are within reach meanwhile. The notice below offers it too. */}
        {save.phase === "saving" && !moved && (
          <button type="button" onClick={onDownload}>
            Download my version
          </button>
        )}
      </div>
      {notices.length > 0 && (
        <div className="sdk-pdf-notice" role="alert">
          {notices.map((notice) => (
            <p key={notice}>{notice}</p>
          ))}
          {save.phase === "refused" && (
            <button type="button" onClick={onSave}>
              Retry
            </button>
          )}
          {/* Either drops the edits and opens the page's address: this document again, or the other one. */}
          {moved ? (
            <button type="button" onClick={onReopen}>
              Discard
            </button>
          ) : (
            (save.phase === "conflict" || (save.phase === "refused" && save.changed)) && (
              <button type="button" onClick={onReopen}>
                Reload
              </button>
            )
          )}
          <button type="button" onClick={onDownload}>
            Download my version
          </button>
        </div>
      )}
      <div className="sdk-pdf-viewport">
        <Pages sdk={sdk} />
      </div>
    </div>
  );
}

const CONFLICT = "Someone else saved this document after you opened it. Your edits are kept here, unsaved.";

function Pages({ sdk }: { sdk: PdfSdk }) {
  sdk.useViewportAutoFitScale("width");
  return <sdk.Viewport />;
}
