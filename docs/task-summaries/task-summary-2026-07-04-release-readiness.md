# Task Summary: Release Readiness Closure

Date: 2026-07-04

## Request

Continue developing 小哆CC directly toward a publishable state, without switching to other projects.

## What Changed

- Added release automation:
  - `pnpm release:check`
  - `pnpm release:check:strict`
  - `pnpm release:mac`
- Added `scripts/release_check.mjs`:
  - Verifies version consistency across `package.json`, `tauri.conf.json`, and `Cargo.toml`.
  - Checks product name, bundle identifier, release icons, and icon divergence from the old AiMaMi source icon.
  - Runs frontend build, Rust all-target check, and Rust unit tests.
  - Warns when updater endpoint/pubkey are empty.
  - Fails in `--strict` mode if updater endpoint/pubkey are missing.
- Added `RELEASE.md`:
  - Separates local `.app` release from strict self-update release.
  - Documents publish gates, commands, updater requirements, and known external risks.
- Added `src-tauri/Info.plist`:
  - Fixes Tauri macOS bundling failure caused by missing `Info.plist`.
  - Adds app category and macOS privacy usage descriptions for microphone, speech recognition, and Apple Events.

## Verification

Passed:

- `plutil -lint src-tauri/Info.plist`
- `pnpm release:check`
- `pnpm tauri build --bundles app --no-sign`

The release check ran and passed:

- `pnpm build`
- `cargo check --manifest-path src-tauri/Cargo.toml --all-targets`
- `cargo test --manifest-path src-tauri/Cargo.toml --lib`

Rust unit test count: 20 passed.

## Release Artifact

Built local macOS app:

```text
src-tauri/target/release/bundle/macos/小哆CC.app
```

Artifact notes:

- Size: about 18 MB.
- Bundle identifier: `cc.xiaoduo.desktop`.
- Version: `1.0.0`.
- Icon resource exists at `Contents/Resources/icon.icns`.
- Build used `--no-sign`, so this is a local/manual release artifact, not a notarized public installer.

## Remaining Release Gates

- Self-update is not enabled because `src-tauri/tauri.conf.json` still has empty updater `endpoints` and `pubkey`.
- macOS public distribution still needs signing and notarization.
- True automatic account switching still needs a second real account or a controlled second snapshot rehearsal.
- Expired OAuth tokens still require re-login in Codex; automatic token refresh is not implemented.
- A final manual GUI pass is still useful for the demo empty-state click path and real-device notch overlay behavior.

## Useful Paths

- Release checklist: `RELEASE.md`
- Release check script: `scripts/release_check.mjs`
- macOS bundle metadata: `src-tauri/Info.plist`
- Built app: `src-tauri/target/release/bundle/macos/小哆CC.app`
