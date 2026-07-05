# 小哆CC · 进度审核状态更新

日期: 2026-07-03 13:52 CST
类型: 进度复核 / 审计报告更新

## 请求

用户贴出 `task-summary-2026-07-02-progress-audit-and-closure-plan.md` 的整体结论,其中建议下一步做里程碑 A:实现 `activate_account()` 并接到自动切换决策后。

## 当前复核结论

这份报告中的最大缺口“自动切换只有决策没有执行”在当前代码里已经完成。里程碑 A 不再是待办,而是已落地并通过测试。

当前状态:

- 里程碑 A: 已完成。
- 里程碑 C: 待真机联调。
- 里程碑 B: 已部分完成,LaunchAgent 已可调用 `daemon-run-once`,且 run-once 已具备刷新 active quota、决策、执行、日志能力。
- 里程碑 D: 仍待处理,包括图标、updater endpoint、打包发布。

## 已核对的关键能力

- `activate_account()` / `activate_account_inner()` 已存在:
  - 校验候选 snapshot。
  - 备份当前 `auth.json`。
  - 写入候选账号 snapshot 到 `auth.json`。
  - 更新 `registry.active_account_key` 和 `last_used_at`。
  - 持久化 registry。
  - 尝试重启 Codex。
- `run_daemon_once()` 已接到执行入口。
- `daemon-run-once` CLI 已调用真实执行入口。
- Tauri 命令 `run_daemon_once` 已调用真实执行入口。
- `DaemonRunPayload` 已包含:
  - `usageRefresh`
  - `decision`
  - `execution`
- 已有安全 preview:
  - CLI: `daemon-preview`
  - Tauri: `preview_auto_switch`
  - 前端 API: `api.previewAutoSwitch()`
- 已有自动切换日志读取:
  - Tauri: `load_auto_switch_log`
  - 前端 API: `api.loadAutoSwitchLog()`
- 已有 quota TTL 保护:
  - active quota 过期返回 `active_usage_stale`。
  - 过期候选账号不会被选中。

## 本次验证

通过:

```bash
cd "/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc"
. "$HOME/.cargo/env"
cargo test --manifest-path src-tauri/Cargo.toml --lib
cargo check --manifest-path src-tauri/Cargo.toml --all-targets
pnpm exec tsc --noEmit
pnpm build
cargo run --manifest-path src-tauri/Cargo.toml -- daemon-preview
```

结果:

- 后端 lib 单测: 18 passed。
- 后端 all-targets 检查: 通过。
- 前端类型检查: 通过。
- 前端生产构建: 通过。
- `daemon-preview` 可安全输出当前本机决策 JSON。

当前本机 preview 输出显示:

- `decision.code`: `active_usage_missing`
- 含义: 当前 active account 还没有可用 quota cache,需要先刷新真实额度。
- `execution.code`: `decision_only`
- 含义: preview 没有执行切换,符合预期。

## 剩余真实缺口

- 需要进行里程碑 C 真机闭环验证:
  - 登录真实 ChatGPT/OAuth 账号。
  - 刷新 quota store。
  - 准备至少两个账号 snapshot。
  - 确认 preview 出现 `switch_candidate`。
  - 再运行真实 `daemon-run-once` 验证 auth 写回、备份、registry 更新和 Codex 重启。
- 发布项仍待处理:
  - App 图标替换。
  - updater endpoint 和签名配置。
  - 打包发布验证。
- 令牌过期自动刷新仍未实现。

## 建议下一步

报告中的 A 已完成,下一步应转向 C:

```bash
cd "/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc"
. "$HOME/.cargo/env"
pnpm tauri dev
```

真机联调前可先运行:

```bash
cargo run --manifest-path src-tauri/Cargo.toml -- daemon-preview
```

