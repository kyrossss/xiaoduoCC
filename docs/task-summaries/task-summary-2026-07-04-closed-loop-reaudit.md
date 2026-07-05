# 闭环重审报告 — 2026-07-04

## 触发原因

用户上传了此前的 `task-summary-2026-07-04-button-audit-and-account-flow-fix.md`，并提出：

> "重新审核一下吧，很多按键和功能都没有闭环"

背景：本人在同一天早些时候完成了 v10 视觉重构（冷蓝黑 + 玉/青/金/朱四色语义系统），对 `overview-page.tsx` 做了大量结构性改写。用户担心这次重构是否破坏了此前"添加账号"流程的修复成果，或者引入了新的"看起来能点、其实没用"的按钮。

时间线核对（按文件时间戳）：
1. `task-summary-2026-07-04-ui-v10-real-code-port.md`（06:14）— 本人的视觉重构
2. `task-summary-2026-07-04-ui-v10-verification-and-polish.md`（06:15）— 后续校验
3. `task-summary-2026-07-04-button-audit-and-account-flow-fix.md`（06:25）— 账号闭环修复

即账号闭环修复是在视觉重构**之后**完成并叠加到同一份文件上的，两次改动互不冲突。

## 本轮核查范围与方法

1. 完整重读当前版本 `overview-page.tsx`（1277 行），逐一追踪账号相关入口的 `onClick`：
   - 顶部"添加账号"按钮 → `setAccountDialogOpen(true)` ✅
   - 空态"添加账号" → `onAccounts` → `setAccountDialogOpen(true)` ✅
   - 空态"从 Codex 导入" → `importAccountMutation.mutate()` → `api.importCurrentAccount()` ✅
   - 账号条"管理" → `onManage` → `setAccountDialogOpen(true)` ✅
   - `AccountManagerDialog` 内三个动作："打开 Codex 登录"→`launchCodexMutation`→`api.launchCodex()`；"同步当前登录"→`importAccountMutation`→`api.importCurrentAccount()`；"打开账号目录"→`openAccountsFolder()`→`api.openPath()`；"重建账号池"→`rebuildAccountPoolMutation`→`api.rebuildRegistry()`
   - 全部有真实 mutation/toast 反馈，**结论：账号闭环功能完整保留，未被本人重构破坏**。
2. 交叉核对 `src/lib/api.ts`：`importCurrentAccount`、`launchCodex`、`rebuildRegistry`、`openPath` 均存在且对应真实 `invoke(...)` 调用。
3. 交叉核对 `src-tauri/src/lib.rs`：`commands::system::import_current_account`、`commands::system::launch_codex` 均已注册（第 158、171 行）。
4. 派发子代理对其余页面做同类"闭环"审计：`settings-page.tsx`、`maintenance-page.tsx`、`mcp-page.tsx`、`skills-page.tsx`、`custom-instructions-page.tsx` 及相关弹窗。
5. `tsc --noEmit` 全量类型检查，确认改动不引入编译错误。

## 发现的问题

### 问题 1（本人重构引入的真实回归，已修复）
**位置**：`overview-page.tsx` 的 `RouteRow` 组件（"智能路由"卡片：OpenAI 官方 / API 代理 / MCP & Skills 三行）。

**问题**：v10 重构中把状态展示改成了 `<Switch checked={enabled} disabled ... />`。`Switch` 组件在视觉上明确暗示"可拖动切换"，但它被永久 `disabled`，用户点击/尝试拖动没有任何反应——这正是用户所说"按键没有闭环"的典型样例，且是本人这次重构造成的新问题（此前用的是纯文字/圆点样式，不会引发误解）。

**修复**：改回不可交互的状态圆点指示器 `StatusDot`（与卡片里其它状态点用法一致），不再使用会暗示可交互的 `Switch` 外观。若未来要支持逐路由启停，需要额外的后端命令与 mutation 才能重新引入开关。

已验证：移除后 `Switch` import 不再被使用，一并清理；`tsc --noEmit` 通过。

### 问题 2（历史遗留，非本次重构引入，建议后续处理）
**位置**：`custom-instructions-page.tsx` 模板中心的"刷新"按钮。

**问题**：`templatesQuery.queryFn` 恒定返回 `mergeCustomInstructionTemplates([])`（空数组与内置模板合并），本地没有远程模板源，因此点击刷新时模板列表永远不会变化，但同一按钮也会触发 `stateQuery.refetch()`（会真实刷新历史记录/应用次数），所以并非完全空转，只是"模板"部分的刷新是伪操作。

**建议**（本轮未改动，留待下次迭代确认方案）：
- 若近期无计划做远程模板同步，可将按钮语义收敛为"刷新状态"而非"刷新模板"，避免误导；或
- 若确实计划支持模板热更新，需先补齐对应的加载/合并逻辑。

### 其余页面
子代理逐页核查 `settings-page.tsx`、`maintenance-page.tsx`、`mcp-page.tsx`、`skills-page.tsx` 及关联弹窗（API 代理弹窗、阈值弹窗、历史记录、预览弹窗、模板卡片），确认所有按钮均对应真实 `useMutation` + `api.ts` 中存在的真实 `invoke` 调用，未发现新的"假闭环"问题。`skills-page.tsx` 中的删除类按钮在请求 pending 期间未禁用（可能被连续点击触发重复请求），属于体验瑕疵而非假按钮，本轮未处理。

## 结论

- 用户此前"添加账号点了没反应"的核心投诉，其修复成果（`AccountManagerDialog` 全套动作）在本人的视觉重构之后依然完整、正确闭环，未发生回归。
- 本人在视觉重构中确实引入了一个新的"看起来能切换、实际点不动"的问题（智能路由行的禁用 Switch），已在本轮定位并修复。
- 额外发现一个非本人引入的历史遗留伪刷新问题（自定义指令模板中心），已记录，留待确认处理方案后再改。
- `tsc --noEmit` 通过；Rust 侧命令注册确认无误（本沙盒环境缺少 cargo 可执行文件，未能重跑 `cargo check`/`cargo test`，建议后续在有完整工具链的机器上补跑一次确认）。

## 待办
- [ ] 确认自定义指令"模板中心"刷新按钮的产品预期（伪刷新 vs. 需要真实远程同步），据此决定文案或功能改动。
- [ ] 在具备 Rust 工具链的环境下重跑 `cargo check --all-targets` / `cargo test --lib`，作为本轮无法验证部分的补充确认。
- [ ] `skills-page.tsx` 删除类按钮建议加上 pending 时禁用，防止重复点击（体验优化，非阻断项）。
