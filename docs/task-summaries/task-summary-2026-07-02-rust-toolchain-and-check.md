# 小哆CC Rust 工具链与校验总结

## 请求

用户要求继续推进 AiMaMi 到小哆CC 的工作副本改造，重点把项目从“前端能构建”推进到 Rust 侧也能完整检查、测试，并继续保持原始克隆不被改动。

## 本轮变更

- 在工作副本内安装了本地 Rust 工具链，路径为 `.tooling/rustup` 和 `.tooling/cargo`，避免依赖系统全局 Rust 环境。
- 修复 `src-tauri/src/platform/audio_feedback.rs` 对缺失音频资源的编译期依赖，移除 `include_bytes!`，改为使用固定的提示音回退时长计算。
- 在 `src-tauri/src/lib.rs` 补齐 `run_daemon_once_cli()`，让 `src-tauri/src/main.rs` 引用的 CLI 分支可以通过编译。
- 清理 Rust 侧无用代码和 warning 来源，包括：
  - `src-tauri/src/commands/tray_menu.rs` 的未使用导入；
  - `src-tauri/src/core/repository.rs` 的未使用局部变量、未使用字段和未调用方法。

## 关键决定

- 音频反馈缺失资源没有临时补空 wav 文件，而是把编译期嵌入改为确定性回退延迟。这样不会把未知或伪造资源混进项目，也让源码更容易审计。
- Rust 工具链放在工作副本 `.tooling/` 下，便于复现当前校验结果；后续如需提交仓库，可决定是否将该目录加入忽略规则或改用项目文档说明安装方式。
- `run_daemon_once_cli()` 只构建并输出本地 daemon payload JSON，不引入新的网络行为。

## 验证

在 `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc` 执行并通过：

```bash
env PATH="/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/.tooling/cargo/bin:$PATH" CARGO_HOME="/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/.tooling/cargo" RUSTUP_HOME="/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/.tooling/rustup" cargo check --manifest-path src-tauri/Cargo.toml
```

结果：通过，0 warning。

```bash
env PATH="/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/.tooling/cargo/bin:$PATH" CARGO_HOME="/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/.tooling/cargo" RUSTUP_HOME="/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/.tooling/rustup" cargo test --manifest-path src-tauri/Cargo.toml
```

结果：通过，7 个 Rust 单元测试全部通过。

```bash
pnpm build
```

结果：通过。Vite 仅提示 Tauri API 同时被静态和动态导入导致不会拆成独立 chunk，不是构建失败。

```bash
rg -n "iiiiitoken|gpt-image-2-x|niu-image-gen|Niu Image Gen|dev\.aimami|AiMaMi|aimami|CodexMate|codexmate|~/.codex/codexmate" . --glob '!task-summary-*.md' --glob '!node_modules/**' --glob '!dist/**' --glob '!.tooling/**' --glob '!src-tauri/target/**'
```

结果：无输出，当前工作副本源码中未发现旧品牌名、旧插件名、旧 bundle id 或第三方图片中转残留。

```bash
git -C "/Users/kyros/Desktop/coze/xiaoduo CC/AiMaMi" status --short --branch
```

结果：`## main...origin/main`，原始克隆没有本轮改动。

## 未解决风险

- 目前验证到 `cargo check`、`cargo test` 和 `pnpm build`，还没有执行完整 Tauri 打包、签名、公证、启动后的 UI/系统权限联调。
- `.tooling/`、`node_modules/`、`dist/`、`src-tauri/target/` 是本地构建/工具链产物，后续如果要初始化 Git 仓库，需要配置忽略规则。
- 更新服务器、发布签名、公证、图标资源和安装包元数据还需要按小哆CC 的正式分发策略继续整理。

## 有用路径

- 工作副本：`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc`
- 原始克隆：`/Users/kyros/Desktop/coze/xiaoduo CC/AiMaMi`
- 本地 Rust cargo：`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/.tooling/cargo/bin/cargo`
- Tauri Rust 入口：`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src-tauri/src/lib.rs`
- 音频反馈修复：`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src-tauri/src/platform/audio_feedback.rs`
