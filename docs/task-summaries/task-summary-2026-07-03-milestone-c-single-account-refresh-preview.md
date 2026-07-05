# Task Summary: Milestone C Single-Account Refresh Preview

Date: 2026-07-03

## Request

Continue Milestone C real-machine validation after confirming that Milestone A's account activation/execution layer is already complete.

## What Changed

- Added a safe CLI command:
  - `cargo run --manifest-path src-tauri/Cargo.toml -- usage-refresh`
- Wired the command through:
  - `src-tauri/src/lib.rs`
  - `src-tauri/src/main.rs`
- Updated the Milestone C checklist:
  - `task-summary-2026-07-03-milestone-c-hardening-and-checklist.md`

## Why

`usage-probe` correctly verifies the real `wham/usage` response shape, but it is intentionally read-only and does not persist quota data.

`daemon-preview` is also intentionally safe and does not refresh usage from the network.

That left a gap in the CLI-only validation path:

1. `usage-probe` proved the endpoint worked.
2. `daemon-preview` still reported `active_usage_missing`.
3. The missing step was a safe way to refresh and persist quota cache without switching accounts.

`usage-refresh` fills that gap. It refreshes the active account's quota using the same path as the GUI overview, persists quota cache, and prints the resulting `UsagePayload`. It does not activate another account, restart Codex, or append the auto-switch log.

## Verification Performed

Passed:

- `cargo check --manifest-path src-tauri/Cargo.toml --all-targets`
- `cargo test --manifest-path src-tauri/Cargo.toml --lib`
- `pnpm exec tsc --noEmit`
- `pnpm build`
- `cargo run --manifest-path src-tauri/Cargo.toml -- usage-probe`
- `cargo run --manifest-path src-tauri/Cargo.toml -- usage-refresh`
- `cargo run --manifest-path src-tauri/Cargo.toml -- daemon-preview`

Rust unit test count: 19 passed.

## Real-Machine Result

`usage-probe` confirmed real quota fields are parsed.

`usage-refresh` returned live API quota data and wrote it to the local quota cache:

- 5-hour window: parsed with `windowMinutes = 300`
- Weekly window: parsed with `windowMinutes = 10080`
- Source: `api`
- Reachable: `true`

After `usage-refresh`, `daemon-preview` changed from:

- `decision.code = active_usage_missing`

to:

- `decision.code = active_healthy`
- `execution.code = decision_only`

This confirms the single-account C-stage CLI chain is now closed:

`usage-probe` -> `usage-refresh` -> `daemon-preview`

## Key Decisions

- Kept `usage-probe` strictly diagnostic and read-only.
- Added a separate `usage-refresh` command instead of making `daemon-preview` do hidden network writes.
- Preserved the safety boundary: preview remains side-effect-light, refresh only writes quota/registry cache, and real switch execution remains isolated in `daemon-run-once`.

## Unresolved Risks

- True switch execution still requires at least two accounts or a controlled second-account snapshot rehearsal.
- Background daemon operation without the GUI open remains a later milestone.
- OAuth token refresh is still not implemented; expired tokens require re-login.
- Updater endpoint, signing, final icon replacement, and release packaging remain open.

## Useful Follow-Up Commands

```bash
cargo run --manifest-path src-tauri/Cargo.toml -- usage-probe
cargo run --manifest-path src-tauri/Cargo.toml -- usage-refresh
cargo run --manifest-path src-tauri/Cargo.toml -- daemon-preview
pnpm tauri dev
```

Avoid `daemon-run-once` unless intentionally testing real activation, because it can write `~/.codex/auth.json` and restart Codex.
