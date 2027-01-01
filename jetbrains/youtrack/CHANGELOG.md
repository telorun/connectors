# Changelog

## 0.8.0 - 2027-01-01
### Added
* Built on telo 0.152: `http-client` is on its latest version. Breaking: needs telo 0.151 or later.

## 0.7.0 - 2026-12-28
### Added
* Upgrade standard-module imports to their latest versions and declare kinds by role (`extends: Telo.Operation` and siblings) in place of the removed `capability:`. Requires telo >=0.150.0. No kind or field changes.

## 0.6.0 - 2026-12-20
### Added
* Upgrade standard-module imports to their latest versions (telo 0.147.0). No kind or field changes.

## 0.5.0 - 2026-11-28
### Added
* Upgraded standard-module imports to their latest published versions.

## 0.4.1 - 2026-11-03
### Fixed
* Templates name their internal resources with literals and dispatch with '!ref', replacing the deprecated computed names and '{ kind, name }' invoke form. No change to the public kinds.

## 0.4.0 - 2026-10-22
### Added
* Bumped http-client to 0.23.0.

## 0.3.0 - 2026-09-03
### Added
* Upgrade the `http-client` import to 0.22.0, which adds three ready-made `Http.Credential` implementations — `BearerToken`, `ApiKeyHeader` and `QueryKey` — and marks credential headers and query values `x-telo-sensitive`, so auth material is redacted on the debug wire rather than riding every inspected call.

## 0.2.0 - 2026-08-21
### Added
* Declare the operation `client` slots in object form as `kind: Http.Client, use: dependency`, replacing the deprecated `std/http-client#Client` form, and pin the http-client import to the OCI ref `0.19.0`.

## 0.1.0
