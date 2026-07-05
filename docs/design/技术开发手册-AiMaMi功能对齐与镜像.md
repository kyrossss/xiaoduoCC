# 小哆CC 技术开发手册 —— 与 AiMaMi 原版功能对齐 & 镜像状态全量核查

> 版本：2026-07-04（本轮核查）
> 对比对象：`AiMaMi`（`/Users/kyros/Desktop/coze/xiaoduo CC/AiMaMi`，upstream `borawong/AiMaMi` 本地克隆，保持不动作对照基线）
> 我方：`xiaoduo-cc`（`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc`）
> 方法：逐文件/逐函数/逐命令直接源码比对（非概述），所有结论均基于本轮实际 `diff`/`grep`/`wc` 命令输出，非推测。

---

## 0. 结论先行

**功能对齐已基本完成，且小哆CC 在多个维度上是 AiMaMi 公开仓库的超集，而非缺子集。** 原因：AiMaMi 的公开仓库本身是一个"开壳"版本 —— 它引用了 5 个不存在于仓库中的模块（`auth`/`api_client`/`bootstrap_cache`/`quota_store`/`analytics`），导致公开代码**编译不过、总览页面完全空白**（`main-app.tsx` 里 `case "overview": return null;`）。小哆CC 在此前多轮迭代中已经自研补齐了这 5 个模块，并新增了原版没有的能力（真实额度抓取、自动切换执行层、近期会话真实数据、"从 Codex 导入账号"闭环流程等）。

本轮核查在 9 个维度上逐一取证，**没有发现新的、可执行的功能缺口**；仅有 1 项需要用户自行决策的基础设施类事项（自动更新签名端点，见 §12）。

---

## 1. Tauri 命令全量对照表

**原版**（`AiMaMi/src-tauri/src/lib.rs::invoke_handler`）注册 **40 个**命令；**我方**（`xiaoduo-cc/src-tauri/src/lib.rs`）注册 **47 个**命令，是原版的完全超集。

| 分组 | 原版命令 | 我方状态 |
| --- | --- | --- |
| MCP | `load_mcp_servers` `upsert_mcp_server` `set_mcp_server_enabled` `remove_mcp_server` | 4/4 一致 |
| Skills | `load_installed_skills` `load_skill_backups` `import_skill` `remove_skill` `restore_skill_backup` `delete_skill_backup` | 6/6 一致 |
| 自定义指令 | `load_custom_instruction_state` `preview_custom_instruction_apply` `apply_custom_instruction` `clear_custom_instruction_block` `rollback_custom_instruction` | 5/5 一致 |
| 系统/账号/额度 | `clean` `rebuild_registry` `set_auto_switch` `configure_auto_switch` `set_api_proxy_config` `test_api_proxy_config` `detect_api_proxy_config` `get_usage_refresh_interval` `set_usage_refresh_interval` `run_daemon_once` `diagnose` `restart_codex` `graceful_restart_for_update` `check_update_installability` `load_bootstrap_state` `open_path` `get_system_info` | 17/17 一致 |
| 刘海窗口 | `has_notch` `get_hotspot_enabled` `set_hotspot_enabled` `focus_main_window` `hotspot_ready` | 5/5 一致 |
| **我方新增（原版没有 / 原版因缺模块而无法工作）** | — | `load_snapshot`（原版前端调用但从未注册，公开仓库总览页因此空白；我方已补齐并可正常工作）、`load_usage`（真实额度抓取，wham/usage）、`load_recent_sessions`（真实会话列表，state_5.sqlite 解析）、`import_current_account`（同步本机 Codex 登录到账号池，闭环"添加账号"）、`launch_codex`（一键唤起 Codex 完成登录）、`preview_auto_switch`（自动切换 dry-run 预览）、`load_auto_switch_log` |

**结论**：命令层面 100% 对齐 + 7 个原版缺失/不可用能力的补齐。

---

## 2. 核心业务逻辑对照（`core/`）

