# 2026-07-05 三轮自检自测闭环总结

## 本轮请求

- 对小哆CC继续做三轮自检、自测、闭环复核。
- 目标是找出发布前还值得优化的地方，能安全修复的直接修复，不能本地完成的真实门槛单独列出。

## 三轮自检过程

### 第一轮：静态风险与遗留项扫描

检查范围：

- `TODO` / `FIXME` / `todo!()` / `unimplemented!()`
- 旧依赖和旧类型残留：`recharts`、`QuotaHistoryPayload`
- 生产路径明显裸 `unwrap` / `panic`
- 按钮、路径打开、复制路径、文档打开、Codex 启动等用户操作闭环
- 查询失败态、加载态、toast 反馈

结论：

- 未发现 TODO、死依赖、旧额度历史类型残留。
- Rust 里的 `unwrap`/`expect` 基本在测试代码或 Tauri builder 初始化路径，不属于日常业务热路径。
- 发现若干“打开路径 / 复制路径 / 打开 Codex”失败时可能静默的问题，已在本轮修复。

### 第二轮：构建、测试、发布门禁

执行并通过：

- `python3 -m json.tool src/locales/zh.json`
- `python3 -m json.tool src/locales/en.json`
- `pnpm build`
- `cargo test --manifest-path src-tauri/Cargo.toml -- --nocapture`
- `pnpm release:check`

结果：

- 前端构建通过，无大包 warning。
- Rust 51 个测试全部通过。
- 发布检查通过。
- 发布检查仍提示 updater endpoint/pubkey 为空，这是公开自动更新的基础设施门槛，不影响本地使用。

### 第三轮：用户操作闭环复核

重点检查：

- 顶部快速操作菜单。
- 账号页路径打开和路径复制。
- 总览页账号/会话路径复制。
- 会话页路径复制。
- Skills 页路径复制。
- MCP 页配置路径复制。
- 维护页打开本地路径。
- 自定义指令页打开全局文件。

修复内容：

- `src/components/site-header.tsx`
  - 顶部快速操作“打开 Codex 主目录 / 打开账号目录”失败时显示 toast。
  - 顶部帮助菜单“打开 Codex”失败时显示 toast。
- `src/components/accounts/accounts-page.tsx`
  - 打开路径失败时显示错误 toast。
  - 复制路径失败时显示错误 toast。
- `src/components/overview/overview-page.tsx`
  - 复制路径失败时显示错误 toast。
- `src/components/sessions/sessions-page.tsx`
  - 复制会话路径失败时显示错误 toast。
- `src/components/skills/skills-page.tsx`
  - 复制 Skills 路径失败时显示错误 toast。
- `src/components/mcp/mcp-page.tsx`
  - 复制 MCP 配置路径失败时显示错误 toast。
- `src/components/custom-instructions/custom-instructions-page.tsx`
  - 打开全局 `~/.codex/AGENTS.md` 失败时显示错误 toast。
- `src/components/maintenance/maintenance-page.tsx`
  - 打开本地路径失败时写入动作结果，不再静默失败。
- `src/locales/zh.json`、`src/locales/en.json`
  - 补齐上述错误反馈文案。
  - 补齐 `analytics.tabSessions` / `analytics.todayActive`，避免热力图依赖 defaultValue 兜底。

## 最终验证

已通过：

- `pnpm build`
- `pnpm release:check`
- `cargo test --manifest-path src-tauri/Cargo.toml -- --nocapture`
- `node scripts/closure_check.mjs`
- 中英文 JSON 校验
- i18n 静态缺失扫描：无真实缺失项
- 已知残留扫描：无 `TODO`、`FIXME`、`recharts`、`QuotaHistoryPayload`

`closure_check` 结果：

- Release binary 存在。
- macOS `.app` bundle 存在。
- CSP 已阻止 `unsafe-eval`。
- Codex `auth.json` 存在。
- `daemon-preview` 安全：不执行切换、不刷新额度。

## 当前剩余项

这些不是本地代码缺口，而是需要真机或外部基建：

- GUI 真机目测：`docs/内部验收_真机闭环验证手册.md`
- 真实过期令牌静默刷新演练。
- 双账号真实切换，或受控快照演练。
- 公开发布所需：
  - updater endpoint
  - updater pubkey
  - macOS 签名
  - macOS 公证

## 相关路径

- 顶部菜单：`src/components/site-header.tsx`
- 账号页：`src/components/accounts/accounts-page.tsx`
- 总览页：`src/components/overview/overview-page.tsx`
- 会话页：`src/components/sessions/sessions-page.tsx`
- Skills 页：`src/components/skills/skills-page.tsx`
- MCP 页：`src/components/mcp/mcp-page.tsx`
- 自定义指令页：`src/components/custom-instructions/custom-instructions-page.tsx`
- 维护页：`src/components/maintenance/maintenance-page.tsx`
- 文案：`src/locales/zh.json`、`src/locales/en.json`

## 后续建议命令

```bash
pnpm tauri dev
```

在真实窗口里逐页点一遍路径打开、复制、刷新、同步、预览等按钮。

```bash
node scripts/closure_check.mjs
```

做本地安全闭环检查。

```bash
pnpm release:mac:local
```

生成本地未签名 `.app` 包。

```bash
pnpm release:check:strict
```

公开发布前使用。当前会因为 updater/pubkey/签名未配置而失败，这是预期门禁。
