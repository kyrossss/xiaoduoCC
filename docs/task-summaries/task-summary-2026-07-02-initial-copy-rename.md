# 小哆CC Initial Copy And Rename Summary

Date: 2026-07-02

## Requested
- Keep the original `AiMaMi` clone untouched.
- Create a `xiaoduo-cc` working copy.
- Start the first rename/rebrand pass from AiMaMi to 小哆CC.

## Changed Or Analyzed
- Created `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc` from the original clone, excluding `.git`.
- Renamed visible app branding from `AiMaMi` to `小哆CC` across UI text, locales, README files, menu labels, logs, comments, and capability descriptions.
- Renamed package and runtime identifiers:
  - npm package: `xiaoduo-cc`
  - Cargo package/bin: `xiaoduo-cc`
  - Rust library crate: `xiaoduo_cc_lib`
  - Tauri product and bundle name: `小哆CC`
  - Tauri identifier: `cc.xiaoduo.desktop`
  - macOS auto-switch label/plist: `cc.xiaoduo.auto-switch`
  - Windows scheduled task: `XiaoduoCCAutoSwitch`
  - single-instance paths and lock files: `cc.xiaoduo.desktop` / `xiaoduo-cc-*`
- Moved app-managed data from `~/.codex/codexmate/` to `~/.codex/xiaoduo-cc/`.
- Renamed the internal path field from `codexmate_dir` to `app_data_dir`.
- Renamed `src-tauri/icons/AiMaMi.iconset` to `src-tauri/icons/XiaoduoCC.iconset`.

## Key Decisions
- The working copy does not include `.git`; it can become a fresh 小哆CC repository later.
- Cargo binary name is ASCII `xiaoduo-cc`, while the user-facing product name remains `小哆CC`.
- Removed the old upstream repository URL from `src-tauri/Cargo.toml` instead of replacing it with a fake 小哆CC URL.
- Did not migrate existing `~/.codex/codexmate/` data automatically into the new 小哆CC data directory, to avoid silently mixing old AiMaMi-managed state into the new fork.
- Left visual icon image contents unchanged for now; only the iconset directory name was changed.

## Verification Performed
- Confirmed original clone remains clean:
  - `git -C AiMaMi status --short --branch`
  - Result: `## main...origin/main`
- Confirmed the working copy does not include `.git`.
- Scanned application files for old identifiers before this summary file was added:
  - `AiMaMi`, `AIMAMI`, `aimami`, `CodexMate`, `codexmate`, `dev.aimami`, and `~/.codex/codexmate`
  - Result: no matches in the renamed app tree, except the intentionally unchanged `niu-image-gen` plugin name and endpoint references.
- Parsed core JSON files successfully with Node:
  - `package.json`
  - `src-tauri/tauri.conf.json`
  - `src-tauri/capabilities/default.json`
  - `src/locales/en.json`
  - `src/locales/zh.json`
- Confirmed the missing sensitive modules are still missing from visible source:
  - `auth`
  - `api_client`
  - `analytics`
  - `quota_store`
  - `bootstrap_cache`

## Unresolved Risks
- Rust verification was not run because `cargo`/`rustc` are not installed or not available on `PATH` in this environment.
- Frontend build was not run because dependencies are not installed and there is no lockfile in the copied repository.
- The project still references missing Rust modules, so `cargo check` is expected to fail until 小哆CC implements local versions of those modules.
- `plugins/niu-image-gen` still hardcodes `https://api.iiiiitoken.com/v1/images/generations` and writes `~/.codex/niu-image-gen-config.json`; this remains the explicit third-party data flow to remove or replace next.
- `src-tauri/tauri.conf.json` still has `"csp": null`; CSP hardening is still pending.
- Icons and screenshots still use the inherited visual assets.

## Useful Follow-Up Commands And Paths
- Working copy: `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc`
- Original clone: `/Users/kyros/Desktop/coze/xiaoduo CC/AiMaMi`
- Check old-name residue:
  - `rg -n "AiMaMi|AIMAMI|aimami|CodexMate|codexmate|dev\\.aimami|~/.codex/codexmate" . --glob '!task-summary-*.md'`
- Check third-party plugin residue:
  - `rg -n "iiiiitoken|niu-image-gen" plugins src src-tauri`
- After installing Rust:
  - `cargo check --manifest-path src-tauri/Cargo.toml`
- After installing Node dependencies:
  - `pnpm install`
  - `pnpm build`
