# 小哆CC UI v2 清理与状态补齐总结

## 请求

用户提供 `xiaoduo-cc-ui-prototype-v2.html` 和 v2 结构校验结果，并继续挑出剩余问题：趋势图仍像补白、第二行卡片内容高度不齐、非主角颜色抢眼、默认窗口高度压力、缺少空/错/载入态、macOS overlay 标题栏左侧需要给红绿灯让位。

## 本轮变更

- 更新 `src/components/overview/overview-page.tsx`：
  - 删除底部“额度轨迹/趋势图”卡，让限流仪表继续作为唯一视觉主角。
  - 新增真实载入骨架 `OverviewSkeleton`。
  - 新增 API/本地读取错误横幅 `StatusBanner`，支持重试或跳转代理配置。
  - 新增无账号空状态 `EmptyAccountState`，未发现 `auth.json` 时不再展示伪额度仪表。
  - 保留 7+5 和 4+4+4 的真实 app 栅格结构，默认 1440x800 可见两行核心内容。
  - 提升 11px 状态药丸的浅色主题对比度。
- 更新 `src/components/site-header.tsx`：
  - macOS 窄宽/无侧栏场景下，顶栏左侧预留约 88px，避免 overlay 标题栏红绿灯压住面包屑。

## 关键决定

- 对“趋势图还是凑数”的判断采取直接删除，而不是补更多图表内容。
- 无账号时优先展示诚实空状态，不用阈值仪表冒充真实额度数据。
- 当前真实 app 没有原型里的 `Team-Shared 96%` 红色账号行，因此无需压红色；相关残留扫描为空。
- Overview 本身不使用 `color-mix()`，老 WebKit 兼容风险暂不来自本页。

## 验证

已执行：

```bash
pnpm build
```

结果：通过。仍有 Vite 关于 `@tauri-apps/api/core.js` 静态/动态导入的既有 chunk 提示，不影响构建。

视觉 QA：

- 使用本机 Chrome + Playwright 渲染 `http://127.0.0.1:3123/`。
- 检查 1440x800 浅色、1440x800 深色、390x844 移动宽度。
- 结果：无 console error，无可见文本溢出。
- 390 宽度下 header 第一个按钮 x=84，已给 macOS 窗口控制区让位。
- 截图路径：
  - `/tmp/xiaoduo-v2-clean-light-desktop.png`
  - `/tmp/xiaoduo-v2-clean-dark-desktop.png`
  - `/tmp/xiaoduo-v2-clean-mobile.png`

残留扫描：

```bash
rg -n "QuotaSparkline|额度轨迹|后台采样|fill=\"url\\(#overview|color-mix|Team-Shared|96%|近期会话|总览 <span|概览 · Overview|MetricCard|greeting|晚上好" src/components/overview src/components/site-header.tsx
```

结果：无输出。

```bash
rg -n "AiMaMi|aimami|CodexMate|codexmate|iiiiitoken|gpt-image-2-x|niu-image-gen" . --glob '!node_modules/**' --glob '!dist/**' --glob '!.tooling/**' --glob '!src-tauri/target/**' --glob '!task-summary-*.md'
```

结果：无输出。

## 未解决风险

- 尚未做完整 Tauri 桌面窗口启动/打包验证；本轮验证仍是 Vite 构建与浏览器渲染。
- 全局其他组件里仍可能存在与老 WebKit 兼容相关的 CSS 风险，例如非 Overview 的 `color-mix()` 使用点。
- 真机 overlay 标题栏让位需要在实际 Tauri macOS 窗口中复核。

## 有用路径

- v2 原型：`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc-ui-prototype-v2.html`
- 主改动：`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/overview/overview-page.tsx`
- 顶栏让位：`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/site-header.tsx`
- 工作副本：`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc`
- 构建检查：`pnpm build`
- 本地预览：`pnpm dev --host 127.0.0.1`
