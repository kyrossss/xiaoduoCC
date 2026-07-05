# 小哆 CC 开发总结：AiMaMi 对齐后的模板中心与英文体验收口

日期：2026-07-04

## 本轮请求

用户要求继续对齐 AiMaMi 原版并完成开发。输入参考文件为：

- `技术开发手册-AiMaMi功能对齐与镜像.md`

## 判断依据

手册结论显示：小哆 CC 当前功能面已经是 AiMaMi 公开仓库的超集，原版公开仓库自身存在空白总览页和缺失模块。继续“对齐原版”不应反向复制原版的空白、未激活语音痕迹或不安全端点，而应补齐手册里仍被点名的可执行瑕疵。

本轮选择处理的实际缺口：

1. 自定义指令“模板中心”的刷新按钮语义不够准确，容易让用户误以为会拉取远程模板。
2. 自定义指令页签存在硬编码中文，英文模式下体验不完整。
3. 内置模板标题、摘要、标签、正文都写死中文，英文用户点击应用时会把中文规则写入全局 `AGENTS.md`。
4. 侧栏底部“已连接 · 本地工作台”硬编码中文。

## 本轮改动

### 1. 模板中心按钮语义收口

将模板中心右上角按钮从“刷新状态 / Refresh status”调整为“同步状态 / Sync status”。

原因：当前模板是本地内置模板，并没有远程模板源。按钮实际刷新的是自定义指令状态和历史记录，不应暗示远程模板刷新。

### 2. 自定义指令页签接入 i18n

把硬编码的：

- `配置指令`
- `模板中心`

改为中英文词库驱动：

- 中文：配置指令 / 模板中心
- 英文：Configure / Templates

### 3. 内置模板完整本地化

为四个内置模板补齐中英文 i18n：

- 高密度中文工程助手 / Structured Engineering Assistant
- 严格代码审查 / Strict Code Review
- 安全修复优先 / Safety-first Fixes
- 前端体验优化 / Frontend Experience Polish

覆盖字段：

- 标题；
- 摘要；
- 标签；
- 实际写入 `AGENTS.md` 的正文。

现在用户切换到英文界面后，模板中心显示英文内容，应用模板时也会写入英文指令，不再把中文模板误写给英文用户。

### 4. 模板来源显式标注

模板卡片新增来源标记：

- 本地内置 / Local built-in
- 远程模板 / Remote template

当前实际显示为“本地内置”，避免用户误解这里存在未完成的远程同步。

### 5. 侧栏连接状态本地化

侧栏底部状态从硬编码中文改为 i18n：

- 中文：已连接 · 本地工作台
- 英文：Connected · Local workspace

## 涉及文件

- `src/components/custom-instructions/custom-instructions-page.tsx`
- `src/components/custom-instructions/template-card.tsx`
- `src/components/layout/sidebar.tsx`
- `src/locales/zh.json`
- `src/locales/en.json`

## 验证结果

已通过：

- 词库 JSON 解析检查；
- `pnpm build`；
- `pnpm release:check`；
- Rust 检查；
- Rust 单元测试：39 passed；
- `pnpm closure:check`；
- `pnpm tauri build --bundles app --no-sign`。

最新本地 app 已重新生成：

- `src-tauri/target/release/bundle/macos/小哆CC.app`

## 当前状态

AiMaMi 原版功能对齐层面没有发现新的可编码功能缺口。小哆 CC 继续保持原版超集状态，并且本轮补掉了自定义指令模板中心的“假刷新感”和英文模式断点。

## 仍需用户真机验证

以下仍是外部/人工门槛，不是本轮代码阻塞：

1. GUI 全流程目测，尤其是：
   - 自定义指令页中文/英文切换；
   - 模板载入、预览、应用；
   - 侧栏状态显示；
   - 账号页、会话页、总览页。
2. 双账号真实自动切换验证。
3. OAuth 真实过期后的静默刷新验证。
4. 公开发布所需：
   - updater endpoint；
   - updater pubkey；
   - Apple Developer 签名；
   - macOS 公证。

## 后续建议

继续开发应优先围绕“真机验收发现的问题”做修补。若没有新的真机问题，代码层面不建议再为了对齐 AiMaMi 原版而扩大改动范围，因为原版公开仓库本身不是一个完整可运行基线。

