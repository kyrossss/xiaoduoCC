# 小哆CC三轮闭环检测与补漏记录

## 请求

用户要求进行三轮闭环检测，确认还有哪些遗漏需要补上，并直接完善可补项。

## 三轮检测结果

### 第一轮：机器门禁

已执行：

- `pnpm build`
- `cargo test --manifest-path src-tauri/Cargo.toml --lib`
- `pnpm closure:check`
- `pnpm release:check`

结果：

- 前端构建通过。
- Rust 单测通过，37 passed。
- 本地闭环检查通过。
- 普通发布检查通过。
- 仍有公开发布外部门槛：updater endpoint、updater pubkey、代码签名/公证。

### 第二轮：UI 入口与功能闭环

发现并修复：

- 总览页“近期会话”的“全部”和会话行点击原本跳到“维护工具”，语义不对。
- 已新增独立“会话 / Sessions”页面，并将相关入口改为跳转该页面。

本轮新增会话页能力：

- 侧边栏新增“会话”入口。
- 顶部快速操作自动包含会话页。
- 展示本地 Codex 会话总数、已加载数量、目录状态、最近扫描时间。
- 支持按标题或路径搜索。
- 支持打开会话目录。
- 支持复制会话文件路径。
- 支持打开会话文件。
- 总览页近期会话“全部”和单条点击均跳转会话页。

### 第三轮：安全与发布收紧

发现并修复：

- 前端没有使用 Tauri shell 插件，但依赖、插件初始化和 capability 中仍保留 `shell:allow-open`。
- 已移除：
  - `@tauri-apps/plugin-shell`
  - `tauri-plugin-shell`
  - `tauri_plugin_shell::init()`
  - `shell:allow-open`

确认：

- 残留扫描未再命中 shell 插件或 shell 权限。
- 未发现第三方遥测 SDK。
- 出站远端仍限于 OpenAI / ChatGPT / Auth OpenAI 相关官方域名，以及本地代理探测地址。
- CSP 仍阻止 `unsafe-eval`。

## 改动文件

- `src/types/navigation.ts`
- `src/components/layout/sidebar.tsx`
- `src/main-app.tsx`
- `src/components/overview/overview-page.tsx`
- `src/components/sessions/sessions-page.tsx`
- `src/locales/zh.json`
- `src/locales/en.json`
- `src-tauri/src/lib.rs`
- `src-tauri/Cargo.toml`
- `src-tauri/capabilities/default.json`
- `package.json`
- `pnpm-lock.yaml`

## 最终验证

- `pnpm build`：通过。
- `cargo check --manifest-path src-tauri/Cargo.toml --all-targets`：通过。
- `cargo test --manifest-path src-tauri/Cargo.toml --lib`：37 passed。
- `pnpm release:check`：通过。
- `pnpm release:check:strict`：按预期失败，仅因 updater endpoint、updater pubkey、代码签名缺失。
- `pnpm closure:check`：通过本地安全门禁。
- `pnpm tauri build --bundles app --no-sign`：通过，已重新生成本地无签名 macOS App。

包内资源确认存在：

- `src-tauri/target/release/bundle/macos/小哆CC.app/Contents/Resources/_up_/RELEASE.md`
- `src-tauri/target/release/bundle/macos/小哆CC.app/Contents/Resources/_up_/docs/内部验收_真机闭环验证手册.md`

## 当前产物

- 本地 App：
  - `src-tauri/target/release/bundle/macos/小哆CC.app`

## 仍需人工/外部条件

1. GUI 真机目测：重点检查新会话页、账号池页、顶部快速操作、帮助菜单、路径打开。
2. 双账号真实自动切换：需要第二个真实账号或受控快照演练。
3. OAuth 真实过期后的静默刷新：需要真实过期场景复核。
4. 公开发布：需要 updater endpoint、updater pubkey、Apple Developer 签名与公证。

## 结论

三轮检测后，能在本地代码中直接补的闭环遗漏已处理：会话页补齐、近期会话误跳修正、多余 shell 权限收紧。当前状态可作为本地自用发布包继续真机验收；公开分发仍卡在外部发布基建。
