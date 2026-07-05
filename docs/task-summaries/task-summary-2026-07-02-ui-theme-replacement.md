# 小哆CC UI 主题替换总结

## 请求

用户提供 `xiaoduo-cc-ui-prototype.html`，要求替换 AiMaMi 现有主题，让真实小哆CC app 变成该原型的样子。

## 本轮变更

- 新增真实 Overview 页面：`src/components/overview/overview-page.tsx`
  - 复刻原型的仪表盘结构：页面问候、限流阈值仪表、近期状态、账号/MCP/Skills/API 指标卡、智能路由、本地健康、7 日趋势图。
  - 在 Tauri 环境中读取本地快照、诊断、MCP 和 Skills 数据；浏览器预览时使用安全占位状态。
- 替换全局主题 token：`src/index.css`
  - 更新深浅主题背景、卡片、边框、muted、primary、sidebar、tooltip、heatmap 和卡片阴影变量。
  - 加入原型字体栈变量：display/ui/mono。
  - 改为细滚动条，不再全局隐藏滚动条。
- 调整主壳布局：
  - `src/main-app.tsx` 接入 Overview 页面，并把侧栏默认状态改为展开。
  - `src/components/layout/sidebar.tsx` 改为 232px 桌面侧栏、方形“哆”品牌 mark、分组导航、紫色 active 状态和底部用户块。
  - `src/components/site-header.tsx` 改为原型式 52px 顶栏，包含面包屑、搜索胶囊、通知按钮和明暗主题切换。
  - `src/components/layout/page-stage.tsx` 调整页面内边距，贴近原型滚动区域。
- 调整共享 UI：
  - `src/components/ui/card.tsx`、`src/components/ui/bento-card.tsx` 改为 14px 圆角和新卡片阴影。
  - `src/components/ui/button.tsx` 改为 10px 圆角、紫色主按钮阴影、安静的 outline hover。
  - `src/components/ui/page-header.tsx` 使用 display 字体与原型标题尺度。
  - `tailwind.config.ts` 接入 `font-display`、`font-sans`、`font-mono` 变量。
  - `src/hooks/use-accent-color.ts` 将默认 lavender 主色调为原型紫 `#8B7BF0`。
  - `index.html` 更新启动背景色并补充 favicon。

## 关键决定

- 没有把静态 HTML 原型直接嵌入 app，而是翻译成 React/Tailwind 组件和设计 token，保证现有 MCP、Skills、维护、设置等真实页面能共享同一主题。
- Overview 的限流条展示的是当前自动切换阈值，而不是伪造真实用量；缺失远端额度数据时不编造账号额度。
- 保留现有 Tauri 数据桥和业务逻辑，只改视觉外壳、页面结构和可视化展示层。

## 验证

已执行：

```bash
pnpm build
```

结果：通过。仍有 Vite 关于 `@tauri-apps/api/core.js` 同时静态/动态导入的 chunk 提示，这是既有构建提示，不是失败。

浏览器视觉 QA：

- 使用本机 Chrome + Playwright 渲染 `http://127.0.0.1:3123/`。
- 检查 1440x960 浅色桌面、1440x960 深色桌面、390x844 移动宽度。
- 结果：无 console error，无可见文本溢出；桌面默认展开侧栏，移动宽度无明显重叠。
- 截图路径：
  - `/tmp/xiaoduo-final-light-desktop.png`
  - `/tmp/xiaoduo-final-dark-desktop.png`
  - `/tmp/xiaoduo-final-mobile.png`

额外扫描：

```bash
rg -n "AiMaMi|aimami|CodexMate|codexmate|iiiiitoken|gpt-image-2-x|niu-image-gen" . --glob '!node_modules/**' --glob '!dist/**' --glob '!.tooling/**' --glob '!src-tauri/target/**' --glob '!task-summary-*.md'
```

结果：无输出，未重新引入旧品牌名或旧第三方图片端点。

## 未解决风险

- 尚未运行完整 Tauri 桌面窗口启动/打包验证；本轮验证覆盖了 React/Vite 构建与浏览器渲染。
- Overview 目前没有真实远端额度用量数据源，只展示自动切换阈值和本地状态。后续若补齐可审计的 quota API，可把趋势图和窗口仪表接入真实数据。
- 原型字体使用 Space Grotesk/Inter/JetBrains Mono；当前实现使用同名字体栈，但未额外打包字体文件，系统没有这些字体时会回退到系统字体。

## 有用命令和路径

- 工作副本：`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc`
- 原型文件：`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc-ui-prototype.html`
- 新 Overview：`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/overview/overview-page.tsx`
- 全局主题：`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/index.css`
- 侧栏：`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/layout/sidebar.tsx`
- 顶栏：`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/site-header.tsx`
- 本地预览：`pnpm dev --host 127.0.0.1`
- 构建检查：`pnpm build`
