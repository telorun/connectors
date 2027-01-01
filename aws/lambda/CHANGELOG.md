# Changelog

## 0.17.0 - 2027-01-01
### Added
* Built on telo 0.152: the modules and npm packages it uses are on their latest versions.

## 0.16.0 - 2026-12-28
### Added
* Breaking: Lambda.Function is a Telo.Operation called once per event, no longer a service, because telo 0.148 stopped letting a service be called. Remove it from `targets:`, and on a custom runtime copy custom.mjs again: the Runtime API poll loop moved there from the Function. Standard-module imports are upgraded and kinds declare their role with `extends:`. Requires telo >=0.148.0.

## 0.15.0 - 2026-12-20
### Added
* Upgrade standard-module imports to their latest versions (telo 0.147.0). No kind or field changes.

## 0.14.0 - 2026-11-28
### Added
* Upgraded standard-module imports to their latest published versions.

## 0.13.2 - 2026-11-14
### Fixed
* Refer to the built-in Telo.Sequence rather than the deprecated Run.Sequence in the Direct handler comment. Behavior is unchanged.

## 0.13.0 - 2026-11-03
### Added
* The shipped bootstraps now invoke the Lambda.Function named `main` (camelCase, per Telo's naming rule for resource instances) instead of `Main`; rename your Function resource and its `targets` reference from `Main` to `main`.
### Fixed
* Mark the caught error's code and data members with x-telo-caught-member and drop an unread topology-role annotation, clearing analyzer deprecation warnings. No change to behavior.

## 0.12.0 - 2026-10-22
### Added
* Bumped http-dispatch to 0.16.0.

## 0.11.0 - 2026-09-03
### Added
* Upgrade the `http-dispatch` import to 0.12.0. Its `content` maps (on `Outcomes/$defs/Returns` and `Outcomes/$defs/Catches`, which `Lambda.HttpApi` draws its `returns` / `catches` schemas from) now carry `propertyNames` media-type hints, so an editor suggests `application/json` and friends without closing the set to a vendor content type.
* Boot packaged artifacts hermetically: `managed.mjs` and `custom.mjs` now wire the kernel's `LocalManifestCacheSource` over `.telo/manifests` (honouring `TELO_CACHE_DIR`), so a `telo install`-packaged Lambda resolves its `oci://` imports from the artifact instead of re-fetching them from ghcr.io on every cold start — which never completed at all in a VPC without egress. Also declare the CEL evaluation context on Lambda.Direct and Lambda.Sqs — `inputs` (and Direct's `returns` / `catches`) now advertise the `event` / `context` (plus `result` / `error`) scope the controllers actually expand with, so `!cel "event.Records"` type-checks instead of failing analysis as an unknown identifier.

## 0.10.0 - 2026-08-21
### Added
* Declare `x-telo-ref` targets in object form with an explicit `use:` — handler slots are `kind: Telo.Executable, use: trigger.inbound` (collapsing the `anyOf: [Telo.Invocable, Telo.Runnable]` pair), and `Lambda.Function.handlers` is `kind: Self.Handler, use: dependency`. Replaces the deprecated `<namespace>/<module>#<Kind>` form and pins the http-dispatch import to the OCI ref `0.11.0`.

## 0.9.1 - 2026-07-24
### Fixed
* Update controller @telorun/lambda to 0.6.1.## 0.9.0 - 2026-07-19
### Added
* Update controller @telorun/lambda to 0.6.0.## 0.8.0 - 2026-07-19
### Added
* Declare repository and license in module metadata, published as org.opencontainers.image.* annotations on OCI.## 0.7.0 - 2026-07-12
### Added
* Describe exported resource kinds via metadata.description for semantic discovery.## 0.6.1 - 2026-06-28
### Fixed
* Update controller @telorun/lambda to 0.5.1.## 0.6.0 - 2026-06-07
### Added
* Module `description` so registry search and the MCP `search_modules` tool surface the module's purpose.## 0.5.0 - 2026-06-05
### Added
* Update controller @telorun/lambda to 0.5.0.## 0.4.1
