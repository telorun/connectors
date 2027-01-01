# S3

Read and write objects in an S3-compatible bucket from a Telo manifest. Targets AWS S3 today; the same kinds work against any S3-API-compatible backend (MinIO, R2, etc.) given the right endpoint.

## Why use this

- **Declarative bucket binding** — `S3.Bucket` carries credentials and endpoint config once; every `Get`/`Put`/`List` references it by name.
- **Streamed uploads** — `Blob.Put` stores a byte stream in parts, so a large upload is never held whole in memory. `S3.Put` takes a string or bytes.
- **Listing as a first-class operation** — `S3.List` returns paginated keys for iteration in `Telo.Sequence`.
- **A blob store** — `S3.Bucket` extends `Blob.Store`, so the storage-neutral `Blob.Put`/`Get`/`Head`/`Delete` run against a bucket, with streamed multipart uploads and conditional writes: a put carrying an ETag replaces the object only while it still has it.
- **Provider-agnostic** — point `S3.Bucket` at any S3-API endpoint and the rest of the manifest doesn't change.

## Kinds

| Kind | Purpose |
| --- | --- |
| `S3.Bucket` | Declare an S3 bucket (endpoint, region, credentials). |
| `S3.Put` | Upload a string or bytes to a key. |
| `S3.Get` | Fetch an object's bytes by key. |
| `S3.List` | List keys under a prefix. |
| `S3.Delete` | Remove an object by key (idempotent). |
| `S3.PresignedUrl` | Mint a time-limited download or upload link for a key (SigV4 query presigning, no network). |

## Example

```yaml
kind: Telo.Application
metadata: { name: S3App, version: 1.0.0 }
imports:
  S3: oci://ghcr.io/telorun/aws/s3@<version>
secrets:
  accessKeyId: { env: S3_ACCESS_KEY_ID, type: string }
  secretAccessKey: { env: S3_SECRET_ACCESS_KEY, type: string }
targets:
  - invoke: { kind: S3.Put, bucketRef: !ref uploads }
    inputs: { key: reports/today.json, body: '{"orders":42}', contentType: application/json }
---
kind: S3.Bucket
metadata: { name: uploads }
bucketName: my-uploads
endpoint: https://s3.eu-central-1.amazonaws.com
region: eu-central-1
accessKeyId: !cel "secrets.accessKeyId"
secretAccessKey: !cel "secrets.secretAccessKey"
```

## Reference

- [`S3.Bucket`](docs/bucket.md)
- [`S3.Bucket` as a blob store](docs/blob-store.md)
- [`S3.Put`](docs/put.md)
- [`S3.Get`](docs/get.md)
- [`S3.List`](docs/list.md)
- [`S3.Delete`](docs/delete.md)
- [`S3.PresignedUrl`](docs/presigned-url.md)
