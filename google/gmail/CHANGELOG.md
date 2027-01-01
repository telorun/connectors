# Changelog

## 0.7.0 - 2027-01-01
### Added
* Built on telo 0.152: the modules it imports are on their latest versions. Breaking: needs telo 0.151 or later.

## 0.6.0 - 2026-12-28
### Added
* Upgrade standard-module imports to their latest versions and declare kinds by role (`extends: Telo.Operation` and siblings) in place of the removed `capability:`. Requires telo >=0.150.0. No kind or field changes.

## 0.5.0 - 2026-12-20
### Added
* Upgrade standard-module imports to their latest versions (telo 0.147.0). The required telo floor rises to the measured minimum: auth and sheets >=0.96.0, gmail and sign-in >=0.147.0. No kind or field changes.

## 0.4.0 - 2026-11-28
### Added
* Upgraded standard-module imports to their latest published versions.

## 0.3.0 - 2026-11-14
### Added
* Use the built-in Telo.Sequence and Telo.Value in place of the deprecated Run.Sequence and Run.Value, and drop the run import. Behavior is unchanged, but the built-ins need a newer runtime: requires.telo rises to >=0.128.0 for drive and >=0.135.0 for gmail.

## 0.2.2 - 2026-11-14
### Fixed
* Declare the minimum telo runtime (requires.telo >=0.88.0), and pass GoogleClient's retry initialDelay and maxDelay to http-client as CEL durations, which the current Telo.Duration schema requires.

## 0.2.1 - 2026-11-03
### Fixed
* Templates name their internal resources with literals and dispatch with '!ref', replacing the deprecated computed names and '{ kind, name }' invoke form that current Telo rejects at runtime. No change to the public kinds.

## 0.2.0 - 2026-10-22
### Added
* Bumped standard-module dependencies: http-client 0.23.0 (all), oauth-client 0.9.0 and kv-store 0.5.0 (auth), multipart 0.4.0 and run 0.28.0 (drive, gmail).

## 0.1.0 - 2026-09-10
### Added
* New `google/gmail` connector: a `GmailClient` specializing the shared `google/auth` client (static access token or a refreshing `Http.Credential`, retry with backoff) plus typed operations over the whole Gmail API v1 surface — messages (list, get, send, insert, import, modify, batch modify/delete, trash, attachments), threads, labels, drafts, history, and every settings resource including delegates, filters, forwarding addresses, send-as, S/MIME and client-side encryption. Media-upload variants raise the 5 MB JSON ceiling to Gmail's 35 MB message limit. `BuildRawMessage` and `SendEmail` compose an RFC 2822 message (plain text, HTML, attachments, inline images) from friendly fields; `DecodeMessageBody`, `DecodeBase64Url` and `EncodeBase64Url` read one back. The composer refuses to be used as a header-injection primitive — CR/LF in any address, extra header, `contentType` or `contentId` is collapsed the way RFC 5322 unfolds a folded value, an ASCII attachment filename is escaped for the quoted-string it sits in, and `text`/`html` line breaks are canonicalized to CRLF as RFC 2046 requires of an encoded text entity. Auth comes from the shared `google/auth` module and is re-exported, so a consumer imports `google/gmail` alone.
