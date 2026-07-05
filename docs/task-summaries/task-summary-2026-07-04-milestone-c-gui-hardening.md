# Task Summary: Milestone C GUI Hardening

Date: 2026-07-04

## Request

Continue Milestone C GUI inspection after the CLI quota chain had already closed.

## What Changed

- Fixed Tauri dev startup:
  - Added a minimal updater config in `src-tauri/tauri.conf.json` so the updater plugin no longer crashes on `null` config.
  - Pinned Tauri frontend packages in `package.json` / `pnpm-lock.yaml` to match the Rust-side Tauri minor versions.
- Removed a dangerous implicit side effect:
  - `load_snapshot_local()` no longer auto-installs/starts the auto-switch LaunchAgent just because auto-switch is enabled.
  - Added a regression test: `load_snapshot_does_not_install_auto_switch_daemon`.
  - Isolated test LaunchAgent paths into temp directories so tests do not touch `~/Library/LaunchAgents`.
- Added a main-window creation fallback:
  - If Tauri does not create the configured `main` window, startup now creates it explicitly with the expected 1200x800 / min 960x640 settings.
- Made updater UX quiet while release endpoint is not configured:
  - "Updater does not have any endpoints set" is treated as unconfigured, not as a blocking error overlay.
- Cleaned the overview account switcher:
  - Removed hardcoded `Team-Shared 96%`.
  - Current account row now uses real remaining quota.
  - Backup row now shows real backup-candidate count or "待添加".

## GUI Findings

- The GUI now opens successfully in `pnpm tauri dev`.
- The overview page displays real quota meters:
  - 5-hour window rendered with real used/remaining values.
  - Weekly window rendered with real used/remaining values.
  - API source pill displays `API`.
  - Threshold warning color activates when the 5-hour window reaches the configured threshold.
- Recent sessions render real local session data and show the total count.
- Smart routing and auto-switch cards render.
- No `daemon-run-once` process is started by merely opening the GUI.
- No `cc.xiaoduo.auto-switch.plist` is created by merely opening the GUI.

## Key Decisions

- Keep "read status" paths side-effect-light. Installing or starting the auto-switch daemon should happen only through explicit user action such as enabling auto-switch, not from opening the dashboard.
- Keep updater endpoint/signing as a release milestone. Until configured, the update check should not block the dashboard.
- Avoid fake demo values in full-state UI. Demo/preview affordances are fine, but the normal dashboard should show real data or neutral placeholders.

## Verification

Passed:

- `cargo test --manifest-path src-tauri/Cargo.toml --lib`
- `cargo check --manifest-path src-tauri/Cargo.toml --all-targets`
- `pnpm exec tsc --noEmit`
- `pnpm build`
- `pnpm tauri dev`

Rust unit test count: 20 passed.

Runtime safety checks after GUI launch:

- No `xiaoduo-cc daemon-run-once` process.
- No `~/Library/LaunchAgents/cc.xiaoduo.auto-switch.plist`.

## Remaining Risks

- Coordinate-based automated clicking was unreliable in the current multi-window desktop environment, so the "演示空态" click path still benefits from a quick manual pass.
- True account switching still requires a second real account or a controlled second snapshot rehearsal.
- Updater endpoint, signing key, final app icon, and release packaging remain Milestone D items.
- OAuth token refresh is still not implemented.

## Useful Paths

- GUI page: `src/components/overview/overview-page.tsx`
- Update hook: `src/hooks/use-update-check.ts`
- Tauri startup: `src-tauri/src/lib.rs`
- Snapshot / daemon safety test: `src-tauri/src/core/repository.rs`
- Tauri config: `src-tauri/tauri.conf.json`
