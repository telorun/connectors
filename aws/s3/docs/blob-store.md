---
description: "S3.Bucket as a Blob.Store: run the storage-neutral Blob.Put, Blob.Get, Blob.Head and Blob.Delete against an S3-compatible bucket"
sidebar_label: Blob store
---

# S3.Bucket as a blob store

> Examples below assume this module is imported under alias `S3` and the blob module under alias `Blob`.

`S3.Bucket` extends `Blob.Store`, the storage contract of the [blob module](https://github.com/telorun/telo/tree/main/modules/blob). A bucket therefore fits every `store:` slot, and the storage-neutral `Blob.Put`, `Blob.Get`, `Blob.Head` and `Blob.Delete` run against it. An application written against `Blob.*` moves between a directory (`BlobFs.Store`) and a bucket by changing one resource.

The blob kinds are imported from the blob module itself — this module does not re-export them, because their names would collide with `S3.Put`, `S3.Get` and `S3.Delete`.

---

## Example

```yaml
kind: Telo.Application
metadata: { name: attachments, version: 1.0.0 }
imports:
  S3: oci://ghcr.io/telorun/aws/s3@<version>
  Blob: oci://ghcr.io/telorun/blob@<version>
secrets:
  accessKeyId: { env: S3_ACCESS_KEY_ID, type: string }
  secretAccessKey: { env: S3_SECRET_ACCESS_KEY, type: string }
---
kind: S3.Bucket
metadata: { name: attachments }
bucketName: my-attachments
endpoint: https://s3.eu-central-1.amazonaws.com
region: eu-central-1
accessKeyId: !cel "secrets.accessKeyId"
secretAccessKey: !cel "secrets.secretAccessKey"
---
kind: Blob.Put
metadata: { name: saveAttachment }
store: !ref attachments
---
kind: Blob.Get
metadata: { name: readAttachment }
store: !ref attachments
```

Invoke `saveAttachment` with `{ key, content, contentType, maxBytes?, ifMatch? }` and `readAttachment` with `{ key, maxBytes? }`; see the blob module for the full call contracts and error codes (`ERR_BLOB_NOT_FOUND`, `ERR_BLOB_TOO_LARGE`, `ERR_BLOB_PRECONDITION_FAILED`).

The bucket implements the generation `blob_store-1` of the blob module's store contract. A blob module that needs another generation refuses the bucket at its first call, naming both, so move the two modules together.

---

## How a bucket meets the contract

| Operation | Requests |
| --- | --- |
| `Blob.Put` | Content that fits in one 8 MiB part is a single `PutObject`. Longer content is a multipart upload sent one part at a time, so memory is bounded by the part size, not by the object. |
| `Blob.Head` | One `HeadObject`. |
| `Blob.Get` | One `HeadObject` for the size and media type; `GetObject` is sent only when the stream is first read. |
| `Blob.Delete` | One `DeleteObject`. |

- **All-or-nothing writes.** When the source fails, the content exceeds `maxBytes`, the call is cancelled or a request fails, a multipart upload is aborted and nothing is stored; the object previously under the key stays readable.
- **Atomic replace.** A reader sees the old object or the new one, never a mixture.
- **A read is pinned to what was described.** The `GetObject` carries `If-Match` with the ETag `HeadObject` reported, so an object replaced or deleted between the two fails the first read instead of delivering other content.
- **An `etag` is the object's `ETag`, as the service answers it.** `Blob.Put`, `Blob.Get` and `Blob.Head` return the same one for the same object. Content written again unchanged may keep its `etag`. A service that answers no strong, quoted `ETag` fails the call; a put has then already stored the object. The one exception is the answer to a completed multipart upload: an `ETag` written there without its quotes, as Ceph RGW does, gains them.
- **Cancellation.** Every request carries the invocation's cancellation signal.
- **Keys are object names, unchanged.** A `Blob.Key` is the object key in the bucket, with no prefix added — `Blob.*` and `S3.*` operations on one bucket see the same objects.

---

## Conditional puts

A `Blob.Put` carrying `ifMatch` stores only while the object still has that entity-tag, so two people saving one document cannot overwrite each other:

```yaml
- name: saved
  invoke: !ref saveAttachment
  inputs:
    key: contracts/42.pdf
    content: !cel "inputs.content"
    contentType: application/pdf
    ifMatch: !cel "inputs.etag"
```

S3 compares the tag and replaces the object as one step, against every other write from every machine: `If-Match` is sent with the `PutObject`, or with the `CompleteMultipartUpload` of longer content. When the object has another tag, or is gone, nothing is stored, the uploaded parts are discarded and the put fails with `ERR_BLOB_PRECONDITION_FAILED`. A put the object already holds, with the same bytes and media type, answers success with the stored `etag` instead, so a save whose answer was lost can be sent again.

S3 answers `409 ConditionalRequestConflict` when another write of the same key is still in flight. That says nothing about the tag, so it fails the put like any failed request, without a declared code; the same put sent again settles it.

### The probe

An S3-compatible service that does not know `If-Match` on a write ignores it and overwrites, and a service may know it on one of the two requests that store an object and not on the other. So before a bucket's first conditional put in a process, whatever its size, both are sent with an `If-Match` that cannot match — an empty `PutObject`, then the `CompleteMultipartUpload` of a one-byte upload — to a key beside the one being written:

```
contracts/42.pdf~conditional-write-probe-0b7e5c1a-4f2d-4b8e-9a51-2c6f0e3d7a19
```

| The service | What follows |
| --- | --- |
| refuses both | It honours `If-Match`. Nothing was stored, the upload is aborted, and no probe is sent again by this `S3.Bucket` until the process restarts. |
| accepts either | It ignores `If-Match` there. The object is deleted, and this and every later conditional put on the `S3.Bucket` fails, whatever its size, naming the resource, its `endpoint` and the request that was accepted; the later ones send no request. If the object could not be deleted, the message names it. |
| answers anything else to any of the requests (a `503`, `AccessDenied`, `NoSuchUpload`), or the requests before the abort take more than 15 s together | The upload is aborted if there is one, and the puts waiting for the probe fail, naming the request and the service's answer, or saying that the service did not answer within 15000 ms. The next conditional put sends the whole probe again. Discarding what a probe left, the upload or an accepted object, has a limit of its own, 10 s, which the waiting puts wait for too. |

Both requests must refuse. A service honouring only `PutObject` is refused for small puts too, because otherwise a document would stop saving once it grew past 8 MiB.

It costs five requests per `S3.Bucket` and process, sent one after another before the first conditional put: a `PutObject`, then a multipart upload of one byte that is created, sent, completed and aborted. Puts made at the same moment share them, later ones send none, and a put without `ifMatch` never does.

`~` cannot occur in a `Blob.Key`, so no blob is ever stored under a probe's key. An interrupted probe can leave something under it: an object, only on a service that ignores `If-Match` on one of the two requests, and on any service an incomplete upload of at most one byte, which the lifecycle rule under [Limits](#limits) removes. An upload that could not be aborted is reported as a warning with its bucket, key and upload id.

### Permissions

On AWS S3 a conditional put needs, on the objects:

- `s3:PutObject` and `s3:GetObject`.
- `s3:AbortMultipartUpload`, which the first conditional put of every process uses to discard the probe's upload, and a refused multipart upload to discard its parts.
- `s3:DeleteObject` only where the service accepted a request of the probe, whose object is then deleted.

It also needs `s3:ListBucket` on the bucket: without it AWS answers `AccessDenied` for a missing object, where the blob operations and the probe expect "not found". The probe's key begins with the blob's own, its last segment cut to fit 255 bytes, so a policy scoped to a prefix covers it.

In a bucket encrypted with a KMS key, a multipart upload needs `kms:GenerateDataKey` and `kms:Decrypt` on that key. The probe makes one, so a conditional put of any size needs both.

### Services

| Service | Conditional puts |
| --- | --- |
| Floci 2.7.0 (AWS emulator) | Passes the blob module's conformance suite, multipart uploads and concurrent puts included. |
| RustFS 1.1.0 | Passes the same, for keys whose segments are at most 255 bytes: it refuses a longer segment. |
| Ceph RGW v18.2.4, v19.2.2 and v20.2.0 | Honours `If-Match` on `PutObject`, ignores it on `CompleteMultipartUpload`, so conditional puts are refused. Read from its source, not run. |
| Zenko CloudServer 9.2.9 | Ignores `If-Match` on writes, so conditional puts are refused. Plain puts work. |

AWS S3 and Cloudflare R2 document `If-Match` on both requests. MinIO was not tested; the probe decides.

---

## Limits

- **Key grammar.** `Blob.*` accept only a `Blob.Key`: `/`-separated segments of letters, digits, `.`, `_` and `-`, at most 512 characters. Objects whose keys fall outside it (spaces, a leading `/`) are reachable through `S3.Get` / `S3.Delete` only. A service may accept less: AWS S3 takes every `Blob.Key`, while servers that keep objects as files, RustFS among them, refuse a segment over 255 bytes.
- **Object size.** A multipart upload has at most 10,000 parts, so one put stores at most 10,000 × 8 MiB ≈ 78 GiB.
- **A missing bucket reads as a missing object.** `HeadObject` answers 404 for both, so `Blob.Get` and `Blob.Head` report `ERR_BLOB_NOT_FOUND`; `Blob.Put` surfaces the backend's error.
- **Abandoned uploads.** If the process dies mid-upload, the multipart upload is never aborted and its parts stay billed until removed. Configure a lifecycle rule that aborts incomplete multipart uploads.
- Listings and presigned links are not part of the blob contract; use `S3.List` and `S3.PresignedUrl`.