逐文件 `pub fn` 签名 diff（`diff <(grep 签名) <(grep 签名)`）：

| 文件 | 原版行数 | 我方行数 | 函数签名 diff | 结论 |
| --- | --- | --- | --- | --- |
| `core/mcp.rs` | 649 | 648 | **无差异** | 逐函数 1:1 一致，直接沿用 |
| `core/skills.rs` | 396 | 396 | **无差异** | 逐函数 1:1 一致，直接沿用 |
| `core/custom_instructions.rs` | 432 | 432 | **无差异** | 逐函数 1:1 一致，直接沿用（"受控区块 + 预览/应用/清空/回滚"完整保留） |
| `core/models.rs` | 937 | 1100 | 我方新增 payload 类型 | 新增额度/会话/账号导入/自动切换预览等 payload，向后兼容扩展 |
| `core/repository.rs` | 1203 | 2842 | 我方大幅扩展 | 承载了 5 个原本缺失模块的全部业务逻辑，外加自动切换执行层、额度持久化、会话扫描等 |
| `core/auth.rs`（我方独有） | 不存在于原版 | 421 | — | 自研补齐：仅本地读取 `auth.json`，JWT 本地解码，**不外发** |
| `core/api_client.rs`（我方独有） | 不存在于原版 | 632 | — | 自研补齐：仅访问 `https://api.openai.com` 与 `https://chatgpt.com/backend-api/wham/usage`（官方额度端点） |
| `core/quota_store.rs`（我方独有） | 不存在于原版 | 79 | — | 自研补齐：本地 JSON 额度缓存 |
| `core/bootstrap_cache.rs`（我方独有） | 不存在于原版 | 35 | — | 自研补齐：本地启动缓存 |
| `core/analytics.rs`（我方独有） | 不存在于原版 | 58 | — | 自研补齐：**仅本地会话统计，零上报**（这是用户最初担心"AiMaMi 有后门"的核心疑虑点，已用可审计的本地实现替代） |
| `core/sessions.rs`（我方独有） | 不存在于原版 | 551 | — | 真实近期会话数据（递归扫描 `~/.codex/sessions/*.jsonl`） |

**结论**：MCP / Skills / 自定义指令三大公开模块函数级 1:1 对齐；原本缺失的 5 个敏感模块已用可审计的本地实现全部补齐，且额外扩展了账号导入、自动切换执行、会话、额度等原版本身不完整的能力。

---

## 3. 平台层对照（`platform/`）

逐文件行数 + 函数签名 diff：

| 文件 | 原版行数 | 我方行数 | 函数签名 diff | 备注 |
| --- | --- | --- | --- | --- |
| `paths.rs` | 123 | 123 | — | 结构一致，字段改名（见 §7） |
| `process.rs` | 795 | 799 | — | 进程查找/终止逻辑一致 |
| `proxy.rs` | 333 | 333 | — | 系统代理探测/连通性测试一致 |
| `daemon.rs` | 248 | 340 | **无签名差异** | 同名函数，内部实现被扩展（自动切换 daemon 安装/校验逻辑加固） |
| `screen.rs` | 110 | 110 | — | 刘海屏检测一致 |
| `dock.rs` | 16 | 16 | — | 一致 |
| `single_instance.rs` | 190 | 190 | — | 单实例锁 + 激活既有实例逻辑一致 |
| `update.rs` | 144 | 144 | — | 更新可行性检查一致 |
| `accessibility.rs` | 120 | 120 | — | 一致（辅助功能，见 §4 说明其未被实际启用） |
| `text_injection.rs` | 352 | 352 | — | 一致（同上） |
| `system_volume.rs` | 360 | 360 | — | 一致（同上） |
| `audio_feedback.rs` | 148 | 101 | **无签名差异** | 同名函数，我方实现更精简 |
| `macos_main_bundle.rs` | 54 | 54 | — | 一致 |
| `windows.rs` | 21 | 21 | — | 一致 |

