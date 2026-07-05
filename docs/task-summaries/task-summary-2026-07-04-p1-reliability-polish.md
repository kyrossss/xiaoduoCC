# P1 可靠性深化总结

## 请求

继续基于 `task-plan-2026-07-04-系统完善优化迭代计划.md` 推进小哆 CC，从 P0 收口后继续处理 P1 中能独立完成、能提升长期稳定性和闭环体验的事项。

## 本轮改动

### 1. 三类备份自动轮转

- 新增 `src-tauri/src/core/backup_retention.rs`
  - 默认每类保留最近 20 份。
  - 支持文件类备份和目录类备份。
  - 按备份名中的时间戳判断新旧，超出上限自动删除最旧项。
  - 清理失败只写日志，不阻断用户当前操作。
- 接入账号备份：
  - `src-tauri/src/core/auth.rs`
  - `src-tauri/src/core/repository.rs`
  - 覆盖 OAuth 刷新备份与自动切换前的 `auth.json` 备份。
- 接入 registry 备份：
  - `src-tauri/src/core/repository.rs`
- 接入 Skill 备份：
  - `src-tauri/src/core/skills.rs`
  - 覆盖导入替换、删除、恢复前回滚备份等目录型备份。

### 2. 后端日志真正启用

- `src-tauri/src/lib.rs`
  - 启动时初始化 `env_logger`。
  - CLI 命令入口也会初始化日志。
  - 默认日志级别为 `warn`，可通过环境变量调整。
  - 启动阶段部分诊断输出改为 `log::info!` / `log::warn!`。
- 新增备份清理日志：
  - 清掉旧备份时输出 info。
  - 清理失败时输出 warn。

### 3. 自动切换重启失败后自动补救

- `src-tauri/src/core/repository.rs`
  - 自动切换账号写入成功后，如果 `restart_codex_app()` 失败，会等待 2 秒后再尝试 `launch_codex_app()`。
  - 补救成功时返回 `activated_restart_recovered`。
  - 补救失败时仍返回 `activated_restart_failed`，错误里包含首次重启失败和再次启动失败的信息。
  - 不重复写凭证、不重复改 registry，不影响已有 cooldown。

### 4. MCP / Skills 页面失败反馈补齐

- `src/components/mcp/mcp-page.tsx`
  - MCP 列表加载失败会提示 toast。
  - 启用/禁用、删除、保存服务器失败会提示真实错误。
- `src/components/skills/skills-page.tsx`
  - Skills 列表 / 备份列表加载失败会提示 toast。
  - 导入、删除、恢复备份、删除备份失败会提示真实错误。
  - 用户取消选择导入目录不会误报失败。

## 新增测试

- `core::backup_retention::tests::prunes_old_files_by_timestamp_in_name`
- `core::backup_retention::tests::prunes_old_directories_by_timestamp_in_name`
- `core::skills::tests::remove_skill_prunes_old_skill_backups`

Rust 单测总数从 46 增至 49。

## 验证

- `pnpm build`：通过。
- `cargo test --manifest-path src-tauri/Cargo.toml -- --nocapture`：通过，49 passed。
- `pnpm release:check`：通过。
  - 前端构建通过。
  - Rust check 通过。
  - Rust 单测通过。

## 仍未解决 / 后续建议

- 公开发布仍缺自动更新 endpoint/pubkey；当前 `release:check` 只警告，严格发布会拦截。
- 公开分发仍需要 Apple Developer ID 签名和公证。
- 设置页、维护页、自定义指令页、Sessions 页等仍可以继续补查询失败横幅和加载骨架。
- 前端仍没有自动化测试和 CI，这属于下一轮发布工程项。
- Vite 仍提示主 chunk 超过 500KB，属于体积优化，不影响当前功能。

## 后续可执行命令

```bash
pnpm release:check
pnpm release:mac:local
RUST_LOG=info pnpm tauri dev
```

## 相关路径

- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src-tauri/src/core/backup_retention.rs`
- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src-tauri/src/core/auth.rs`
- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src-tauri/src/core/repository.rs`
- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src-tauri/src/core/skills.rs`
- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src-tauri/src/lib.rs`
- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/mcp/mcp-page.tsx`
- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/skills/skills-page.tsx`
