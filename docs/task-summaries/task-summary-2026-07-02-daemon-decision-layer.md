# 小哆CC · 自动切换 Daemon 决策层开发汇总

日期: 2026-07-02 19:20 CST
类型: 深度开发 / 自动切换决策层

## 请求

用户连续要求继续开发。本轮沿着上一轮 quota store 持久化继续推进,目标是让 daemon run-once 不再只是返回服务状态,而是读取本地额度缓存并产出可测试的自动切换决策。

## 本次改动

- 修改 `src-tauri/src/core/models.rs`:
  - 扩展 `DaemonRunPayload`,新增 `decision` 字段。
  - 新增 `DaemonDecisionPayload`。
  - 新增 `DaemonAccountUsagePayload`。
- 修改 `src-tauri/src/core/repository.rs`:
  - `build_daemon_payload()` 现在会调用 `build_auto_switch_decision()`。
  - 新增自动切换决策逻辑:
    - auto-switch 关闭: `disabled`。
    - 无 active account: `no_active_account`。
    - active account 无额度缓存: `active_usage_missing` / `refresh`。
    - active account 额度窗口为空: `active_usage_empty` / `refresh`。
    - active account 高于阈值: `active_healthy`。
    - active account 低于阈值且存在健康候选账号: `candidate_ready` / `switch_candidate`。
    - active account 低于阈值但无健康候选: `no_healthy_candidate`。
  - 候选账号需要有 quota window,且 5h / weekly 剩余额度均高于配置阈值。
  - 候选账号按可用额度 score 和 `captured_at` 选择更健康、更近的数据。
- 修改 `src/types/index.ts`:
  - 同步新增 daemon decision 相关 TypeScript 接口。
- 新增仓储层单测:
  - `daemon_decision_selects_candidate_when_active_crosses_threshold`
  - `daemon_decision_keeps_healthy_active_account`

## 关键决策

- 本轮只实现“决策层”,仍不改写 `auth.json`,不执行真实账号切换。
- `action` 使用字符串表达,便于 UI 和后续日志快速消费。
- 对候选账号保持保守: 没有额度窗口、token 状态非 `ok`、或任一窗口低于阈值,都不会被选为候选。
- daemon CLI 保持只读本地状态,用于验证 payload 结构和后续 LaunchAgent 调试。

## 验证

通过:

```bash
cd "/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc"
. "$HOME/.cargo/env"
cargo test --manifest-path src-tauri/Cargo.toml --lib core::repository::tests::daemon_decision
cargo check --manifest-path src-tauri/Cargo.toml --all-targets
pnpm exec tsc --noEmit
cargo test --manifest-path src-tauri/Cargo.toml --lib
pnpm build
cargo run --manifest-path src-tauri/Cargo.toml -- daemon-run-once
```

结果:

- daemon 决策定向测试: 2 passed。
- 后端 lib 单测: 13 passed。
- 后端 all-targets 检查: 通过。
- 前端类型检查: 通过。
- 前端生产构建: 通过。
- daemon CLI 可正常输出包含 `decision` 的 JSON payload。

## 未解决风险

- 仍未实现真正账号切换;`switch_candidate` 目前只是建议动作。
- 真实运行态下候选账号额度需要先通过 `load_active_usage()` 或未来的后台刷新写入 quota store。
- 当前候选选择只基于本地缓存,尚未加入缓存过期窗口判断。
- 全仓 `cargo fmt --check` 仍会受历史 Rust 格式差异影响;本轮未做全仓格式化。

## 后续建议

下一步可继续:

- 增加 quota cache 过期判断,避免 daemon 基于太旧的额度做决策。
- 增加 daemon decision 日志,写入 `~/.codex/accounts/auto-switch.log`。
- 在安全边界确认后,实现 `switch_candidate` 对 `auth.json` 的备份与替换。

