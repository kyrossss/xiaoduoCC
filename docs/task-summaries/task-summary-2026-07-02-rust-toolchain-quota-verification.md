# 小哆CC · Rust 工具链与真实额度后端验证汇总

日期: 2026-07-02 11:49 CST
类型: 技术验证 / 工具链补齐

## 请求

用户继续要求“继续执行”。上一轮剩余的主要阻塞是当前机器没有 `cargo`,因此无法验证真实额度数据接入后的 Rust 后端。

## 本次改动

- 使用官方 rustup 非交互安装方式补齐 Rust 工具链:
  - `rustc 1.96.1 (31fca3adb 2026-06-26)`
  - `cargo 1.96.1 (356927216 2026-06-26)`
- 额外安装标准组件 `rustfmt`:
  - `rustfmt 1.9.0-stable (31fca3adb2 2026-06-26)`
- 未修改真实额度功能代码。
- 新增本总结文件。

## 关键决策

- 优先补齐本地后端验证能力,而不是继续只做静态审阅。
- 使用 `--profile minimal` 安装 Rust,减少额外组件和系统改动。
- `cargo fmt --check` 暴露出多个既有文件格式差异;没有自动执行 `cargo fmt`,避免把大量无关 Rust 文件一起重排。

## 验证

已通过:

```bash
cd "/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc"
. "$HOME/.cargo/env"
cargo check --manifest-path src-tauri/Cargo.toml
cargo check --manifest-path src-tauri/Cargo.toml --all-targets
```

结果:

- `cargo check --manifest-path src-tauri/Cargo.toml`: 通过。
- `cargo check --manifest-path src-tauri/Cargo.toml --all-targets`: 通过。
- Rust 依赖首次下载和编译正常完成。

未通过但未自动修复:

```bash
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
```

原因:

- 多个既有 Rust 文件不符合当前 `rustfmt` 输出,包括 `src-tauri/src/core/auth.rs`、`src-tauri/src/core/models.rs`、`src-tauri/src/core/repository.rs` 等。
- 这些格式差异不是本轮真实额度功能的编译错误。

## 未解决风险

- 尚未运行 Tauri 桌面应用进行真实 ChatGPT 账号登录态下的 `wham/usage` 网络请求验证。
- `cargo fmt --check` 仍会失败,除非后续决定统一格式化 Rust 代码。
- Rust 工具链已安装到用户目录,新 shell 需要加载:

```bash
. "$HOME/.cargo/env"
```

## 后续命令与路径

如需继续验证运行态:

```bash
cd "/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc"
. "$HOME/.cargo/env"
pnpm tauri dev
```

关键文件:

- `src-tauri/src/core/api_client.rs`
- `src-tauri/src/core/repository.rs`
- `src-tauri/src/commands/system.rs`
- `src/components/overview/overview-page.tsx`

