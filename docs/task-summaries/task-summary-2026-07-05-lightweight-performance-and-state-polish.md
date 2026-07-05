# 2026-07-05 轻量化性能与页面状态打磨总结

## 本轮请求

- 在上一轮额度历史与可视化闭环之后，继续完善小哆CC。
- 优先做不依赖外部账号、不改变高风险后端逻辑、但能提升日常使用体感和发布质量的优化。

## 已完成改动

### 1. 总览页懒加载，降低首包压力

- 更新 `src/main-app.tsx`：
  - 将 `OverviewPage` 从静态 import 改为 `React.lazy()`。
  - 预热逻辑中加入总览页，首屏稳定后仍会自动预加载，避免后续切换卡顿。

### 2. Vite 发布分包优化

- 更新 `vite.config.ts`：
  - 添加 `manualChunks` 策略。
  - 将 React、Radix、Tauri、lucide 图标、TanStack Query、i18n 拆成独立稳定分片。
  - 去掉兜底 vendor 分片，避免 Rollup 循环分片提示。

实际构建结果：

- 主入口 JS 从上一轮约 `508 kB` 降到约 `153 kB`。
- `overview-page` 独立为约 `46 kB` 分片。
- 构建不再出现 Vite 大包 warning。

### 3. 账号页错误/加载态补齐

- 更新 `src/components/accounts/accounts-page.tsx`：
  - 账号列表读取失败时显示 `PageErrorBanner` 和重试按钮。
  - 加载中改为统一的 `PageListSkeleton`。
  - 查询失败时不再误显示为空账号状态，避免用户误判。
- 更新 `src/locales/zh.json`、`src/locales/en.json`：
  - 增加 `accounts.loadFailed` 文案。

### 4. 自定义指令页错误/加载态补齐

- 更新 `src/components/custom-instructions/custom-instructions-page.tsx`：
  - 加载中显示统一骨架。
  - 查询失败时显示错误横幅、空态说明和重试按钮。
  - 避免读取失败时继续显示空编辑器，降低误操作风险。

## 关键决策

- 本轮不碰账号切换、OAuth、额度抓取等核心后端路径，只做前端性能和状态反馈打磨。
- 分包只拆稳定第三方依赖，不做复杂业务层拆分，减少发布风险。
- 页面失败态沿用已有 `PageErrorBanner` / `PageListSkeleton` / `SettingsSkeleton`，不新增视觉体系。

## 已验证

- `python3 -m json.tool src/locales/zh.json`
- `python3 -m json.tool src/locales/en.json`
- `pnpm build`：通过，无大包 warning。
- `cargo test --manifest-path src-tauri/Cargo.toml -- --nocapture`：51 个测试全部通过。
- `pnpm release:check`：通过。

发布检查仍提示：

- Updater endpoints 为空。
- Updater pubkey 为空。

这是公开自动更新所需基础设施项，本地使用和本地未签名打包不受影响。

## 残留风险

- 分包会增加若干小 JS 请求，但 Tauri 本地加载场景下影响很低；收益是主入口明显变轻。
- 错误态和骨架已通过构建验证，但还未在真实 Tauri 窗口中逐页目测。
- 公开分发仍需 updater endpoint/pubkey、macOS 签名与公证。

## 相关路径

- 主应用路由：`src/main-app.tsx`
- 构建分包：`vite.config.ts`
- 账号页：`src/components/accounts/accounts-page.tsx`
- 自定义指令页：`src/components/custom-instructions/custom-instructions-page.tsx`
- 页面状态组件：`src/components/ui/page-state.tsx`
- 文案：`src/locales/zh.json`、`src/locales/en.json`

## 后续建议命令

```bash
pnpm tauri dev
```

真实窗口目测总览页首次加载、账号页加载/失败态、自定义指令页加载/失败态。

```bash
pnpm release:mac:local
```

生成本地未签名 `.app` 包。
