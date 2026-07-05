# 小哆CC Local Core And Plugin Hardening Summary

Date: 2026-07-02

## Requested
- Continue from the initial copy/rename work.
- Start replacing the unopen/audited-sensitive parts with local, auditable 小哆CC code.
- Remove the explicit third-party image plugin data flow.
- Add a baseline CSP.

## Changed Or Analyzed
- Added local Rust modules that were referenced but missing:
  - `src-tauri/src/core/auth.rs`
  - `src-tauri/src/core/api_client.rs`
  - `src-tauri/src/core/analytics.rs`
  - `src-tauri/src/core/quota_store.rs`
  - `src-tauri/src/core/bootstrap_cache.rs`
- Registered those modules in `src-tauri/src/core/mod.rs`.
- Added a local-only `load_snapshot` Tauri command and registered it in `src-tauri/src/lib.rs`.
- Updated `src/lib/api.ts` so frontend command arguments match the Rust command signatures.
- Renamed and hardened the image plugin:
  - `plugins/niu-image-gen` -> `plugins/xiaoduo-image-gen`
  - default endpoint changed from the removed third-party relay to `https://api.openai.com/v1/images/generations`
  - default model is `gpt-image-1`
  - endpoint/model can be configured locally with `--set-api-base` and `--set-model`
  - config now lives under `~/.codex/xiaoduo-cc/image-gen-config.json`
- Added baseline CSP in `src-tauri/tauri.conf.json`.
- Added `pnpm-workspace.yaml` with `allowBuilds.esbuild: true` so pnpm 11 can build Vite.
- `pnpm build` created `dist/`, `node_modules/`, and `pnpm-lock.yaml`.

## Key Decisions
- `auth.rs` only parses local `auth.json` and snapshots metadata; it does not send credentials anywhere.
- `api_client.rs` only tests reachability against `https://api.openai.com/v1/models`; it uses a configured proxy only for that explicit OpenAI request.
- `analytics.rs` defines local analytics payload types only; no analytics upload endpoint exists.
- `quota_store.rs` and `bootstrap_cache.rs` are local JSON stores under `~/.codex/xiaoduo-cc/`.
- The image plugin no longer has any `api.iiiiitoken.com` reference. Custom relay use now requires explicit local configuration.

## Verification Performed
- `pnpm install`
  - Passed after approving `esbuild` through `pnpm-workspace.yaml`.
- `pnpm build`
  - Passed: TypeScript and Vite production build completed.
- `node --check plugins/xiaoduo-image-gen/scripts/generate.mjs`
  - Passed.
- Parsed JSON files with Node:
  - `package.json`
  - `src-tauri/tauri.conf.json`
  - `src-tauri/capabilities/default.json`
  - `src/locales/en.json`
  - `src/locales/zh.json`
  - `plugins/xiaoduo-image-gen/.codex-plugin/plugin.json`
- Ran image plugin config probe with isolated `HOME`:
  - `env HOME=/private/tmp/xiaoduo-image-gen-test node plugins/xiaoduo-image-gen/scripts/generate.mjs --get-config`
  - Result showed no key, OpenAI default API base, and default model.
- Scanned app files excluding summaries, `node_modules`, and `dist` for old names/endpoints:
  - `iiiiitoken`
  - `gpt-image-2-x`
  - `niu-image-gen`
  - `Niu Image Gen`
  - `dev.aimami`
  - `AiMaMi`
  - `aimami`
  - `CodexMate`
  - `codexmate`
  - `~/.codex/codexmate`
  - Result: no matches.
- Confirmed original `AiMaMi` clone remains clean:
  - `git -C AiMaMi status --short --branch`
  - Result: `## main...origin/main`

## Unresolved Risks
- Rust compile verification was not run because `cargo` is not installed or not available on `PATH`.
- The local `auth.rs` parser is intentionally conservative; real-world `auth.json` variants may need more claim aliases after testing with actual files.
- The OpenAI image model default may need adjustment if the target API/model policy changes.
- CSP is a baseline and may need tightening or relaxing after running the packaged Tauri app.
- `dist/`, `node_modules/`, and `pnpm-lock.yaml` were generated during verification and left in place.

## Useful Follow-Up Commands And Paths
- Working copy: `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc`
- Frontend build: `pnpm build`
- Image plugin config check:
  - `node plugins/xiaoduo-image-gen/scripts/generate.mjs --get-config`
- Old endpoint/name scan:
  - `rg -n "iiiiitoken|gpt-image-2-x|niu-image-gen|Niu Image Gen|dev\\.aimami|AiMaMi|aimami|CodexMate|codexmate|~/.codex/codexmate" . --glob '!task-summary-*.md' --glob '!node_modules/**' --glob '!dist/**'`
- After installing Rust:
  - `cargo check --manifest-path src-tauri/Cargo.toml`
  - `cargo test --manifest-path src-tauri/Cargo.toml`
