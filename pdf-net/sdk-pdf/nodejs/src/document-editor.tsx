import type { Host } from "@telorun/ui-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { loadDocument, type Deadline, type LoadFailure, type LoadOutcome } from "./document-address.js";
import { LOADING, Message, withStatus } from "./message.js";
import { OpenDocument, SELECT } from "./open-document.js";
import type { PdfSdk } from "./pdf-sdk.js";

export interface EditorProps {
  /** The document's address, relative to the application; absent while the page chooses none. */
  url?: string;
  licenseKey: string;
}

/**
 * The editor over a host, a PDF SDK and a clock for its requests' deadlines. It
 * opens the document at `url` and keeps a whole session — bytes, entity-tag,
 * edits — to that address: another `url` opens a session of its own, at once when
 * nothing is unsaved. A session keeps the license key it was opened with too.
 */
export function DocumentEditor({
  url,
  licenseKey,
  host,
  sdk,
  deadline,
}: EditorProps & { host: Host; sdk: PdfSdk; deadline: Deadline }) {
  const [session, setSession] = useState({ number: 0, url, licenseKey });
  // Read by a reopen asked for through a callback of an earlier render.
  const page = useRef({ url, licenseKey });
  page.current = { url, licenseKey };
  return (
    <DocumentSession
      key={session.number}
      url={session.url}
      pageUrl={url}
      licenseKey={session.licenseKey}
      host={host}
      sdk={sdk}
      deadline={deadline}
      onReopen={() => setSession({ number: session.number + 1, ...page.current })}
    />
  );
}

function DocumentSession({
  url,
  pageUrl,
  licenseKey,
  host,
  sdk,
  deadline,
  onReopen,
}: {
  url: string | undefined;
  /** The address the page names now, which may have moved on from this session's. */
  pageUrl: string | undefined;
  licenseKey: string;
  host: Host;
  sdk: PdfSdk;
  deadline: Deadline;
  /** Drop this session and open the page's address. */
  onReopen: () => void;
}) {
  const [load, setLoad] = useState<LoadOutcome>();
  const [unsaved, setUnsaved] = useState(false);
  // Read by the effect below: an edit made in the very render the address moves in counts.
  const unsavedNow = useRef(false);
  const onUnsaved = useCallback((value: boolean) => {
    unsavedNow.current = value;
    setUnsaved(value);
  }, []);

  useEffect(() => {
    if (url === undefined) return;
    const dropped = new AbortController();
    loadDocument(host, url, dropped.signal, deadline).then((outcome) => {
      if (!dropped.signal.aborted) setLoad(outcome);
    });
    return () => dropped.abort();
  }, []);

  const moved = pageUrl !== url;
  useEffect(() => {
    if (moved && !unsavedNow.current) onReopen();
  }, [moved, unsaved]);

  if (url === undefined) return <Message text="No document is chosen" />;
  if (load === undefined) return <Message text={LOADING} />;
  if ("failure" in load) {
    return <Message text={failureText(load.failure)} onRetry={load.failure.reason === "unanswered" ? onReopen : undefined} />;
  }
  return (
    <div className="sdk-pdf" data-state="open">
      <div className="sdk-pdf-session">
        <sdk.PdfProviders licenseKey={licenseKey} initialInteractionTool={SELECT} initialContentPolicy={sdk.CONTENT_POLICY_PRESET.PDF_EDITOR}>
          <OpenDocument
            url={url}
            document={load.document}
            moved={moved}
            host={host}
            sdk={sdk}
            deadline={deadline}
            onUnsaved={onUnsaved}
            onUnreadable={() => setLoad({ failure: { reason: "unreadable" } })}
            onReopen={onReopen}
          />
        </sdk.PdfProviders>
      </div>
      {/* Shown while the element above is empty, which is while the SDK loads: it says nothing of it. */}
      <p className="sdk-pdf-message" role="status">
        {LOADING}
      </p>
    </div>
  );
}

function failureText(failure: LoadFailure): string {
  switch (failure.reason) {
    case "missing":
      return "This document does not exist";
    case "unconditional":
      return "This address cannot save documents";
    case "unreadable":
      return "This file is not a PDF document";
    case "unanswered":
      return withStatus("The document could not be loaded", failure.status);
  }
}
