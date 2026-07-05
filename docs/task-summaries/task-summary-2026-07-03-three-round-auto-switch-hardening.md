# 小哆CC · 自动切换三轮开发汇总

日期: 2026-07-03 01:26 CST
类型: 三轮连续开发 / 自动切换闭环强化

## 请求

用户要求“继续开发三轮”。本次围绕自动切换执行层继续补齐后台刷新、日志读取和安全预览能力。

## 第一轮: Daemon 主动刷新 active 额度

改动:

- `DaemonRunPayload` 新增 `usageRefresh`。
- 新增 `DaemonUsageRefreshPayload`。
- `run_daemon_once()` 在真实执行模式下会先调用 `load_active_usage()` 刷新当前 active 账号额度。
- dry-run / preview 不触发网络刷新。
- 刷新结果记录:
  - 是否尝试
  - source
  - reachable
  - fetchedAt
  - error
  - 结果码: `ok` / `refresh_failed` / `no_usage_windows` / `empty_usage`

价值:

- LaunchAgent 后台定时运行时,不再完全依赖 UI 打开后写入 quota store。
- 后台每轮可以先刷新 active quota,再决策是否切换。

## 第二轮: 自动切换日志读取接口

改动:

- 新增 `AutoSwitchLogPayload`。
- 新增 Repository 方法 `load_auto_switch_log(limit)`。
- 新增 Tauri 命令 `load_auto_switch_log`。
- 前端 API 新增 `api.loadAutoSwitchLog(limit)`。
- 读取 `~/.codex/accounts/auto-switch.log` 的 JSONL,按最近优先返回。
- 新增测试 `load_auto_switch_log_returns_recent_entries`。

价值:

- 后续 UI 或真机调试可以安全查看最近后台自动切换判断与执行结果。
- 不需要直接运行有副作用的 `daemon-run-once` 也能做可观测性检查。

## 第三轮: 安全预览入口

改动:

- 新增 Repository 方法 `preview_daemon_once()`。
- 新增 CLI 参数:

```bash
cargo run --manifest-path src-tauri/Cargo.toml -- daemon-preview
```

- 新增 Tauri 命令 `preview_auto_switch`。
- 前端 API 新增 `api.previewAutoSwitch()`。
- preview 只做本地决策:
  - 不刷新网络
  - 不写 `auth.json`
  - 不重启 Codex
  - 不写 auto-switch log
- 新增测试 `preview_daemon_once_has_no_side_effects`。

价值:

- 真机联调前可以先安全查看“如果现在执行,系统会怎么判断”。
- 降低误触发真实账号切换的风险。

## 关键决策

- `daemon-run-once` 继续作为真实执行入口,有副作用。
- `daemon-preview` / `preview_auto_switch` 是安全只读入口,用于调试和 UI 预览。
- 日志读取只解析合法 JSON 行,保持对历史/损坏日志的容错。
- 未在真实账号状态上运行 `daemon-run-once`,避免误切账号和重启 Codex。

## 验证

通过:

```bash
cd "/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc"
. "$HOME/.cargo/env"
cargo test --manifest-path src-tauri/Cargo.toml --lib core::repository::tests
cargo check --manifest-path src-tauri/Cargo.toml --all-targets
pnpm exec tsc --noEmit
cargo run --manifest-path src-tauri/Cargo.toml -- daemon-preview
cargo test --manifest-path src-tauri/Cargo.toml --lib
pnpm build
```

结果:

- repository 测试: 10 passed。
- 后端 lib 单测: 18 passed。
- 后端 all-targets 检查: 通过。
- 前端类型检查: 通过。
- 前端生产构建: 通过。
- `daemon-preview` 可输出无副作用 JSON payload。

## 未解决风险

- `daemon-run-once` 未在真实账号环境执行;仍需人工确认真实切换 + Codex 重启。
- 后台只能刷新当前 active 账号额度;候选账号仍依赖此前缓存过的 quota store。
- 自动切换日志读取接口已完成,但还未做 UI 展示面板。
- 全仓 `cargo fmt --check` 仍受历史 Rust 格式差异影响;本轮未做全仓格式化。

## 后续建议

真机安全预览:

```bash
cd "/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc"
. "$HOME/.cargo/env"
cargo run --manifest-path src-tauri/Cargo.toml -- daemon-preview
```

真机真实执行前先确认:

- `~/.codex/xiaoduo-cc/quota-store.json` 中 active 与候选账号 quota 足够新。
- `daemon-preview` 返回 `switch_candidate` 且候选账号正确。
- 确认已接受 `daemon-run-once` 会写 `auth.json` 并重启 Codex。