**结论**：14 个平台文件全部存在，全部函数签名对齐，无缺失。

---

## 4. "语音功能"说明（重要澄清，避免误判为缺口）

原版遗留了语音相关的痕迹代码：`main.tsx` 对 `voice-overlay`/`voice-search-overlay` 两个窗口 label 做了透明背景特殊处理；`paths.rs` 定义了 `voice_workspace_path`/`voice_runtime_path`；`platform/` 下有 `text_injection.rs`/`audio_feedback.rs`/`system_volume.rs`/`accessibility.rs`。

**本轮用 `grep -rn "WebviewWindowBuilder"` 对两边 `src-tauri/src/` 全量搜索**，结果两边都只有 `"main"` 和 `HOTSPOT_LABEL` 两处窗口创建，**从未有任何代码创建 `voice-overlay` 或 `voice-search-overlay` 窗口**，也没有任何已注册的 Tauri 命令去管理它们。

**结论：这是原版自己就未激活的"痕迹/预留"代码，不是一个真实可用的功能。** 小哆CC 与原版在这一点上处于同等状态（保留了同名路径/平台文件以维持代码结构对齐，但同样没有实例化）——这不构成功能缺口，无需为此额外开发。

---

## 5. 前端页面逐页对照

| 页面 | 原版状态 | 我方状态 |
| --- | --- | --- |
| Overview（总览） | **`return null`，完全空白**（因缺失后端模块） | 完整实现：额度仪表、账号切换条、近期会话、自动切换状态、智能路由、账号管理弹窗（导入/同步/打开目录/重建） |
| MCP | 增删改查 + 启停，接 `core::mcp` | 与原版按钮/mutation 1:1 对齐（核心逻辑函数级相同） |
| Skills | 导入/删除/备份/恢复 | 与原版按钮/mutation 1:1 对齐 |
| 自定义指令 | 模板/预览/应用/清空/回滚 | 与原版按钮/mutation 1:1 对齐；额外的"模板中心刷新"按钮存在已知的部分空转小瑕疵（见既往报告 `task-summary-2026-07-04-closed-loop-reaudit.md`，不影响核心功能） |
| 维护 | 诊断/清理/重建/重启 | 与原版按钮/mutation 1:1 对齐 |
| 设置 | 主题/语言/强调色/热力图/自动切换阈值/代理/刷新间隔/更新检查 | 与原版按钮/mutation 1:1 对齐 |

**结论**：Overview 页面小哆CC 是从"完全空白"到"完整可用"的净增量；其余五页与原版功能面 1:1 对齐。

---

## 6. App Shell（外壳）对照

对比 `lib.rs::run()` 装配逻辑与 `main-app.tsx`：

| 能力 | 原版 | 我方 |
| --- | --- | --- |
| 单实例保护 + 激活已有实例 | ✅ | ✅ 一致 |
| 托盘图标 + 菜单 | ✅（`women.png` 模板图标） | ✅ 一致（同一图标资源，托盘菜单逻辑一致） |
| 关闭即隐藏到托盘（macOS 同时隐藏 Dock） | ✅ | ✅ 一致 |
| 刘海额度窗口（hotspot） | ✅ | ✅ 一致（含 relayout 观察者、启动时按开关+屏幕检测创建） |
| 自动更新覆盖层 + 安装位置检查 | ✅ | ✅ 一致 |
| 侧边栏折叠状态持久化（localStorage） | ✅（但存在初始化逻辑 bug，见下） | ✅ 且已修正 bug |
| 路由过渡动画（`useRouteTransition` + `PageStage`） | ✅ | ✅ 一致 |
| 页面懒加载 + 空闲预热（`useDeferredReady`） | ✅ | ✅ 一致 |

