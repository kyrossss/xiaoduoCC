# 小哆CC闭环完善记录：独立账号池页面

## 请求

用户要求继续检查并完善小哆CC，围绕旧界面对齐结果继续补齐功能、链接和细节，推进到本地可发布状态。

## 本轮改动

1. 新增独立“账号池”页面。
   - 侧边栏新增“账号池 / Accounts”入口。
   - 顶部快速操作自动包含该页面。
   - 总览页账号切换器“管理”入口改为跳转账号池页面。
   - 空态账号入口也跳转账号池页面。

2. 新增后端只读账号列表能力。
   - 新增 `AccountSummaryPayload` / `AccountListPayload`。
   - 新增 `Repository::list_accounts()`。
   - 新增 Tauri 命令 `list_accounts`。
   - 前端新增 `api.listAccounts()`。

3. 账号池页面功能闭环。
   - 展示账号总数、当前账号、备用账号数、最近扫描时间。
   - 展示每个账号的邮箱、展示名、计划、认证模式、active 标记、快照状态。
   - 展示 5 小时 / 每周额度缓存进度。
   - 展示本地关键文件路径：`auth.json`、`registry.json`、`quota_store.json`、账号目录。
   - 支持打开 Codex、同步当前登录、重建账号池、刷新当前额度、预览自动切换、打开账号目录、复制/打开快照路径。

4. 安全边界。
   - 页面没有加入强制切换账号动作。
   - “预览自动切换”仍走 `preview_auto_switch`，不会写入 `auth.json`，不会重启 Codex。
   - “刷新额度”只刷新当前账号额度缓存，不触发真实切换。

5. i18n 补齐。
   - 新增账号池页面所有中文与英文文案。
   - 侧边栏新增 `nav.accounts`。

6. 单测补充。
   - 新增 `list_accounts_returns_active_registry_summary`，覆盖账号列表返回 active、邮箱、快照路径和快照存在状态。

## 关键决策

- 先做独立账号池控制台，不做高风险的一键强制切号入口。
- 切号仍交给已带冷却和日志的自动切换执行层；页面只提供安全检查、同步、刷新、预览。
- 账号列表由后端提供 UI 专用摘要，前端不直接解析 registry 原始结构。

## 验证

- `pnpm build`：通过。
- `cargo check --manifest-path src-tauri/Cargo.toml --all-targets`：通过。
- `cargo test --manifest-path src-tauri/Cargo.toml --lib`：37 passed。
- `pnpm release:check`：通过；仅提示 updater endpoint/pubkey 未配置。
- `pnpm closure:check`：通过本地安全门禁；仍提示签名、公证、更新服务器和真机演练为人工门槛。
- `pnpm tauri build --bundles app --no-sign`：通过，已重新生成本地无签名 macOS App。
- 包内资源确认存在：
  - `src-tauri/target/release/bundle/macos/小哆CC.app/Contents/Resources/_up_/RELEASE.md`
  - `src-tauri/target/release/bundle/macos/小哆CC.app/Contents/Resources/_up_/docs/内部验收_真机闭环验证手册.md`

## 当前产物

- 本地 App：
  - `src-tauri/target/release/bundle/macos/小哆CC.app`

## 未解决风险 / 人工门槛

1. 公开发布仍需要签名、公证、updater endpoint 和 updater pubkey。
2. 双账号真实自动切换仍需要第二个真实账号或受控快照演练。
3. OAuth 真实过期后的静默刷新仍需真机过期场景复核。
4. 新账号池页面仍建议在本机 App 中做一次 GUI 目测，重点点按：同步当前登录、重建、刷新额度、预览自动切换、打开路径。

## 后续建议

1. 下一轮补“会话/线程管理页”，把总览里的近期会话扩展成可搜索、可打开目录、可查看文件路径的完整页面。
2. 然后再做公开发布基建：updater、签名、公证、严格发布门禁。
