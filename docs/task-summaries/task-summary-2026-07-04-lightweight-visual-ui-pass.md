# 小哆 CC 开发总结：轻量化与图像化 UI 第一轮

日期：2026-07-04

## 本轮请求

用户反馈当前软件界面过于复杂、数据太密，希望：

1. 整个软件更简单、轻便；
2. 保留应该有的功能和重点功能；
3. 每个界面看起来更图像化，减少“全是数据”的疲劳感。

## 本轮完成内容

### 1. 新增统一视觉页面头部

新增组件：

- `src/components/ui/visual-page-header.tsx`

作用：

- 每个页面顶部先展示一个图像化入口；
- 使用大图标、状态色、轻量统计和主操作按钮；
- 减少纯文字说明和密集数据卡片带来的压力；
- 保持现有功能不丢失。

### 2. 已接入主要页面

已接入：

- 账号池；
- 会话；
- MCP 管理；
- Skills 管理；
- 自定义指令；
- 维护工具；
- 系统设置。

这些页面现在顶部都有更明显的图像化任务区，而不是一进入页面就看到列表、路径和统计数据。

### 3. 总览页减负

从总览页移除了“演示空态”按钮。

原因：

- 这个按钮更像开发/验收工具；
- 对普通使用者来说会增加困惑；
- 主页面应该保留真实主动作：刷新额度、添加账号、账号管理、线程管理、中转注入。

### 4. 删除重复统计卡

为了减少“全是数据”的疲劳感，删除了账号页和会话页顶部重复统计卡。

保留方式：

- 核心数量放进新的视觉头部；
- 详细数据仍在列表和路径区域可见；
- 功能不丢，只是第一眼更轻。

### 5. 维护页文案补齐

新增文案：

- 中文：`可用工具`
- 英文：`Tools`

用于维护页视觉头部的轻量统计。

## 涉及文件

- `src/components/ui/visual-page-header.tsx`
- `src/components/overview/overview-page.tsx`
- `src/components/accounts/accounts-page.tsx`
- `src/components/sessions/sessions-page.tsx`
- `src/components/mcp/mcp-page.tsx`
- `src/components/skills/skills-page.tsx`
- `src/components/custom-instructions/custom-instructions-page.tsx`
- `src/components/maintenance/maintenance-page.tsx`
- `src/components/settings/settings-page.tsx`
- `src/locales/zh.json`
- `src/locales/en.json`

## 验证结果

已通过：

- `pnpm build`
- `pnpm release:check`
- Rust 检查
- Rust 单元测试：39 passed
- `pnpm closure:check`
- `pnpm tauri build --bundles app --no-sign`

最新本地 app 已重新生成并重新打开：

- `src-tauri/target/release/bundle/macos/小哆CC.app`

## 视觉验证说明

尝试截图时得到黑图。继续排查后确认：

- macOS 系统报告主显示器处于 `Display Asleep: Yes`；
- 截图黑图来自显示器睡眠状态，不是前端构建失败；
- 构建产物和发布检查均已通过。

因此本轮未能完成有效人工截图验收，仍建议用户唤醒显示器后打开最新 app 做一次目测。

## 当前设计取向

本轮没有删除功能，只做“第一眼减负”：

- 重点功能仍在；
- 复杂数据仍能查到；
- 页面入口更图像化；
- 重复统计减少；
- 主页面去掉调试感按钮。

## 后续建议

下一轮如果继续优化，可以做更深的“轻量模式”：

1. 总览页只保留 3 个核心模块：额度、账号、线程；
2. MCP / Skills / 设置页默认折叠高级路径信息；
3. 给账号、线程、MCP、Skills 增加更明显的空态插图；
4. 增加“简洁模式 / 专业模式”切换，让高级数据按需展开。