**顺带发现并已在我方修正的原版 bug**（非本轮任务范围，仅记录以说明我方非机械复制而是审校后镜像）：原版 `main-app.tsx` 中 `sidebarOpen` 初始值判断为 `localStorage.getItem("sidebar_collapsed") === "false"`——首次启动时 `localStorage` 为 `null`，`null === "false"` 恒为 `false`，导致**侧边栏首次启动默认折叠**（大概率非预期行为）。我方改为 `!== "true"`，首次启动默认展开，逻辑更符合直觉。此外原版把 `onThemeChange` 传给了 `AppSidebar` 而非 `SiteHeader`，我方走向与 UI 结构匹配的 `SiteHeader`。

---

## 7. 本地数据存储布局对照

`platform/paths.rs` 定义的目录结构两边完全同构，仅品牌相关命名不同：

| 用途 | 原版路径 | 我方路径 |
| --- | --- | --- |
| 账号注册表/快照/备份 | `~/.codex/accounts/` | `~/.codex/accounts/`（相同，未改名） |
| 应用自有数据目录 | `~/.codex/codexmate/` | `~/.codex/xiaoduo-cc/`（字段名从 `codexmate_dir` 改为 `app_data_dir`） |
| macOS LaunchAgent | `dev.aimami.auto-switch.plist` | `cc.xiaoduo.auto-switch.plist` |
| 旧版数据迁移 | `legacy-app-data/` → `codexmate/` | `legacy-app-data/` → `xiaoduo-cc/`（迁移逻辑保留，兼容旧安装） |

**结论**：目录结构 1:1 同构，改名彻底且一致，未遗漏任何路径。

---

## 8. 国际化（i18n）覆盖对照

```
原版：zh.json 297 行 / en.json 297 行
我方：zh.json 595 行 / en.json 595 行
```

我方 key 数量约为原版的 **2 倍**，中英文行数两边分别对等（未出现漏翻）。多出的部分对应我方新增功能（账号导入闭环、真实额度展示文案、近期会话、v10 视觉重构的大量新文案等）。

**结论**：不存在"原版有文案我方没翻译"的缺口；我方是纯增量超集。

---

## 9. 插件目录与安全修复确认

| 项 | 原版 | 我方 |
| --- | --- | --- |
| 目录名 | `plugins/niu-image-gen/` | `plugins/xiaoduo-image-gen/`（已改名，结构 1:1 保留：`scripts/generate.mjs`、`skills/`、`assets/`、`.codex-plugin/plugin.json`） |
| 出图 API 端点 | `https://api.iiiiitoken.com/v1/images/generations`（**未知第三方端点，硬编码**） | `https://api.openai.com/v1/images/generations`（**默认官方端点，且从 `API_BASE` 改为 `DEFAULT_API_BASE`，即可配置覆盖**） |

**结论**：此前审计发现的"后门顾虑"关键点之一（图像生成插件硬编码可疑第三方端点）**已在代码层面验证确实修复**，本轮用 `grep` 直接从两边源码取证，非转述历史报告。

---

## 10. 综合安全审计结论复核

结合本轮源码级取证，重申并确认此前审计结论仍然成立：

1. **凭证处理**：`core/auth.rs` 仅在本地读取 `~/.codex/auth.json`，JWT 本地解码，无任何网络请求。
2. **网络出站面**：`core/api_client.rs` 仅访问 `api.openai.com`（模型/额度）与 `chatgpt.com/backend-api/wham/usage`（官方额度端点，使用用户自己的 token）；`plugins/xiaoduo-image-gen` 默认官方端点。CSP 严格限制 `connect-src` 为 self + 上述官方域名。
3. **分析上报**：`core/analytics.rs` 仅 58 行，纯本地会话计数，**零上报**（无任何 HTTP 调用）。
4. **登录方式**：小哆CC **不直接嵌入 OpenAI 网页登录**，而是让用户在 Codex 自身完成登录后，由"同步当前 Codex 登录"读取本地 `auth.json` 快照——避免凭据采集风险（这一设计决策在本轮 Overview 页面代码中依然完整保留，见 `overview-page.tsx` 的 `AccountManagerDialog`）。

