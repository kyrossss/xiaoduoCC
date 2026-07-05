# P0 加固执行总结

## 请求

基于 `task-plan-2026-07-04-系统完善优化迭代计划.md` 中的 P0 项，继续把小哆 CC 往可发布状态推进，优先处理会影响稳定性、数据安全、发布门禁和用户错误提示的问题。

## 本轮改动

### 1. 避免全局 Repository 锁阻塞界面

- `src-tauri/src/commands/system.rs`
  - `run_daemon_once`、`preview_auto_switch`、`load_usage` 改为后台阻塞任务执行，并在任务内新建 `Repository`。
  - `restart_codex`、`launch_codex` 也改为后台阻塞任务执行，避免重启/启动 Codex 时卡住 Tauri 主命令通道。

### 2. auth.json 写入安全化

- `src-tauri/src/core/auth.rs`
  - 新增原子替换写入工具：先写临时文件、刷盘、再 rename 替换。
  - OAuth 静默刷新写回失败时，会尝试从刷新前备份恢复。
- `src-tauri/src/core/repository.rs`
  - 自动切换激活账号时写入 `auth.json` 改为原子替换。
  - 如果写入失败，会尝试恢复刚创建的凭证备份，并返回明确错误。

### 3. registry / quota-store 损坏保护

- `src-tauri/src/core/quota_store.rs`
  - quota-store 读取失败或 schema 不支持时，不再静默丢弃数据。
  - 原文件会备份为 `*.corrupt-<timestamp>`，再回退到默认空状态。
  - 保存改为原子替换写入。
- `src-tauri/src/core/repository.rs`
  - registry 读取失败时同样保留损坏文件备份。
  - 增加最小 schema 迁移框架，兼容旧版本并拒绝未知未来版本。
  - 本地状态读取时会通过 warning 告知前端发生过恢复。

### 4. 发布门禁收紧

- `package.json`
  - `release:mac` 改为先跑严格发布检查，再构建已签名 app。
  - 新增 `release:mac:local`，用于本机未签名调试构建。
- `src-tauri/Entitlements.plist`
  - 增加 Apple Events 权限声明，匹配应用重启 Codex 的真实行为。

### 5. 错误提示可读化

- `src/components/maintenance/maintenance-page.tsx`
  - 维护页相关失败提示统一走 `formatInvokeError`，避免用户看到 `[object Object]`。
- `src/components/custom-instructions/custom-instructions-page.tsx`
  - 自定义指令页预览、应用、清空、回滚的失败提示统一格式化。
- `src/components/runtime/api-proxy-dialog.tsx`
  - 中转配置弹窗保存/测试失败也统一格式化，补掉同类遗漏。

## 关键决策

- 对会访问网络、读写文件、重启进程的 Tauri 命令，优先放到后台任务中执行，减少 GUI 卡顿风险。
- 对用户凭证和本地状态文件，宁可保留损坏备份并提示，也不静默覆盖或丢弃。
- 公开发布和本地自用构建拆开：公开发布走严格门禁，本地调试保留未签名构建入口。
- 错误提示统一收敛到现有 `formatInvokeError`，避免每个页面各自处理导致体验不一致。

## 验证

- `pnpm build`：通过。
- `cargo test --manifest-path src-tauri/Cargo.toml -- --nocapture`：通过，46 个 Rust 测试全部通过。
- `pnpm release:check`：通过。
  - 前端构建通过。
  - Rust check 通过。
  - Rust 单测通过，46 passed。
- `plutil -lint src-tauri/Entitlements.plist`：通过。
- 搜索页面层错误提示写法：页面里已无直接 `String(err)` / `[object Object]` / `error instanceof Error ? error.message` 的同类遗漏，剩余命中只在统一格式化工具自身注释和保护逻辑中。

## 未解决风险

- 自动更新仍未配置 endpoint 和 pubkey；`release:check` 会提示 warning，严格发布检查会阻止公开发布。
- macOS 公开分发仍需要 Apple Developer ID 签名和公证，这部分依赖外部账号与证书。
- Vite 仍提示主 chunk 超过 500KB，这是体积优化项，不影响当前构建和功能。
- 双账号真实自动切换、真实过期令牌静默刷新仍建议在你的 Mac 真实环境继续跑一次闭环验证。

## 后续命令

```bash
pnpm release:check
pnpm release:mac:local
pnpm release:mac
```

## 相关路径

- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src-tauri/src/commands/system.rs`
- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src-tauri/src/core/auth.rs`
- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src-tauri/src/core/repository.rs`
- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src-tauri/src/core/quota_store.rs`
- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/maintenance/maintenance-page.tsx`
- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/custom-instructions/custom-instructions-page.tsx`
- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/runtime/api-proxy-dialog.tsx`
- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/package.json`
- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src-tauri/Entitlements.plist`
