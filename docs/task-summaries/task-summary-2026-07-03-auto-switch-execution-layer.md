# 小哆CC · 自动切换执行层开发汇总

日期: 2026-07-03 00:06 CST
类型: 深度开发 / 自动切换执行层

## 请求

用户基于整体审计结论要求继续开发,并建议直接推进里程碑 A:实现 `activate_account()` 并把它接到自动切换决策之后。

## 本次改动

- 修改 `src-tauri/src/core/models.rs`:
  - `DaemonRunPayload` 新增 `execution` 字段。
  - 新增 `DaemonExecutionPayload`,记录是否尝试执行、是否已切换、结果码、错误、旧账号、新账号和 auth 备份路径。
- 修改 `src-tauri/src/core/repository.rs`:
  - 新增 `run_daemon_once(auto_switch_enabled)` 执行入口。
  - 保留内部 dry-run 构建路径,用于单测只验证决策而不触发切换。
  - 新增 `execute_auto_switch_decision()`:
    - 只有当 decision action 为 `switch_candidate` 时才尝试切换。
    - 缺候选账号会返回 `candidate_missing`。
    - 切换前错误返回 `activation_failed`。
  - 新增 `activate_account()` / `activate_account_inner()`:
    - 校验候选账号存在于 registry。
    - 读取并解析候选 snapshot。
    - 校验 snapshot account key 与目标 account key 一致。
    - 备份当前 `auth.json` 到 `accounts/backups/auth-before-switch-...json`。
    - 将候选 snapshot 写回当前 `auth.json`。
    - 更新 `registry.active_account_key` 和候选账号 `last_used_at`。
    - 持久化 registry。
    - 重启 Codex。
  - 重启失败不再伪装成“没切换”;如果 auth/registry 已切换但 Codex 重启失败,返回 `activated_restart_failed`,并保留 `switched: true`。
  - 新增 `backup_current_auth()` 和安全文件名 helper。
- 修改 `src-tauri/src/lib.rs`:
  - `daemon-run-once` CLI 现在调用执行入口 `run_daemon_once()`。
- 修改 `src-tauri/src/commands/system.rs`:
  - Tauri 命令 `run_daemon_once` 现在调用执行入口。
- 修改 `src/types/index.ts`:
  - 同步新增 `DaemonExecutionPayload` TypeScript 类型。
- 新增单测:
  - `activate_account_writes_auth_backup_and_registry_state`

## 关键决策

- 执行层只在决策明确为 `switch_candidate` 且候选存在时触发。
- 写回前必须解析候选 snapshot 并校验 account key,避免 registry 指向错误文件时覆盖当前 auth。
- 当前 auth 会先备份再写入候选快照。
- `daemon-run-once` 现在是有副作用的真实执行命令,因此本轮没有在真实用户 Codex 状态上直接运行它。
- 单测使用 `activate_account_inner(..., false)` 跳过重启,只验证文件写入、备份和 registry 更新。

## 验证

通过:

```bash
cd "/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc"
. "$HOME/.cargo/env"
cargo test --manifest-path src-tauri/Cargo.toml --lib core::repository::tests::activate_account_writes_auth_backup_and_registry_state
cargo test --manifest-path src-tauri/Cargo.toml --lib
cargo check --manifest-path src-tauri/Cargo.toml --all-targets
pnpm exec tsc --noEmit
pnpm build
```

结果:

- 新增执行层单测: 通过。
- 后端 lib 单测: 14 passed。
- 后端 all-targets 检查: 通过,无 warning。
- 前端类型检查: 通过。
- 前端生产构建: 通过。

## 未解决风险

- 未在真实账号状态下运行 `daemon-run-once`,因为现在它会真的切换账号并重启 Codex。
- `restart_codex_app()` 真实效果仍需在 Tauri/Codex 运行态验证。
- 切换策略仍基于本地 quota store 缓存,尚未加入缓存过期判断。
- 自动切换日志尚未写入 `auto-switch.log`;目前执行结果只在 daemon JSON payload 中体现。
- 全仓 `cargo fmt --check` 仍受历史格式差异影响;本轮未做全仓格式化。

## 后续建议

下一步建议做里程碑 C 的真机联调:

```bash
cd "/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc"
. "$HOME/.cargo/env"
pnpm tauri dev
```

真机验证重点:

- 准备至少两个账号 snapshot。
- 让 active account quota 低于阈值,候选账号高于阈值。
- 触发 `run_daemon_once` 或等待 LaunchAgent。
- 检查:
  - `~/.codex/auth.json` 是否切到候选账号。
  - `~/.codex/accounts/backups/` 是否生成切换前备份。
  - `~/.codex/accounts/registry.json` 的 `activeAccountKey` 是否更新。
  - Codex 是否完成重启。

