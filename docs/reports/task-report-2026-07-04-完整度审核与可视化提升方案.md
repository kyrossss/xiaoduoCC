# 小哆CC 完整度复审 + 数据可视化提升方案

日期：2026-07-04

---

## 一、代码完整度复审结论

**结论先行：应用已处于可正常运行、可个人使用的状态，此前计划中的 4 项 P0 后端/前端修复已全部落地，无遗留的硬阻塞项。**

### 1.1 P0 项复核（对照今日早些时候产出的《系统完善优化迭代计划》）

| 编号 | 问题 | 复核结果 |
|---|---|---|
| P0-1 | `Mutex<Repository>` 持锁跨阻塞 I/O（`system.rs` load_usage/run_daemon_once/preview_auto_switch） | **已修复** — 改为 `spawn_blocking` + 独立 `Repository::new()`，不再跨网络/进程调用持锁 |
| P0-2 | `auth.json` 非原子写入、失败无回滚 | **已修复** — `repository.rs:1123-1130` 改为 `backup_current_auth` → `atomic_replace_file`（`auth.rs:139`、`quota_store.rs:92`），写失败时从备份 `fs::copy` 回滚 |
| P0-3 | 反序列化失败静默丢弃（`.ok()` 兜底默认值） | **已修复** — `load_registry_or_empty_with_recovery`、`quota_store::load_or_default_with_recovery` 会先把损坏文件改名为 `.corrupt-<timestamp>` 备份，再回落默认值，不再无声吞掉 |
| P0-4 | maintenance-page.tsx 多处 `String(err)` 绕过 `formatInvokeError` | **已修复** — 5 处 mutation（约 79-147 行）全部改为 `formatInvokeError(err, ...)` |
| P0-5 | 签名/更新通道 | **仍未处理**（预期内——需要人工决策：Apple 开发者账号、分发渠道，非代码问题） |

> 说明：上一份计划文档写完后到本次复核之间，代码已经被继续迭代过，之前"尚未修复"的判断需要更正为"已修复"，这里如实同步。

### 1.2 命令/接口完整性

- `src-tauri/src/commands/` 下共 **49 个** `#[tauri::command]`，`lib.rs` 的 `generate_handler!` 中 **49 个全部注册**，无孤儿命令、无遗漏注册。
- 全仓库（`src/` + `src-tauri/src/`）搜索 `TODO`/`FIXME`/`todo!()`/`unimplemented!()`：**零命中**。
- Rust 侧无法在当前沙箱里跑 `cargo check`（工具链缺失），编译正确性仍需你本机确认；但源码走查未发现结构性阻塞。

### 1.3 本次新发现的"数据完整但未被使用"问题

这是本次审核里最值得关注的一点，直接关联到下面的可视化方案：

- `platform/paths.rs` 中声明了 `quota_history_path`（`quota-history.jsonl`），但**全仓库只有声明这两行，从未被写入或读取** —— 这是一个"设计了但没接上"的死字段，不是 bug，但说明历史趋势数据目前完全不存在。
- 实际在用的是 `quota_store.json`（`core/quota_store.rs`），它是**最新快照**（`upsert_item` 直接覆盖），不是时间序列。前端目前只在 `accounts-page.tsx:259` 里把它的文件路径当纯文本展示，从未解析内容渲染。
- `recharts`（`package.json:54`）是已安装依赖，全仓库仅 `ui/chart.tsx`（shadcn 壳组件）引用了它，**业务页面零使用** —— 属于死依赖。
- 已经写好但**闲置未用**的图表组件：`src/components/ui/svg-charts.tsx` 里的 `BarChart`、`LineChart`、`ComboChart`、`DonutChart`、`StackedBarChart`、`RankingChart`，以及 `src/components/ui/heatmap.tsx` 的 `Heatmap`/`HeatmapLegend` —— 这些组件在 Overview 页面完全没有被 import，Overview 页面自己另外写了一套局部的 `RadialGauge`/`WeeklyBar`/`AccountChip` 进度条，功能有重叠但没有复用现成组件库。
- `StatusDot`（`overview-page.tsx`）和 `AlignmentDot`（`maintenance-page.tsx`）是两份几乎一样的状态点组件，各自独立实现，没有抽成公共组件。

---

## 二、数据可视化提升方案

目标：把现在分散在各页面的"纯文字/纯数字/纯列表"信息，改造成一眼能看懂状态的图形化呈现，同时把已经写好但闲置的图表组件用起来，把已经采集但没用上的数据接上。

### 方案总览（按性价比排序）

