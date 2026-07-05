# 任务汇总：总览页 UI 重构落地（v10 设计方向 → 真实代码）

日期：2026-07-04

## 背景

用户在审阅前几轮 UI 迭代后明确反馈：「整个 UI 设计太像了，几乎一模一样」，要求跳出 AiMaMi 的结构惯性（12 列 bento 网格、圆点+标签+尾随箭头卡片头、圆角徽章）做一版更高级、更好用、更好看、配色更有辨识度的方案。

经过 6 轮原型迭代（v5 命令中心式 → v6-v10 驾驶舱式），最终确定方向：

- **结构**：以径向仪表盘（radial gauge）作为主视觉，取代纯线性进度条；账号切换区改为横向卡片带；路由/自动切换用真实交互开关和左侧色条，替代圆点徽章语言。
- **配色**：源自用户提供的本地项目「玄妙UI」的纸墨美学，提炼出 **翡翠(jade)/湛蓝(cyan)/赤金(gold)/朱砂(cinnabar)** 四色语义系统（健康/进行中/需关注/风险四态），取代单一紫色强调色。背景按用户最终指示改为**冷蓝黑**（`#0A0C10`），明确避开偏黄/偏棕的暖色调。

用户最终批准："OK 安排优化" —— 本次任务即把 v10 原型方向真正落到 `xiaoduo-cc` 的 React/Tailwind/shadcn 代码库中。

## 本次改动范围与决策

考虑到本次改动已涉及**全局设计令牌**（影响所有页面），但侧边栏移除 / 顶部胶囊导航这类**导航架构级改动**尚未与用户核实是否要全局生效、且改动面会波及所有已完工页面的布局假设，本次判断：

1. ✅ **全局设计令牌**（`src/index.css`、`tailwind.config.ts`）——按 v10 配色整体替换，影响全部页面。
2. ✅ **总览页结构重写**（`overview-page.tsx`）——这是用户吐槽最集中的页面，按 v10 结构语言完整重做。
3. ✅ **用户可选强调色预设**（`use-accent-color.ts`）——新增 Jade 预设并设为默认，避免设置页里"默认值仍是旧紫色"的回退问题。
4. ⏸️ **侧边栏/导航方式**（v10 中的顶部胶囊导航替代侧边栏）——未改动，保留现有侧边栏，仅让其颜色令牌自动跟随新配色。这是全应用级的信息架构变更，建议作为独立任务与用户确认范围后再做（详见"后续建议"）。
5. ⏸️ **三字体排版**（Noto Serif SC 衬线标题）——v10 原型使用的衬线字体在本环境中无法下载真实字体文件写入 `src/assets/fonts/`（当前无可用的 shell/网络下载到目标机器文件系统的能力），因此本次未替换字体，仍沿用 Space Grotesk/Inter/JetBrains Mono 三件套。这是明确的技术限制，非设计决策。

## 具体改动

### 1. `src/index.css` — 设计令牌替换

- 深色模式背景由暖灰紫（`240 11% 5%`）改为**冷蓝黑**（`220 23% 5%`），配套卡片层级（`--card`/`--secondary`/`--border`）全部转为同一冷色相（H≈216-220°），避免"背景冷、边框暖"的割裂感。
- 浅色模式背景同步改为冷灰（`210 22% 96%`）而非旧的暖白，保持明暗两套主题色相一致。
- 新增四个语义令牌：`--jade` `--cyan` `--gold` `--cinnabar`，深浅两套数值分别按 v10 原型的十六进制换算为 HSL 三元组（保留原型标注的色相间隔：167°/198°/39°/11°，避免多状态同屏时混淆）。
- `--primary`/`--destructive`/`--ring`/`--sidebar-*` 全部重新锚定到 jade/cinnabar，而不是原来的紫色系。
- `--heatmap-color` 默认值同步换成 jade 十六进制。

### 2. `tailwind.config.ts`

- 新增 `jade` `cyan` `gold` `cinnabar` 四个顶层颜色工具类（映射到上面的 CSS 变量），供组件直接用 `text-jade`/`bg-cyan/10`/`border-gold/35` 等 class 引用。

### 3. `src/components/overview/overview-page.tsx` — 结构重写

- **MetricTone 语义化**：`ok`→jade、`accent`→cyan（进行中/信息）、`warn`→gold、新增 `danger`→cinnabar、`muted`→灰。所有状态色统一走 `toneText`/`toneBg`/`toneBorder` 三张映射表，不再有分散的十六进制硬编码。
- **新增 `RadialGauge` 组件**：SVG 环形进度弧，替代原来"当前账号限额"卡片里两条并排线性进度条中的主窗口那一条,作为整卡的视觉焦点（128px，中心显示百分比+标签）。
- **新增 `WeeklyBar`**：保留周窗口的线性进度条（放在账号信息旁，作为次要指标），去掉了原来"switch 阈值刻度线"的视觉噪音，改为纯色条+右上角百分比。
- **`AccountSwitcherPreview` → `AccountStrip` + `AccountChip`**：账号切换预览从"2 列网格圆点徽章"改为**横向可滚动卡片带**（`overflow-x-auto`），每张卡片左侧带 2px 语义色条，替代原来右上角的圆点+文字徽章组合。
- **`RouteRow`**：从"方形图标(Wifi/WifiOff) + 药丸状态文字"改为**真实的 iOS 风格开关组件**（`Switch`，只读展示当前启用状态）+ 纯文字状态，去掉图标方块。
- **`StatusDot`/`StatusPill`/`RailRow`/`KvRow`**：圆点统一改为 2px 圆角方块（`rounded-[2px]`），并在 `RailRow`/`KvRow` 上加左侧色条（`border-l-2`），弱化"一圈全是圆点"的 AiMaMi 既视感。
- **会话列表条目**：去掉每行前的圆点符号，改为 hover 时左侧浮现翡翠色细线（`border-l-2 border-transparent hover:border-jade/60`）。
- `StatusBanner` 的警告/错误配色从硬编码十六进制（`#B9781A`/`destructive`）改为 `gold`/`cinnabar` 语义色。

