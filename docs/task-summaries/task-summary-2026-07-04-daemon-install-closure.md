# 小哆CC开发总结：后台自动切换安装闭环

## 请求

用户要求继续闭环小哆CC开发。本轮聚焦上轮剩余的后台自动切换服务：让自动切换不只在 GUI 内可预览，还能更可靠地安装为后台服务，并减少“开关显示已开但后台没跑”的假阳性。

## 改动与分析

- 加固 macOS LaunchAgent 安装逻辑：`src-tauri/src/platform/daemon.rs`
  - `install_daemon` 新增 `interval_seconds` 参数。
  - `StartInterval` 不再写死 300 秒，而是跟随用户设置的刷新间隔。
  - 写入新 plist 前会先尝试 unload 旧 plist，避免间隔或路径变更后旧服务继续驻留。
  - `launchctl load -w` 后会检查 label 是否真的注册成功。
  - 安装失败时返回 `launchctl` 的 stderr/stdout，方便真机排查。
  - plist 中的可执行路径和 `CODEX_HOME` 做 XML 转义，避免路径特殊字符破坏 plist。

- 加固自动切换开关状态：`src-tauri/src/core/repository.rs`
  - 开启自动切换时，如果后台服务安装失败，会回滚 registry，不再留下“策略已开启但后台没装好”的假状态。
  - 抽出 `install_auto_switch_daemon_for_interval`，开启服务和刷新间隔变更共用同一安装路径。

- 加固刷新间隔变更：`src-tauri/src/core/repository.rs`
  - 如果自动切换已开启，修改刷新间隔会同步重装后台服务。
  - 重装失败时会回滚 settings，并尽力恢复旧间隔对应的后台服务。

- 增加测试：`src-tauri/src/platform/daemon.rs`
  - 覆盖 plist XML 转义。
  - 覆盖 `launchctl` stdout 诊断格式化。

## 关键决策

- 没有运行真实 `daemon-run-once`，避免写入 `~/.codex/auth.json` 或重启 Codex。
- 没有自动替用户安装 LaunchAgent；安装仍由用户在 UI 中开启自动切换触发。这样保留明确用户动作边界。
- 本轮只做后台安装闭环加固，不伪造第二账号，也不做真实账号切换演练。

## 验证

已完成：

- `cargo fmt --manifest-path src-tauri/Cargo.toml`：通过。
- `cargo check --manifest-path src-tauri/Cargo.toml --all-targets`：通过。
- `cargo test --manifest-path src-tauri/Cargo.toml --lib`：通过，22 passed。
- `pnpm build`：通过。
- `pnpm release:check`：通过。
  - 前端构建通过。
  - Rust check 通过。
  - Rust 单测 22 passed。
  - updater endpoint/pubkey 为空仍为本地手动发布预期警告。
- `pnpm tauri build --bundles app --no-sign`：通过。
- `plutil -lint src-tauri/target/release/bundle/macos/小哆CC.app/Contents/Info.plist`：通过。
- `src-tauri/target/release/xiaoduo-cc daemon-preview`：安全预览通过。
  - `execution.attempted=false`
  - `switched=false`
  - 未执行真实切换。

## 当前产物

- 本地应用包：
  - `src-tauri/target/release/bundle/macos/小哆CC.app`
- 主要改动文件：
  - `src-tauri/src/platform/daemon.rs`
  - `src-tauri/src/core/repository.rs`

## 未解决风险与后续

- 当前本机预览仍显示 `serviceState=notInstalled`，因为本轮没有主动替用户安装 LaunchAgent。需要从 GUI 设置页开启自动切换后观察状态是否变为 `running`。
- 完整多账号切换仍需要至少两个真实账号或安全演练快照。
- 严格公开发布仍需 updater endpoint、updater pubkey、代码签名和 notarization。
- Windows 计划任务仍保持 5 分钟固定间隔；本轮主要闭环 macOS 发布路径。

## 建议真机闭环步骤

```bash
open "src-tauri/target/release/bundle/macos/小哆CC.app"
```

然后在设置页开启自动切换，观察服务状态是否变为“运行中”。如失败，界面会拿到更具体的 `launchctl` 错误信息。