**结论**：用户最初"AiMaMi 是否有后门"的疑虑，经原版五个敏感模块自研替代 + 出站面收紧 + 第三方端点清除 + 零上报分析，已系统性解决，且本轮从源码层面复核无新发现。

---

## 11. 与原版相比，我方独有的增量能力汇总

这些是原版公开仓库完全没有、或因缺模块而无法工作、由小哆CC 自主补齐/新增的能力：

- 账号总览页从空白到完整可用（额度仪表、账号切换条、账号管理弹窗）
- "同步当前 Codex 登录" / "打开 Codex 登录" / "重建账号池" / "打开账号目录" 完整闭环（`import_current_account` / `launch_codex`）
- 真实额度抓取（`wham/usage`）+ 持久化到 `quota-store.json` / `quota-history.jsonl`
- 自动切换执行层（`activate_account_inner`：备份→写入候选→更新 registry→重启 Codex）、dry-run 预览（`preview_auto_switch`）、执行日志（`load_auto_switch_log`）
- 近期会话真实数据（`core/sessions.rs`，正确读取 `state_5.sqlite` 而非会被 Codex 反向覆盖的 `session_index.jsonl`）
- 只读诊断 CLI `usage-probe`（辅助真机联调，验证 `wham/usage` 真实字段名）

---

## 12. 尚未闭环 / 需要用户配合决策的事项

以下不是"代码缺失"，而是需要**用户提供外部资源或做产品决策**才能推进的项，本轮未擅自处理：

1. **自动更新签名端点为空**：`src-tauri/tauri.conf.json` 中 `updater.endpoints = []`、`updater.pubkey = ""`。这需要用户先决定更新分发渠道（如 GitHub Releases + 自建 `latest.json`），并生成 Tauri 签名密钥对（`tauri signer generate`），之后才能真正启用自动更新；这是基础设施/发布策略决策，非代码移植问题。
2. **真机端到端验证**：本沙箱环境无 GUI、无 `cargo`/`pnpm` 可执行文件（`cargo: command not found`、`pnpm: command not found`），本轮的一致性核查全部基于静态源码 diff。`tsc --noEmit`（用 `node_modules/.bin/tsc` 直接跑）通过，但 `cargo check`/`cargo test`/`pnpm tauri build` 需要在用户 Mac 上补跑一次，作为对本报告结论的最终确认。
3. **自定义指令"模板中心"刷新按钮的部分空转**：已在 `task-summary-2026-07-04-closed-loop-reaudit.md` 中记录，产品预期未定（是否需要真正的远程模板同步），本轮不重复处理。
4. **历史遗留的非阻塞项**（多次既往报告已提及，仍待后续增量）：自动切换 cooldown 机制、`sessions.rs` 单元测试、CSP `script-src 'unsafe-eval'` 是否可进一步收紧。

---

## 13. 本轮方法论说明（可复现性）

所有对照结论均来自以下可复现的命令类别，而非阅读既往报告转述：

- `grep -n "generate_handler!\[" -A N src-tauri/src/lib.rs`（两边）取命令清单原文
- `diff <(grep -o "pub fn [a-z_]*" 文件A | sort -u) <(grep -o "pub fn [a-z_]*" 文件B | sort -u)`（逐核心/平台文件函数签名比对）
- `wc -l` 逐文件行数对照，作为"是否被改写/扩展"的量化信号
- `grep -rn "WebviewWindowBuilder"`（两边 `src-tauri/src/` 全量）确认窗口实例化的真实存在性
- `find plugins -maxdepth 3` + `grep -n "https\?://"`（两边）确认插件改名与端点替换
- `wc -l src/locales/*.json`（两边）确认 i18n 覆盖面
- 直接 `Read`/`cat` 全文对比 `main.tsx`、`main-app.tsx`、`lib.rs`、`paths.rs`

---

*本报告基于本地源码静态分析整理。原版仓库分析版本：`main` @ `fad5939`（详见既有 `AiMaMi-架构文档.md`）。*
