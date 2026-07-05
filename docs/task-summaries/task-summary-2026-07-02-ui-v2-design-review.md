# 小哆CC UI v2 设计评审落地总结

## 请求

用户对上一版原型做了严格设计评审，指出“高级/清爽”目标还差在：仪表盘味过重、虚荣数字卡稀释签名、趋势图抢注意力、栅格不平衡、问候文案模板化，以及交互语义和焦点状态需要兜底。要求出一版 v2，优先一次性改掉删虚荣卡、静音趋势图、平衡栅格、换功能性文案这 4 项。

## 本轮变更

- 更新 `src/components/overview/overview-page.tsx`：
  - 删除大数字统计卡，不再展示“管理账号/会话增长”这类模板化指标。
  - 首屏标题从时间问候改为功能状态摘要，例如“等待接入本机 Codex 账号”。
  - 顶部栅格改为“当前账号 · 限流窗口”主卡 + “运行状态”右侧卡，桌面等高排列。
  - 新增功能性信息卡：账号健康、扩展状态、智能路由。
  - 趋势图改为细线图，移除渐变面积填充和发光感，让限流仪表成为唯一视觉主角。
  - 卡片内 action 按钮补上 `focus-visible` 焦点环，保留语义化 `<button>`。

## 关键决定

- 保留限流仪表作为签名元素，其他图表和数据只做辅助信息，不再抢视觉注意力。
- 账号数、MCP 数、Skills 数改为行级状态和详情，不再以大号数字炫耀。
- Overview 继续只展示本地可审计状态和自动切换阈值，不编造真实额度数据。
- 本轮没有扩大到全局 `heatmap` 里的既有 `color-mix()` fallback；Overview 自身没有 `color-mix()`。

## 验证

已执行：

```bash
pnpm build
```

结果：通过。仍有 Vite 关于 `@tauri-apps/api/core.js` 静态/动态导入的既有 chunk 提示，不影响构建。

视觉 QA：

- 使用本机 Chrome + Playwright 渲染 `http://127.0.0.1:3123/`。
- 检查 1440x960 浅色、1440x960 深色、390x844 移动宽度。
- 结果：无 console error，无可见文本溢出。
- 桌面首行两张主卡高度均为 340px。
- 截图路径：
  - `/tmp/xiaoduo-v2-final-light-desktop.png`
  - `/tmp/xiaoduo-v2-final-dark-desktop.png`
  - `/tmp/xiaoduo-v2-final-mobile.png`

残留扫描：

```bash
rg -n "MetricCard|greeting|晚上好|近期会话|今日会话|fill=\"url\\(#overview|会话 \\+|虚荣" src/components/overview/overview-page.tsx
```

结果：无输出。

```bash
rg -n "AiMaMi|aimami|CodexMate|codexmate|iiiiitoken|gpt-image-2-x|niu-image-gen" . --glob '!node_modules/**' --glob '!dist/**' --glob '!.tooling/**' --glob '!src-tauri/target/**' --glob '!task-summary-*.md'
```

结果：无输出。

## 未解决风险

- 尚未做完整 Tauri 桌面窗口启动/打包验证，本轮验证覆盖 React/Vite 构建和浏览器渲染。
- 若要兼容更老 macOS WebKit，后续仍建议给全局其他组件中的 `color-mix()` 使用点加 fallback。
- 真实 quota 数据源尚未接入，趋势图仍是结构占位，不代表真实历史额度。

## 有用路径

- v2 主改动：`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/overview/overview-page.tsx`
- 工作副本：`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc`
- 构建检查：`pnpm build`
- 本地预览：`pnpm dev --host 127.0.0.1`
