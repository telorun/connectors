import type { Host } from "@telorun/ui-react";

/** A document as its address answered it. */
export interface StoredDocument {
  bytes: Uint8Array;
  etag: string;
}

export type LoadFailure =
  | { reason: "missing" }
  /** The address answered no entity-tag, so nothing can be saved to it safely. */
  | { reason: "unconditional" }
  | { reason: "unreadable" }
  /** `status` is absent when no answer arrived. */
  | { reason: "unanswered"; status?: number };

export type LoadOutcome = { document: StoredDocument } | { failure: LoadFailure };

export type StoreOutcome =
  | { status: "stored"; etag: string }
  | { status: "conflict" }
  | { status: "refused"; answer?: number };

/** A signal that aborts once so many milliseconds have passed, or as soon as `dropped` does. */
export type Deadline = (milliseconds: number, dropped?: AbortSignal) => AbortSignal;

/** How long a request carrying a whole document may take: 100 MiB at 1 Mbit/s is 14 minutes. */
export const TRANSFER_DEADLINE_MS = 15 * 60_000;
/** How long an address may take to answer a read; its body, when wanted, has the transfer's time. */
export const ANSWER_DEADLINE_MS = 30_000;

/** Every read asks the server: a cached answer would carry an entity-tag the document has moved past. */
const read = (host: Host, url: string, signal: AbortSignal) =>
  host.fetch(host.href(url), { cache: "no-store", signal });

/** Drops a body nobody reads; one that broke off has nothing left to drop. */
const drop = (response: Response) => void response.body?.cancel().catch(() => undefined);

/** Aborts with either deadline; `answered` lifts the one on the answer once its headers are here. */
function loadDeadlines(dropped: AbortSignal, deadline: Deadline) {
  const loading = new AbortController();
  const answer = deadline(ANSWER_DEADLINE_MS, dropped);
  const transfer = deadline(TRANSFER_DEADLINE_MS, dropped);
  const late = () => loading.abort(answer.reason);
  answer.addEventListener("abort", late);
  transfer.addEventListener("abort", () => loading.abort(transfer.reason));
  if (dropped.aborted) loading.abort(dropped.reason);
  return { signal: loading.signal, answered: () => answer.removeEventListener("abort", late) };
}

export async function loadDocument(
  host: Host,
  url: string,
  dropped: AbortSignal,
  deadline: Deadline,
): Promise<LoadOutcome> {
  try {
    const { signal, answered } = loadDeadlines(dropped, deadline);
    const response = await read(host, url, signal);
    answered();
    const etag = response.headers.get("etag");
    if (response.status === 200 && etag) {
      return { document: { bytes: new Uint8Array(await response.arrayBuffer()), etag } };
    }
    drop(response);
    if (response.status === 404) return { failure: { reason: "missing" } };
    if (response.status === 200) return { failure: { reason: "unconditional" } };
    return { failure: { reason: "unanswered", status: response.status } };
  } catch {
    // No answer, or one that broke off: drawn with a Retry.
    return { failure: { reason: "unanswered" } };
  }
}

/** The address's current entity-tag, from the headers of a read whose body is dropped; none unless it answered a `200` carrying one. */
export async function currentEtag(
  host: Host,
  url: string,
  dropped: AbortSignal,
  deadline: Deadline,
): Promise<{ etag?: string; status?: number }> {
  try {
    const response = await read(host, url, deadline(ANSWER_DEADLINE_MS, dropped));
    drop(response);
    const etag = response.headers.get("etag");
    return response.status === 200 && etag ? { etag } : { status: response.status };
  } catch {
    return {};
  }
}

/**
 * Replaces the document while it still has the entity-tag `ifMatch`. A dropped
 * session does not abort it: what is on the wire may finish.
 */
export async function storeDocument(
  host: Host,
  url: string,
  bytes: Uint8Array,
  ifMatch: string,
  deadline: Deadline,
): Promise<StoreOutcome> {
  let response: Response;
  try {
    response = await host.fetch(host.href(url), {
      method: "PUT",
      headers: { "content-type": "application/pdf", "if-match": ifMatch },
      body: bytes as Uint8Array<ArrayBuffer>,
      // Followed, a redirect to a sign-in page would read as a save.
      redirect: "error",
      signal: deadline(TRANSFER_DEADLINE_MS),
    });
  } catch {
    return { status: "refused" };
  }
  const etag = response.headers.get("etag");
  if (response.ok && etag) return { status: "stored", etag };
  if (response.status === 412) return { status: "conflict" };
  // A success naming no entity-tag is refused too: the next save would have nothing to be conditional on.
  return { status: "refused", answer: response.status };
}