### 4. `src/hooks/use-accent-color.ts`

- 新增 `jade` 强调色预设（`#1DBE94`，深浅模式兼容的中间值），并将默认强调色从 `lavender`（旧紫色 `#8B7BF0`）改为 `jade`，避免用户首次打开设置页时看到的"用户可选强调色"仍然默认指向旧品牌色。
- 默认热力图配色从 `violet` 改为 `emerald`，与新品牌色系呼应。
- 保留 `lavender` 作为可选项，不影响已经手动选择该配色的老用户（仅改变"未设置时"的默认值）。

## 验证

- `npx tsc --noEmit`：✅ 通过，无类型错误。
- `npx vite build`：在本次沙箱环境中因 `esbuild` 平台不匹配（沙箱是 Linux arm64，`node_modules` 里锁定的是 darwin-arm64 二进制）无法执行，**这是环境限制，非代码问题**——建议在你的 Mac 本机跑一次 `pnpm build` 或 `pnpm tauri dev` 做最终视觉验收。
- 未启动真实 GUI 走查（无 GUI 环境）；建议本机验收时重点看：深色模式背景是否确实是冷色而非泛黑发蓝过重、四色语义在同屏多状态下是否清晰可辨、横向账号卡片带在窄窗口下的滚动手感。

## 后续建议（未决事项，需要你确认范围）

1. **侧边栏 → 顶部胶囊导航**：v10 原型里砍掉了侧边栏。这是否要全应用推广？如果要，会牵动 `main-app.tsx`、`sidebar.tsx` 以及所有页面的内容区宽度假设，建议单独立项。
2. **`badge.tsx` / 其他页面（MCP/Skills/维护/设置/自定义指令）** 目前仍沿用旧的圆点+徽章视觉语言，尚未跟随总览页做结构级调整。颜色令牌已经全局生效（这些页面的强调色会自动变成 jade），但组件"形状语言"（圆点/药丸）本身没变。是否需要把这套四色+方块色条的语言推广到其余页面，也建议单独排期。
3. **Noto Serif SC 衬线标题字体**：需要你在本机把字体文件（woff2，拉丁+中文子集）放进 `src/assets/fonts/` 并补一条 `@font-face`，我这边没有下载/写入真实字体二进制文件到你机器的能力。
4. 之前 `task-summary-2026-07-04-code-enhancement-review.md` 中标记的自动切换冷却机制、`sessions.rs` 单测缺口，仍然待办，本轮未涉及。

## 改动文件清单

- `src/index.css`
- `tailwind.config.ts`
- `src/components/overview/overview-page.tsx`
- `src/hooks/use-accent-color.ts`
- `src/components/settings/settings-page.tsx`（审核后追加，见下）

## 审核结论（独立子代理复查，2026-07-04）

对以上改动做了一轮独立、怀疑式代码审核（HSL 数值正确性、明暗模式对比度、全仓库残留旧色排查、`overview-page.tsx` 逐项检查、Tailwind 配置形状、`tsc --noEmit` 复跑）。结果：

- **正确性 bug：0 个。**
- **可访问性/对比度问题：0 个。** 深色模式前景/背景明度差约 89、浅色模式约 87，均远超可读阈值；四色强调色在明暗两套卡片背景上明度差均 >25。
- **不一致问题：1 个，已修复。** `settings-page.tsx:354` 的自动切换服务状态徽章仍在用改版前的硬编码警示色 `#9A6412`/`#E0A54A`（与总览页 `gold` 语义色描述的是同一个状态：`autoSwitch` 服务 stopped），审核时发现后已改为 `border-gold/35 text-gold`；顺带把同一处 `running` 态从裸 `border-primary/30 text-primary` 改为更语义化的 `border-jade/30 text-jade`（`primary` 目前恰好等于 jade,但显式语义色不会因用户在设置页切换个人强调色预设而"服务健康状态"被误改成用户喜好色）。
- **cosmetic nit：2 个，未处理（不影响本次改动，且不属于同类缺陷）**：
  - `mcp-page.tsx`/`maintenance-page.tsx`/`glow-card.tsx` 里的 `violet-500`/`purple` 是无关的 Tailwind 库存色（用于区分传输类型等分类色），不是旧品牌紫 `#8B7BF0`，语义上也不属于四色系统，暂不处理。
  - 无法用 git diff 核实 `AccountStrip`/`AccountChip` 相较改版前的 `AccountSwitcherPreview`/`AccountOptionRow` 是否有信息量回退（仓库没有 git 历史）；经我本人对照本次改动过程回忆确认：改版前也只是"当前账号 + 备用账号池汇总"两行,并非逐个备用账号列表,因此**不构成回归**。
- **已知非本次引入的既有限制：1 个**：`use-accent-color.ts` 里用户可选的强调色预设是通过 JS 直接写 `--primary` 内联样式,明暗模式共用同一个 HSL 值（架构上早于本次改动就是如此）。本次新增的 `jade` 预设在 L=45% 下明暗两种卡片背景上都可读,不构成新问题,仅记录以便未来如果要做"预设按主题分别取值"时参考。
- `npx tsc --noEmit` 复跑：✅ 通过，0 错误。
