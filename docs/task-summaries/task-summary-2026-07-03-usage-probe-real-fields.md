# Task Summary: usage-probe Real Field Closure

Date: 2026-07-03

## Request

Continue Milestone C hardening after the `usage-probe` diagnostic confirmed that the real `wham/usage` response shape differs slightly from the original parser assumptions.

## What Changed

- Updated quota window parsing in `src-tauri/src/core/api_client.rs`.
- Added support for real `wham/usage` fields:
  - `limit_window_seconds` / `limitWindowSeconds`
  - `reset_after_seconds` / `resetAfterSeconds`
  - `reset_at` / `resetAt`
- Converted `limit_window_seconds` into `window_minutes`.
- Changed reset-time priority so server-provided absolute `reset_at` wins when both absolute and relative reset fields are present.
- Added a focused unit test for the real observed `wham/usage` window shape.

## Key Decisions

- Prefer `reset_at` over `reset_after_seconds` because the endpoint already provides a canonical absolute reset timestamp.
- Keep `reset_after_seconds` as a fallback for response variants that do not include an absolute reset timestamp.
- Keep `usage-probe` read-only; it still does not write files, restart Codex, or trigger account switching.

## Real Probe Result

The endpoint returned quota data under `rate_limit.primary_window` and `rate_limit.secondary_window`.

The parser now extracts:

- Primary / 5-hour window: `window_minutes = 300`, `resets_at` from server `reset_at`.
- Secondary / weekly window: `window_minutes = 10080`, `resets_at` from server `reset_at`.

Sensitive account identifiers and email values were not recorded here.

## Verification

Passed:

- `cargo test --manifest-path src-tauri/Cargo.toml --lib core::api_client::tests`
- `cargo test --manifest-path src-tauri/Cargo.toml --lib`
- `cargo check --manifest-path src-tauri/Cargo.toml --all-targets`
- `pnpm exec tsc --noEmit`
- `pnpm build`
- `cargo run --manifest-path src-tauri/Cargo.toml -- usage-probe`

Rust unit test count after this change: 19 passed.

## Unresolved Risks

- True switch execution still needs a multi-account real-machine scenario; a single account can verify quota refresh and healthy/no-candidate decisions, but cannot naturally trigger `switch_candidate`.
- Token expiration refresh is still not implemented; expired OAuth tokens still require re-login.
- Background daemon behavior without the GUI open remains a separate milestone.
- The updater endpoint and final app icon replacement remain packaging/release items.

## Useful Next Commands

```bash
cargo run --manifest-path src-tauri/Cargo.toml -- usage-probe
cargo run --manifest-path src-tauri/Cargo.toml -- daemon-preview
pnpm tauri dev
```

Avoid running `daemon-run-once` unless intentionally testing real account activation, because it can write `~/.codex/auth.json` and restart Codex.

## Useful Paths

- Parser: `src-tauri/src/core/api_client.rs`
- Repository / quota persistence / daemon flow: `src-tauri/src/core/repository.rs`
- CLI dispatch: `src-tauri/src/lib.rs`, `src-tauri/src/main.rs`
- Previous C checklist: `task-summary-2026-07-03-milestone-c-hardening-and-checklist.md`
