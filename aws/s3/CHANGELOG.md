# Changelog

## 0.13.0 - 2027-01-01
### Added
* S3.Bucket honours If-Match on Blob.Put and signs for a configured region.

  - `Blob.Put` with `ifMatch` stores only while the object still has that `etag`, content of several parts included; `Blob.Put`, `Blob.Get` and `Blob.Head` answer the object's `etag`.
  - Before a bucket's first conditional put, a probe checks `If-Match` on single and multipart uploads; a service that ignores either is refused by name instead of overwriting.
  - New optional `region` (default `auto`): the region requests are signed for, which AWS S3 requires to be the bucket's.
  - Breaking: implements the `blob_store-1` contract, so an application moves `blob` and `aws/s3` together.

## 0.12.0 - 2026-12-28
### Added
* Upgrade standard-module imports to their latest versions and declare kinds by role (`extends: Telo.Operation` and siblings) in place of the removed `capability:`. Requires telo >=0.148.0. No kind or field changes.

## 0.11.0 - 2026-12-20
### Added
* Upgrade standard-module imports to their latest versions (telo 0.147.0). No kind or field changes.

## 0.10.0 - 2026-11-28
### Added
* Upgraded standard-module imports to their latest published versions.

## 0.9.0 - 2026-10-22
### Added
* S3.Bucket now extends Blob.Store, so the storage-neutral Blob.Put, Blob.Get, Blob.Head and Blob.Delete run against an S3-compatible bucket. Puts stream as multipart uploads that are aborted on failure; reads are pinned to the described object by ETag; every request honours cancellation. Existing S3.* kinds are unchanged.

## 0.8.2 - 2026-08-21
### Fixed
* Declare the `bucketRef` slots in object form as `kind: Self.Bucket, use: dependency`, replacing the deprecated `aws/s3#Bucket` form and clearing the `X_TELO_REF_LEGACY_IDENTITY` analyzer warning. No change to the accepted references.

## 0.8.1 - 2026-07-24
### Fixed
* Update controller @telorun/s3 to 0.5.3.## 0.8.0 - 2026-07-19
### Added
* Declare repository and license in module metadata, published as org.opencontainers.image.* annotations on OCI.
### Fixed
* Update controller @telorun/s3 to 0.5.2.## 0.7.0 - 2026-07-12
### Added
* Describe exported resource kinds via metadata.description for semantic discovery.## 0.6.1 - 2026-07-09
### Fixed
* Update controller @telorun/s3 to 0.5.1.## 0.6.0 - 2026-06-13
### Added
* Update controller @telorun/s3 to 0.5.0.## 0.5.0 - 2026-06-07
### Added
* Module `description` and schema `examples:` for registry / MCP discovery (`search_modules` + `get_module_manifest`).
* Bucket reference slots use the unified `!ref` form; the legacy inline `{kind, name}` / string ref shapes are no longer advertised in the schema.## 0.4.0 - 2026-06-07
### Added
* Update controller @telorun/s3 to 0.4.0.## 0.3.0 - 2026-06-04
### Added
* Update controller @telorun/s3 to 0.3.0.## 0.2.2