| # | 位置 | 现状 | 提升方案 | 复用组件 |
|---|---|---|---|---|
| 1 | Overview 账号额度 | `RadialGauge`（5h 窗口）+ `WeeklyBar`（周用量）两个局部组件，只展示"当前值" | 加一条**趋势迷你图**：把 `quota_history.jsonl` 真正接上（每次 `load_usage`/心跳时追加一条 `{ts, used_percent}` 记录），Overview 卡片下方加一条 7 天 sparkline，一眼看出"是在涨还是在降，还要多久打满" | `LineChart`（svg-charts.tsx 已有，未用） |
| 2 | Overview 账号池 | `AccountChip` 每个账号一条进度条，账号多了要滚动看 | 顶部加一个**账号池总览 DonutChart**：正常/临近限额/已限额/异常 四态分色占比，配色沿用现有 `StatusDot` 的语义色 | `DonutChart`（已有，未用） |
| 3 | Maintenance 功能对齐面板 | `FeatureAlignmentPanel` 8 项状态用点+文字纯列表堆叠（356-423 行） | 改成 8 宫格 **迷你状态卡**（图标+色块+一行结论），或退一步至少把"成功/尝试比例"（375-380 行现在是纯文字）换成一个短横向 `BarChart` | `BarChart` / 或轻量 CSS 宫格，不强依赖新组件 |
| 4 | Maintenance 自动切换日志 | 目前应为按时间倒序的纯文字列表 | 顶部加一条**近 30 次切换结果条带**（成功/失败方块序列，类似 GitHub commit 状态条），一眼看出最近是否频繁失败 | `Heatmap`（已有，未用，字段结构本就匹配"按天/次记录状态"） |
| 5 | Settings 阈值与服务状态 | 阈值是文字 Badge（403-410 行），服务状态是文字 Badge（412-423 行） | 保持轻量，不用大改；可选：把两个百分比阈值输入框旁加一个**迷你双色进度条**预览，输入时实时看到阈值在整条量表里的位置 | 沿用 `RadialGauge` 的简化条形版 |
| 6 | MCP / Skills 列表页 | 纯列表，无汇总视图（`mcp-page.tsx` 已有 3 个数字卡片，但都是纯数字无图形） | 数字卡片旁加一个极小的 `DonutChart`（enabled/disabled 占比），成本很低、视觉提升明显 | `DonutChart`（已有，未用） |
| 7 | 全局 | `StatusDot`（overview-page.tsx）与 `AlignmentDot`（maintenance-page.tsx）重复实现 | 抽成 `src/components/ui/status-dot.tsx` 统一组件，两处替换引用；顺带可以做一个**系统健康总览条**（放在侧边栏底部或顶部 Header），把"账号池状态/MCP 服务状态/自动切换状态"三个点位汇总成一条常驻状态带，不用跳页面就能看到"整体是否正常" | 新增一个公共组件，工作量小 |

### 建议的落地顺序

1. **先做数据链路**：把 `quota-history.jsonl` 真正接上写入（这是后续所有趋势图的前提，不做这一步，图表都是无源之水）。
2. **再做 Overview 趋势图**（方案 1、2）——用户最常看的页面，收益最大。
3. **顺手清理重复组件**（方案 7 的 StatusDot 合并），为后续统一视觉打基础。
4. **再补 Maintenance/MCP 的轻量图表**（方案 3、4、6）——存量数据已经有，只是展示形式的调整，改动小、见效快。
5. Settings 的迷你进度条（方案 5）优先级最低，锦上添花项。

### 关于 `recharts`

建议**移除**，理由：现有 `svg-charts.tsx` 已经覆盖了柱状/折线/组合/环形/堆叠/排行六种图表类型，且这套是项目自己的轻量 SVG 实现（无额外运行时体积），recharts 装了一年多没被业务代码用过，属于纯粹的死依赖，删掉能减小构建体积，也避免以后有人误以为项目在用 recharts 而产生认知混乱。

---

## 三、结论

- **完整度**：应用可正常运行，此前发现的 4 项代码可修复的 P0 问题均已修复，无 `todo!()`/孤儿命令等硬伤，仅剩签名/更新通道这一项需要你本人决策，不影响个人使用。
- **可视化**：核心问题不是"缺少图表能力"，而是**已经写好的图表组件（svg-charts.tsx 全套 + heatmap.tsx）完全没有被业务页面使用**，同时**历史数据采集链路（quota-history.jsonl）从未被接通**。所以真正需要做的不是重新造轮子，而是"接数据 + 用现成组件"，性价比很高。建议按上面的落地顺序推进。
