import {
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  PutObjectCommand,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import {
  createCancellationSource,
  type CancellationToken,
  type InvokeContext,
} from "@telorun/sdk";
import { randomUUID } from "node:crypto";
import { isPreconditionRefusal } from "./s3-bucket-ref.js";
import { abortUpload, deleteLeftover, type CleanedBucket } from "./s3-cleanup.js";

/** An entity-tag no object holds: the probed key is new, so nothing is there. */
const UNMATCHABLE_ETAG = '"00000000000000000000000000000000"';

/** How long the requests that settle the verdict may take together, the client's
 *  repeats included; discarding what they left has its own limit. The probe is
 *  shared, so no caller's deadline bounds it. */
const PROBE_TIMEOUT_MS = 15_000;

interface Probed extends CleanedBucket {
  /** The `S3.Bucket` resource's name. */
  name: string;
  endpoint: string;
}

/** What a probe settled: a refusal carries what every conditional put then says. */
type Verdict = "honoured" | { message: string; options?: ErrorOptions };

/** One probe on its way and the calls waiting for it. */
interface Running {
  outcome: Promise<Verdict>;
  waiting: number;
  abort: AbortController;
}

/**
 * Whether the service behind a bucket honours `If-Match` on both requests that
 * commit a blob. A service that ignores the header would answer a conditional
 * put by overwriting, so before the first one, whatever its size, a put and then
 * the completion of a one-byte multipart upload that cannot match are sent
 * beside its key. Both refused, the service is trusted for the life of the
 * instance; either accepted, every conditional put on the instance fails. Any
 * other answer, or none within the probe's time limit, settles nothing, and the
 * next conditional put asks again from the start.
 */
export class ConditionalWriteProbe {
  private verdict: Verdict | undefined;
  private running: Running | undefined;

  constructor(private readonly target: Probed) {}

  /** Resolves when a conditional put of `key` may be sent; throws otherwise. */
  async confirm(key: string, ctx?: InvokeContext): Promise<void> {
    const verdict = this.verdict ?? (await this.join(key, ctx?.cancellation));
    if (verdict !== "honoured") throw new Error(verdict.message, verdict.options);
  }

  /** Waits for the probe under way, starting one when there is none. The probe
   *  belongs to every call waiting for it, so one cancelled call only stops
   *  waiting; the last to go takes the request with it. */
  private async join(key: string, call: CancellationToken | undefined): Promise<Verdict> {
    call?.throwIfCancelled();
    const running = (this.running ??= this.start(key));
    running.waiting += 1;
    try {
      return await whileCalled(running.outcome, call);
    } finally {
      running.waiting -= 1;
      if (running.waiting === 0 && this.running === running) {
        this.running = undefined;
        running.abort.abort();
      }
    }
  }

  private start(key: string): Running {
    const abort = new AbortController();
    const limit = createCancellationSource(this.target.clock);
    limit.cancelAfter(PROBE_TIMEOUT_MS);
    const running: Running = { outcome: this.probe(key, abort.signal), waiting: 0, abort };
    const clear = () => {
      if (this.running === running) this.running = undefined;
    };
    // Cleared before the abort: a probe past its limit may still be discarding its upload.
    limit.token.onCancelled(() => {
      clear();
      abort.abort(new Error(`The service did not answer within ${PROBE_TIMEOUT_MS} ms.`));
    });
    const settled = () => {
      limit.dispose();
      clear();
    };
    running.outcome.then(settled, settled);
    return running;
  }

  private async probe(key: string, abortSignal: AbortSignal): Promise<Verdict> {
    const { name, client, bucketName, endpoint } = this.target;
    // `~` is outside the `Blob.Key` grammar, so no blob can be under this key. Its last
    // segment stays within the 255 bytes servers keeping objects as files accept.
    const suffix = `~conditional-write-probe-${randomUUID()}`;
    const Key = key.slice(0, key.lastIndexOf("/") + 1 + 255 - suffix.length) + suffix;
    const object = { Bucket: bucketName, Key };

    const putRefused = await this.refused("PutObject", Key, abortSignal, () =>
      client.send(
        new PutObjectCommand({ ...object, Body: new Uint8Array(0), IfMatch: UNMATCHABLE_ETAG }),
        { abortSignal },
      ),
    );
    if (!putRefused) {
      return this.refuse(
        Key,
        `S3.Bucket/${name}: the service at ${endpoint} accepted a write whose If-Match cannot match, ` +
          "so it does not honour conditional writes and conditional puts on this bucket are refused. " +
          "Use a service that honours If-Match on PutObject and CompleteMultipartUpload.",
      );
    }

    const UploadId = await this.answered("CreateMultipartUpload", Key, abortSignal, async () => {
      const created = await client.send(new CreateMultipartUploadCommand(object), { abortSignal });
      if (!created.UploadId) throw new Error("the service answered no upload id");
      return created.UploadId;
    });
    let completionRefused;
    try {
      const { ETag } = await this.answered("UploadPart", Key, abortSignal, () =>
        client.send(
          new UploadPartCommand({ ...object, UploadId, PartNumber: 1, Body: new Uint8Array(1) }),
          { abortSignal },
        ),
      );
      completionRefused = await this.refused("CompleteMultipartUpload", Key, abortSignal, () =>
        client.send(
          new CompleteMultipartUploadCommand({
            ...object,
            UploadId,
            MultipartUpload: { Parts: [{ ETag, PartNumber: 1 }] },
            IfMatch: UNMATCHABLE_ETAG,
          }),
          { abortSignal },
        ),
      );
    } catch (err) {
      await abortUpload(this.target, Key, UploadId);
      throw err;
    }
    if (!completionRefused) {
      return this.refuse(
        Key,
        `S3.Bucket/${name}: the service at ${endpoint} honours If-Match on PutObject but completed a ` +
          "multipart upload whose If-Match cannot match, so a conditional put of more than 8 MiB would " +
          "overwrite, and every conditional put on this bucket is refused. " +
          "Use a service that honours If-Match on PutObject and CompleteMultipartUpload.",
      );
    }
    this.verdict = "honoured";
    await abortUpload(this.target, Key, UploadId);
    return this.verdict;
  }

  /** Settles the refusal before the accepted object is deleted, so a call that
   *  stops waiting meanwhile does not lose it. */
  private async refuse(Key: string, message: string): Promise<Verdict> {
    this.verdict = { message };
    try {
      await deleteLeftover(this.target, Key);
    } catch (err) {
      this.verdict = {
        message: `${message} The object written to find this out, '${Key}', could not be deleted: remove it.`,
        options: { cause: err },
      };
    }
    return this.verdict;
  }

  /** Whether the service refused a write that cannot match, or accepted it. */
  private async refused(
    operation: string,
    Key: string,
    abortSignal: AbortSignal,
    send: () => Promise<unknown>,
  ): Promise<boolean> {
    try {
      await send();
      return false;
    } catch (err) {
      if (isPreconditionRefusal(err)) return true;
      throw this.unsettled(operation, Key, abortSignal, err);
    }
  }

  private async answered<T>(
    operation: string,
    Key: string,
    abortSignal: AbortSignal,
    send: () => Promise<T>,
  ): Promise<T> {
    try {
      return await send();
    } catch (err) {
      throw this.unsettled(operation, Key, abortSignal, err);
    }
  }

  /** An aborted request says only that it was aborted; the signal says why. */
  private unsettled(operation: string, Key: string, abortSignal: AbortSignal, error: unknown): Error {
    const { name, endpoint } = this.target;
    const cause = abortSignal.aborted ? abortSignal.reason : error;
    return new Error(
      `S3.Bucket/${name}: could not find out whether the service at ${endpoint} honours If-Match: ` +
        `${operation} of '${Key}' failed: ${cause instanceof Error ? cause.message : String(cause)}`,
      { cause },
    );
  }
}

/** `outcome`, or the call's cancellation when that comes first. */
function whileCalled<T>(outcome: Promise<T>, call: CancellationToken | undefined): Promise<T> {
  if (!call) return outcome;
  return new Promise((resolve, reject) => {
    const unsubscribe = call.onCancelled(() => {
      try {
        call.throwIfCancelled();
      } catch (err) {
        reject(err);
      }
    });
    outcome.then(resolve, reject).finally(unsubscribe);
  });
}
