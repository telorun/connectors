# Changelog

## 0.6.0 - 2027-01-02
### Added
* Built on telo 0.153 and http-server 0.54.1. Breaking: needs telo 0.153 or later, which reads the `site` address as `needs.site` and refuses the `resources.site` used before.

## 0.5.0 - 2027-01-01
### Added
* Built on telo 0.152: the modules it imports are on their latest versions. Breaking: needs telo 0.152 or later.

## 0.4.0 - 2026-12-28
### Added
* Upgrade standard-module imports to their latest versions and declare kinds by role (`extends: Telo.Operation` and siblings) in place of the removed `capability:`. Requires telo >=0.150.0. No kind or field changes.

## 0.3.0 - 2026-12-20
### Added
* Upgrade standard-module imports to their latest versions (telo 0.147.0). The required telo floor rises to the measured minimum: auth and sheets >=0.96.0, gmail and sign-in >=0.147.0. No kind or field changes.

## 0.2.0 - 2026-11-28
### Added
* Upgraded standard-module imports to their latest published versions.

## 0.1.3 - 2026-11-14
### Fixed
* Use the built-in Telo.Sequence in place of the deprecated Run.Sequence, and drop the run import. Behavior is unchanged.

## 0.1.2 - 2026-11-14
### Fixed
* BrowserSignIn's pendingTtl is now declared as a Telo.Duration, matching the oauth-client field it is forwarded into; the current analyzer rejected the string declaration (TEMPLATE_FORWARD_INCOMPATIBLE). Duration strings such as 10m are still accepted.

## 0.1.0 - 2026-10-22
### Added
* New `google/sign-in` module: `BrowserSignIn`, a mountable sign-in-with-Google route pair for web applications. `GET <path>` (default `/auth/google`) redirects to Google's consent screen and `GET <path>/callback` exchanges the code and stores the grant in a `GoogleTokenSource`, then redirects to `returnTo`. The redirect URI is built from the application's public address — the library declares a `site` need of type `Telo.PublicUrl` that the application forwards at the import — so no domain name is written in a manifest. Requires telo >= 0.118.0.
