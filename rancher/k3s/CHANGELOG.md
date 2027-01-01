# Changelog

## 0.8.1 - 2027-01-01
### Fixed
* `K3s.Server` and `K3s.Agent` run on telo 0.151 and later: an install or readiness failure names the machine through `self.metadata.name`, since those versions refuse `self.name`.

## 0.8.0 - 2026-12-28
### Added
* Upgrade standard-module imports to their latest versions and declare kinds by role (`extends: Telo.Operation` and siblings) in place of the removed `capability:`. Server and Agent are Telo.Task kinds that start their converge sequence through `targets:`. Requires telo >=0.148.0. No field changes.

## 0.7.0 - 2026-12-20
### Added
* Upgrade standard-module imports to their latest versions (telo 0.147.0). No kind or field changes.

## 0.6.0 - 2026-11-28
### Added
* Upgraded standard-module imports to their latest published versions.

## 0.5.0 - 2026-11-14
### Added
* Use the built-in Telo.Sequence in place of the deprecated Run.Sequence, and drop the run import. Behavior is unchanged, but the built-in needs a newer runtime: requires.telo rises to >=0.128.0.

## 0.4.2 - 2026-11-14
### Fixed
* Declare the minimum telo runtime (requires.telo >=0.89.0).

## 0.4.1 - 2026-11-03
### Fixed
* Rename the hyphenated `!ref node-a` / `!ref node-b` in the Server and Agent examples to `nodeA` / `nodeB`; newer telo CLIs reject hyphens in references. Examples and docs only, no change to behavior.
* Templates dispatch with '!ref' to literally named entries and the token is passed with '!cel', replacing deprecated forms. No change to the public kinds.

## 0.4.0 - 2026-10-22
### Added
* Bumped standard-module dependencies: shell 0.13.0, run 0.28.0.

## 0.3.0 - 2026-09-03
### Added
* Upgrade the `run` import to 0.26.0. A controller-only release — every kind schema `K3s` builds on is unchanged; only the module's JS controller layer moved.

## 0.2.0 - 2026-08-21
### Added
* Initial k3s module: K3s.Node (abstract), K3s.Server and K3s.Agent converge a machine reachable through any Shell.Host onto a pinned k3s version and a fully typed /etc/rancher/k3s/config.yaml, probing version and config hash first so an unchanged apply installs nothing and restarts nothing.
