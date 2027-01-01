import {
  AbortMultipartUploadCommand,
  DeleteObjectCommand,
  type S3Client,
} from "@aws-sdk/client-s3";
import { createCancellationSource, type Clock, type Logger } from "@telorun/sdk";
import { s3ErrorName } from "./s3-bucket-ref.js";

/** How long discarding what a write left behind may take, the client's own
 *  repeats included. It runs without the call's cancellation — a cancelled call
 *  must still clean up — so nothing else bounds it. */
const CLEANUP_TIMEOUT_MS = 10_000;

export interface CleanedBucket {
  client: S3Client;
  bucketName: string;
  log: Logger;
  clock: Clock;
}

/** Discards an upload once the write's outcome is settled. One that cannot be
 *  discarded is reported in the log rather than raised over that outcome. */
export async function abortUpload(
  target: CleanedBucket,
  key: string,
  UploadId: string,
): Promise<void> {
  const { client, bucketName, log } = target;
  const command = new AbortMultipartUploadCommand({ Bucket: bucketName, Key: key, UploadId });
  try {
    await inTime(target.clock, (abortSignal) => client.send(command, { abortSignal }));
  } catch (err) {
    if (s3ErrorName(err) === "NoSuchUpload") return;
    log.warn(
      "Multipart upload left behind",
      { "s3.bucket": bucketName, "s3.key": key, "s3.upload_id": UploadId },
      { error: err },
    );
  }
}

/** Deletes an object that must not stay; throws when it could not be. */
export async function deleteLeftover(target: CleanedBucket, key: string): Promise<void> {
  const command = new DeleteObjectCommand({ Bucket: target.bucketName, Key: key });
  await inTime(target.clock, (abortSignal) => target.client.send(command, { abortSignal }));
}

async function inTime(clock: Clock, send: (signal: AbortSignal) => Promise<unknown>): Promise<void> {
  const deadline = createCancellationSource(clock);
  deadline.cancelAfter(CLEANUP_TIMEOUT_MS);
  try {
    await send(deadline.token.signal);
  } catch (err) {
    if (!deadline.token.isCancelled) throw err;
    throw new Error(`The service did not answer within ${CLEANUP_TIMEOUT_MS} ms.`, { cause: err });
  } finally {
    deadline.dispose();
  }
}
