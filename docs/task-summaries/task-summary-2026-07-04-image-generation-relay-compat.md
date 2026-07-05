# Image 声明兼容与中转 403 防护开发记录

## 用户要求

- 用户指出此前的 “Image 声明兼容” 不是前端图片 import 声明，而是中转请求里的生图工具声明兼容。
- 目标是关闭中转请求里的生图工具声明，避免不支持生图的上游返回 403。
- 用户要求检索原来的程序包，并强调该功能很重要。

## 原版包检索结论

- 已挂载并检索 `/Users/kyros/Desktop/AiMaMi-1.1.8-universal.dmg`。
- 原版成品二进制中存在完整 relay 模块痕迹：
  - `src/core/relay/proxy_server.rs`
  - `src/core/relay/translator.rs`
  - `src/core/relay/config_takeover.rs`
  - `src/core/relay/codex_writer.rs`
- 原版二进制中检索到关键配置片段：
  - `[features]`
  - `image_generation = false`
- 这说明原版确实通过 Codex 配置的 feature 开关关闭生图能力声明，而不是单纯 UI 提示。
- 检索后已卸载 `/Volumes/AiMaMi`。

## 本次实现

- 新增 `src-tauri/src/core/codex_features.rs`：
  - 读取 `~/.codex/config.toml` 中 `[features].image_generation` 当前状态；
  - 在缺少 `[features]` 时自动追加；
  - 在已有 `image_generation = true` 时改为 `false`；
  - 已经为 `false` 时保持幂等，不重复改写；
  - 尽量用行级修改保留用户其他 Codex 配置。
- 新增后端命令：
  - `load_image_generation_compatibility`
  - `disable_image_generation_for_relay`
- 新增 CLI：
  - `image-compat-status`
  - `image-compat-disable`
- 维护页新增真实按钮：
  - “生图声明兼容”
  - 点击后写入 `[features] image_generation = false`
  - 提示需要重启 Codex 后生效。
- 功能对齐检查新增状态：
  - “Image 声明兼容”
  - 已关闭时显示已对齐；
  - 未关闭时提示不支持生图的中转上游可能返回 403。
- 维护页路径区新增 `Codex 配置`，方便直接打开 `~/.codex/config.toml`。

## 涉及文件

- `src-tauri/src/core/codex_features.rs`
- `src-tauri/src/core/mod.rs`
- `src-tauri/src/core/models.rs`
- `src-tauri/src/core/repository.rs`
- `src-tauri/src/commands/system.rs`
- `src-tauri/src/lib.rs`
- `src-tauri/src/main.rs`
- `src/types/index.ts`
- `src/lib/api.ts`
- `src/components/maintenance/maintenance-page.tsx`
- `src/locales/zh.json`
- `src/locales/en.json`

## 验证

- `pnpm build` 通过。
- `cargo test --manifest-path src-tauri/Cargo.toml codex_features -- --nocapture` 通过，4 项新增单测全部通过。
- 使用临时 `CODEX_HOME` 实测：
  - `image-compat-disable` 写出 `[features] image_generation = false`；
  - `image-compat-status` 能识别 `disabled: true`；
  - 未修改真实 `~/.codex/config.toml`。
- `pnpm release:check` 通过：
  - 前端构建通过；
  - Rust check 通过；
  - Rust 单测 43 项全部通过。

## 已知说明

- 本次没有恢复原版完整 relay proxy/provider 接管模块，只实现用户明确指出的关键兼容开关。
- 该兼容项会修改 Codex 本地配置，属于显式维护动作，不在启动时静默写入。
- 写入后需要重启 Codex 才能确保新配置被 Codex 进程读取。
- `release:check` 仍提示 updater endpoint/pubkey 为空，这是既有发布基建项，不是本次改动引入。

## 后续建议

- 若继续补齐原版 relay provider 管理，需要单独设计 provider 存储、模型列表、健康检查、本地 proxy 和请求翻译层。
- 若未来启用真实 relay proxy，应在请求转发层再加一道防线：发现上游因 `image_url` 或 `image_generation` 返回 403 时，自动剥离相关工具声明后重试一次。
