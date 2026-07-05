# Task Summary: Three-Round Release Closure

Date: 2026-07-04

## Request

Run three rounds of closure testing, reasoning, verification, completion, and optimization for 小哆CC only.

## Round 1: Release Artifact and Safe Runtime Verification

Verified:

- `pnpm release:check` passes.
- Built `.app` contains expected bundle metadata:
  - bundle id: `cc.xiaoduo.desktop`
  - version: `1.0.0`
  - icon: `Contents/Resources/icon.icns`
- `src-tauri/target/release/xiaoduo-cc daemon-preview` is safe:
  - `usageRefresh.attempted=false`
  - `execution.attempted=false`
  - no account switch, no auth rewrite, no restart.

Finding:

- `codesign --verify --deep --strict` fails on the current `.app` because it is intentionally built with `--no-sign`. This is expected for local/manual release, but must not be confused with public release readiness.

## Round 2: Release Check Optimization

Changed `scripts/release_check.mjs`:

- Detects built macOS app if present.
- Verifies app bundle files:
  - `Contents/Info.plist`
  - `Contents/MacOS/xiaoduo-cc`
  - `Contents/Resources/icon.icns`
- Reads bundle id and version from packaged `Info.plist` and compares them to project config.
- Treats unsigned `.app` as a warning in normal mode.
- Treats unsigned `.app` as a failure in strict mode.

Validated behavior:

- `pnpm release:check` passes for local/manual release.
- `node scripts/release_check.mjs --strict` fails as intended until updater endpoint, updater pubkey, and code signing are configured.

## Round 3: Documentation and Final Verification

Updated `RELEASE.md`:

- Clarified local/manual `.app` release vs strict public update release.
- Documented that `codesign --verify` is expected to fail for `--no-sign` artifacts.
- Added `daemon-preview` as a safety gate.
- Added strict release requirement for a valid code signature.

Final verification passed:

- `pnpm release:check`
- `src-tauri/target/release/xiaoduo-cc daemon-preview`
- `plutil -lint src-tauri/Info.plist`
- `plutil -lint src-tauri/target/release/bundle/macos/小哆CC.app/Contents/Info.plist`

`pnpm release:check` includes:

- `pnpm build`
- `cargo check --manifest-path src-tauri/Cargo.toml --all-targets`
- `cargo test --manifest-path src-tauri/Cargo.toml --lib`

Rust unit test count: 20 passed.

## Current Release State

Local/manual release is ready:

```text
src-tauri/target/release/bundle/macos/小哆CC.app
```

Strict public release is correctly blocked until:

- updater endpoint is configured,
- updater public key is configured,
- the app is code-signed,
- notarization is handled for public macOS distribution.

## Files Changed

- `scripts/release_check.mjs`
- `RELEASE.md`
- `task-summary-2026-07-04-three-round-release-closure.md`

## Remaining Risks

- Real two-account auto-switch execution still needs a second account or controlled snapshot rehearsal.
- OAuth token refresh is still not implemented; expired tokens require re-login in Codex.
- Public release still needs signing/notarization and updater publishing infrastructure.
