# 小哆CC 收尾打磨报告

## 本轮请求

继续打磨低优先但有质量收益的收尾项,重点处理:

- LaunchAgent 日志路径从 `/tmp` 迁移到应用数据目录。
- 评估并收紧 CSP `unsafe-eval`。
- 将安全门禁纳入检查脚本,防止后续回退。

## 已完成改动

### 1. LaunchAgent 日志路径迁移

涉及文件:

- `src-tauri/src/platform/daemon.rs`

改动:

- macOS LaunchAgent 的标准输出日志从:
  - `/tmp/xiaoduo-cc-auto-switch.log`
  - `/tmp/xiaoduo-cc-auto-switch-error.log`
- 迁移到:
  - `~/.codex/accounts/auto-switch-daemon.log`
  - `~/.codex/accounts/auto-switch-daemon-error.log`

新增测试:

- `auto_switch_daemon_logs_live_under_codex_accounts`

说明:

- 这会让后台服务日志跟账号注册表、自动切换日志同域管理。
- 已安装过旧 LaunchAgent 的机器,需要关闭再开启自动切换,让 plist 重新安装后才会使用新路径。

### 2. CSP 收紧

涉及文件:

- `src-tauri/tauri.conf.json`

改动:

- `script-src` 移除 `'unsafe-eval'`。
- 保持:
  - `object-src 'none'`
  - `base-uri 'self'`
  - `frame-ancestors 'none'`

验证:

- `pnpm build` 通过。
- `pnpm tauri build --bundles app --no-sign` 通过。
- 当前依赖不需要 `unsafe-eval` 才能完成构建和打包。

### 3. 门禁补强

涉及文件:

- `scripts/release_check.mjs`
- `scripts/closure_check.mjs`

改动:

- `release:check` 增加 CSP 断言:
  - 不允许 `script-src 'unsafe-eval'`
  - 必须包含 `object-src 'none'`
  - 必须包含 `frame-ancestors 'none'`
- `closure:check` 增加:
  - CSP 已阻止 `unsafe-eval` 的通过项。
  - 若本机已安装的 LaunchAgent plist 仍写 `/tmp/xiaoduo-cc-auto-switch*`,提示重新关闭/开启自动切换完成重装。

## 验证结果

已通过:

```bash
cargo fmt --manifest-path src-tauri/Cargo.toml
cargo check --manifest-path src-tauri/Cargo.toml --all-targets
cargo test --manifest-path src-tauri/Cargo.toml --lib
pnpm build
pnpm release:check
pnpm closure:check
pnpm tauri build --bundles app --no-sign
```

结果:

- Rust 单测: 35 passed。
- 前端构建通过。
- release check 通过。
- closure check 通过,并显示 `CSP blocks unsafe-eval`。
- 本地未签名 `.app` 已重新生成:
  - `src-tauri/target/release/bundle/macos/小哆CC.app`

## 未做/保留

- 没有加入后台系统通知。原因:LaunchAgent 在 GUI 不一定打开时运行,toast 对后台自动切换不可靠;系统通知还需要额外权限与用户预期管理。当前更稳的反馈路径是自动切换日志、设置页状态和后续真机验收。
- updater endpoint/pubkey、macOS 签名与公证仍是公开发布基建项。

## 后续建议

- 若本机曾安装过自动切换后台服务,在小哆CC里关闭再开启一次自动切换,让 LaunchAgent plist 切到新的日志路径。
- GUI 真机目测时重点检查英文模式总览页和 CSP 收紧后的页面功能是否都正常。
