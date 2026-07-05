# 小哆CC · 真实额度持久化深度开发汇总

日期: 2026-07-02 13:00 CST
类型: 深度开发 / 后端状态链路

## 请求

用户要求继续深度开发。此前真实额度已经可以从 `wham/usage` 拉取并显示在总览页,但成功结果只返回给 UI,没有写入本地 quota store / registry 元信息。

## 本次改动

- 修改 `src-tauri/src/core/repository.rs`。
- `load_active_usage()` 成功获取 ChatGPT/OAuth 额度后,现在会把结果写入 canonical 的 `quota-store.json`:
  - `account_key`
  - `captured_at`
  - `usage_source: api`
  - `primary_window`
  - `secondary_window`
  - `token_status: ok`
- 同步更新 registry 中 active account 的 `last_usage_at`。
- 清理 registry 上旧的 `cached_primary_window` / `cached_secondary_window`,继续把 quota store 作为额度缓存主存储。
- 将账号同步拆成可选备份路径:
  - 普通本地同步仍保留 registry 备份。
  - 高频额度轮询使用无备份同步,避免每次刷新额度产生 registry backup 噪音。
- 新增仓储层单测:
  - `persist_active_usage_snapshot_updates_quota_store_and_registry`

## 关键决策

- 本轮只打通“真实额度 → 本地可复用状态”的持久化链路,不直接让 daemon 改写 `auth.json` 自动切换账号。
- 持久化失败不会让 UI 崩溃;`load_active_usage()` 仍返回真实用量,并通过 envelope warning 暴露 `USAGE_CACHE_WRITE_FAILED`。
- 使用 `persist_registry(..., false)` 处理额度轮询产生的 registry 元信息更新,避免 30s/60s 轮询造成备份目录膨胀。

## 验证

通过:

```bash
cd "/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc"
. "$HOME/.cargo/env"
cargo test --manifest-path src-tauri/Cargo.toml --lib core::repository::tests::persist_active_usage_snapshot_updates_quota_store_and_registry
cargo check --manifest-path src-tauri/Cargo.toml --all-targets
cargo test --manifest-path src-tauri/Cargo.toml --lib
pnpm exec tsc --noEmit
pnpm build
```

结果:

- 新增仓储层测试: 通过。
- 后端 lib 单测: 11 passed。
- 后端 all-targets 检查: 通过。
- 前端类型检查: 通过。
- 前端生产构建: 通过。

## 未解决风险

- 尚未在真实 Tauri 运行态验证 `wham/usage` 请求返回后写入 `~/.codex/xiaoduo-cc/quota-store.json`。
- 自动切换 daemon 目前仍只返回运行状态,尚未基于 quota store 执行账号选择和 `auth.json` 切换。
- 全仓 `cargo fmt --check` 仍会受历史 Rust 格式差异影响;本轮未做全仓格式化。

## 后续建议

下一步适合单独实现:

```bash
pnpm tauri dev
```

运行态验证路径:

- `~/.codex/xiaoduo-cc/quota-store.json`
- `~/.codex/accounts/registry.json`

后续开发重点:

- daemon run-once 读取 quota store 并产出明确 decision payload。
- 在安全边界确认后,实现阈值触发时的账号切换。
- 为过期 OAuth token 增加刷新或更明确的重登状态。

