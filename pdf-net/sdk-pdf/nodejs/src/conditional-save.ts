import type { Host } from "@telorun/ui-react";
import { currentEtag, storeDocument, type Deadline } from "./document-address.js";

/** The document's bytes, and the revision of the edits they hold. */
export interface PreparedDocument {
  bytes: Uint8Array;
  revision: string | undefined;
}

interface Attempt extends PreparedDocument {
  ifMatch: string;
}

export type SaveOutcome =
  /** `repeated`: what was stored is an earlier attempt, sent again as it was. */
  | { status: "stored"; revision: string | undefined; repeated: boolean }
  | { status: "conflict" }
  /** `changed`: the address is known to hold another revision than the one edited. */
  | { status: "refused"; answer?: number; changed?: boolean };

/**
 * Saves one document to the address it was loaded from, each save conditional on
 * the entity-tag the last one answered.
 *
 * A save that failed may have landed with its answer lost, and its status cannot
 * say. The next one therefore reads the address first: under the entity-tag the
 * attempt named, nothing landed and fresh bytes go out; under another one, the
 * attempt goes out again unchanged, once, which the address answers as the save
 * it repeats, or refuses when the document is someone else's by now. A repeat
 * refused for good is given up, and later saves send fresh bytes; one with no
 * answer, a 5xx, 401, 408 or 429 is still open, so the next save reads and
 * repeats again.
 *
 * A save whose session is dropped sends nothing further.
 */
export class ConditionalSave {
  private unsettled?: Attempt;
  /** A repeat was not stored: the address has moved past `etag`. */
  changed = false;

  constructor(
    private readonly host: Host,
    private readonly url: string,
    private etag: string,
    private readonly deadline: Deadline,
  ) {}

  async save(prepare: () => Promise<PreparedDocument>, dropped: AbortSignal): Promise<SaveOutcome> {
    if (this.unsettled) {
      const { etag, status } = await currentEtag(this.host, this.url, dropped, this.deadline);
      if (etag === undefined) return { status: "refused", answer: status, changed: this.changed };
      if (etag !== this.unsettled.ifMatch) return this.send(this.unsettled, true, dropped);
      this.unsettled = undefined;
    }
    return this.send({ ...(await prepare()), ifMatch: this.etag }, false, dropped);
  }

  private async send(attempt: Attempt, repeated: boolean, dropped: AbortSignal): Promise<SaveOutcome> {
    // The read or the preparation may have outlived the session.
    if (dropped.aborted) return { status: "refused" };
    const outcome = await storeDocument(this.host, this.url, attempt.bytes, attempt.ifMatch, this.deadline);
    if (outcome.status === "refused" && repeated) this.changed = true;
    this.unsettled = outcome.status === "refused" && !(this.changed && isRefusal(outcome.answer)) ? attempt : undefined;
    if (outcome.status === "refused") return { ...outcome, changed: this.changed };
    if (outcome.status === "conflict") return outcome;
    this.etag = outcome.etag;
    this.changed = false;
    this.host.notifyChanged(this.url.split(/[?#]/)[0]);
    return { status: "stored", revision: attempt.revision, repeated };
  }
}

/** Whether an answer settles that the bytes are not taken; none, a 5xx and the rest leave it open. */
const isRefusal = (answer: number | undefined) =>
  answer !== undefined && answer < 500 && ![401, 408, 429].includes(answer);
