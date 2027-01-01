# Changelog

## 0.5.0 - 2027-01-01
### Added
* Built on telo 0.152: `http-client` is on its latest version. Breaking: needs telo 0.151 or later.

## 0.4.0 - 2026-12-28
### Added
* Upgrade standard-module imports to their latest versions and declare kinds by role (`extends: Telo.Operation` and siblings) in place of the removed `capability:`. Requires telo >=0.150.0. No kind or field changes.

## 0.3.0 - 2026-12-20
### Added
* Upgrade standard-module imports to their latest versions (telo 0.147.0). No kind or field changes.

## 0.2.0 - 2026-11-28
### Added
* Upgraded standard-module imports to their latest published versions.
### Fixed
* `RunActorSync` and `RunActor` now pass `telo check` on telo 0.141, which stopped narrowing a nullable `timeout`/`memory`/`maxItems`/`maxTotalChargeUsd` after its null guard.

## 0.1.0 - 2026-10-22
### Added
* New `apify/apify` module: `ApifyClient`, an `Http.Client` preconfigured with an Apify API token, and the operations `RunActorSync` (run an actor and return its dataset items, up to Apify's five-minute limit), `RunActor` (start a run), `GetRun` (read a run, long-polling up to 60 s), `GetDatasetItems` and `AbortRun`. The run options `timeout`, `memory`, `maxItems` and `maxTotalChargeUsd` accept null as "use the actor's default". The generated per-actor modules (`apify/<user>-<actor>`) are built on it.
