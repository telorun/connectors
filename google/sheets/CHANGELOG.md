# Changelog

## 0.9.0 - 2027-01-01
### Added
* Built on telo 0.152: the modules it imports are on their latest versions. Breaking: needs telo 0.151 or later.

## 0.8.0 - 2026-12-28
### Added
* BREAKING: UpdateValues, AppendValues and BatchUpdateValues default valueInputOption to RAW, so text starting with = is never run as a formula. Write valueInputOption: USER_ENTERED for formulas.
* Upgrade standard-module imports to their latest versions and declare kinds by role (`extends: Telo.Operation` and siblings) in place of the removed `capability:`. Requires telo >=0.150.0. No kind or field changes.

## 0.7.0 - 2026-12-20
### Added
* Upgrade standard-module imports to their latest versions (telo 0.147.0). The required telo floor rises to the measured minimum: auth and sheets >=0.96.0, gmail and sign-in >=0.147.0. No kind or field changes.

## 0.6.0 - 2026-11-28
### Added
* Upgraded standard-module imports to their latest published versions.

## 0.5.2 - 2026-11-14
### Fixed
* Declare the minimum telo runtime (requires.telo >=0.88.0), and pass GoogleClient's retry initialDelay and maxDelay to http-client as CEL durations, which the current Telo.Duration schema requires.

## 0.5.1 - 2026-11-03
### Fixed
* Templates name their internal resources with literals and dispatch with '!ref', replacing the deprecated computed names and '{ kind, name }' invoke form that current Telo rejects at runtime. No change to the public kinds.

## 0.5.0 - 2026-10-22
### Added
* Bumped standard-module dependencies: http-client 0.23.0 (all), oauth-client 0.9.0 and kv-store 0.5.0 (auth), multipart 0.4.0 and run 0.28.0 (drive, gmail).

## 0.4.0 - 2026-09-10
### Added
* New `google/auth` module, and `drive`/`sheets` now build on it. It specializes the `oauth-client` module for Google rather than reimplementing OAuth: `GoogleAuthServer` (issuer `https://accounts.google.com`, so endpoints come from discovery), `GoogleAuthClient` (the registration, sending the `access_type: offline` and `prompt: consent` Google requires before it will issue a refresh token — as named `accessType`/`prompt` fields, alongside `loginHint`, `includeGrantedScopes`, `tokenEndpointAuthMethod` and `pkce`, so that adding a consent parameter cannot displace the two that matter and a public/PKCE client is reachable), `GoogleTokenSource` (durable grant storage, forwarding `grantTtl` and `claimTtl`), `GoogleCredential` (a refreshing `Http.Credential`) and `GoogleClient` (the Bearer header, timeout and Google retry curve, previously restated in each connector). Each connector re-exports the auth kinds under its own prefix, so a consumer imports the connector alone. BREAKING for `drive` and `sheets`: their `RefreshAccessToken` is now an alias of the shared kind — `sheets` gains the `tokenUrl` override it was missing and moves off the retired `Type.JsonSchema` spelling; `sheets` also gains a credential path and retry, and no longer sends `Accept: application/json`. `GoogleDriveOAuthClient` is kept and still works, though `GoogleDriveClient` now accepts a `credential` directly.

## 0.3.0 - 2026-09-03
### Added
* Upgrade the `http-client` import to 0.22.0, which adds three ready-made `Http.Credential` implementations — `BearerToken`, `ApiKeyHeader` and `QueryKey` — and marks credential headers and query values `x-telo-sensitive`, so auth material is redacted on the debug wire rather than riding every inspected call.

## 0.2.0 - 2026-08-21
### Added
* Declare the operation `client` slots in object form as `kind: Http.Client, use: dependency`, replacing the deprecated `std/http-client#Client` form, and pin the http-client import to the OCI ref `0.19.0`.

## 0.1.0
