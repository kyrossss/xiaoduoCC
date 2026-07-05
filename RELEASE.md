# 小哆CC Release Checklist

This project supports two release levels:

- **Local app release**: build a distributable macOS `.app` without self-update.
- **Strict update release**: build with updater endpoint and signing key configured.

## Local App Release

Use this when distributing the app manually or validating a release candidate on a local Mac.

```bash
pnpm release:local:package
```

Expected artifact:

```text
release-local/小哆CC-1.0.0-macos-local/小哆CC.app
```

The local app release intentionally uses `--no-sign`, then writes a local package manifest, CLI checksum, and validation notes under `release-local/`. Code signing, notarization, and updater publishing are separate release steps.

Because this artifact is unsigned, `codesign --verify --deep --strict` is expected to fail. Use `pnpm release:check` for local/manual release readiness; use `pnpm release:check:strict` only for public update releases.

## Strict Update Release

Before running a strict release, configure the updater block in `src-tauri/tauri.conf.json`:

```json
{
  "plugins": {
    "updater": {
      "endpoints": ["https://example.com/xiaoduo-cc/latest.json"],
      "pubkey": "TAURI_SIGNING_PUBLIC_KEY"
    }
  }
}
```

Then run:

```bash
pnpm release:check:strict
pnpm tauri build
```

Strict release requires:

- A real updater endpoint.
- A real Tauri updater public key.
- A valid code signature for the built `.app`.
- A signed update artifact and matching update manifest.
- macOS code signing and notarization if shipping outside a controlled local test.

## Safety Gates

Do not mark a build as production-ready until these are intentionally accepted or completed:

- `pnpm release:check` passes.
- `pnpm tauri build --bundles app --no-sign` produces `小哆CC.app`.
- `src-tauri/target/release/xiaoduo-cc daemon-preview` is safe and reports `execution.attempted=false`.
- The app icon no longer matches the source AiMaMi icon.
- Opening the GUI does not install or start the auto-switch daemon implicitly.
- Real automatic account switching is tested with a second account or a controlled second snapshot rehearsal.
- Self-update is either configured and tested, or explicitly disabled for the release channel.
- Expired OAuth token behavior is documented for the user; the app now attempts a silent refresh once and falls back to Codex re-login if refresh fails.

## Commands

```bash
pnpm build
cargo check --manifest-path src-tauri/Cargo.toml --all-targets
cargo test --manifest-path src-tauri/Cargo.toml --lib
pnpm self:check
pnpm release:local:package
pnpm tauri build --bundles app --no-sign
```
