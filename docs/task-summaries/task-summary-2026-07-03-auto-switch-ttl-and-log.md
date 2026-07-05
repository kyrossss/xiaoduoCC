# 小哆CC · 自动切换缓存过期与日志开发汇总

日期: 2026-07-03 01:05 CST
类型: 深度开发 / 自动切换安全护栏

## 请求

用户要求继续。在上一轮自动切换执行层已落地后,本轮继续补齐执行前的安全护栏和可观测性。

## 本次改动

- 修改 `src-tauri/src/core/repository.rs`。
- 新增 quota cache TTL:
  - 最小有效期为 15 分钟。
  - 同时按 `usage_refresh_interval * 3` 放大,取两者较大值。
- `build_auto_switch_decision()` 新增缓存过期保护:
  - active account quota 过期时返回 `action: refresh`, `code: active_usage_stale`。
  - 过期候选账号不会参与 `switch_candidate` 选择。
- `run_daemon_once()` 执行模式现在会追加 JSONL 日志到:
  - `~/.codex/accounts/auto-switch.log`
- 日志写入失败不会阻断切换,而是通过 envelope warning 暴露 `AUTO_SWITCH_LOG_WRITE_FAILED`。
- 新增测试:
  - `daemon_decision_refreshes_when_active_quota_is_stale`
  - `daemon_run_once_appends_auto_switch_log`

## 关键决策

- 不允许 daemon 基于陈旧 quota cache 切换账号;过期时只要求刷新。
- TTL 采用 15 分钟最小窗口,避免 LaunchAgent 5 分钟周期下过于频繁地把缓存判 stale。
- 日志使用 JSONL,便于人工查看和后续脚本解析。
- 未在真实账号环境运行 `daemon-run-once`,因为它现在会真实切换账号并重启 Codex。

## 验证

通过:

```bash
cd "/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc"
. "$HOME/.cargo/env"
cargo test --manifest-path src-tauri/Cargo.toml --lib core::repository::tests
cargo test --manifest-path src-tauri/Cargo.toml --lib
cargo check --manifest-path src-tauri/Cargo.toml --all-targets
pnpm exec tsc --noEmit
pnpm build
```

结果:

- repository 测试: 8 passed。
- 后端 lib 单测: 16 passed。
- 后端 all-targets 检查: 通过。
- 前端类型检查: 通过。
- 前端生产构建: 通过。

## 未解决风险

- 真实 `auto-switch.log` 仍需在 Tauri/Codex 运行态验证。
- daemon 仍不会主动刷新非 active 候选账号的 quota;候选账号需要先有新鲜 quota cache。
- 全仓 `cargo fmt --check` 仍受历史 Rust 格式差异影响;本轮未做全仓格式化。

## 后续建议

下一步适合做真机闭环验证:

```bash
cd "/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc"
. "$HOME/.cargo/env"
pnpm tauri dev
```

重点检查:

- `~/.codex/xiaoduo-cc/quota-store.json`
- `~/.codex/accounts/auto-switch.log`
- `~/.codex/accounts/backups/`
- `~/.codex/accounts/registry.json`

