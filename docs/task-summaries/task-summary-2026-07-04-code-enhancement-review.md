# 小哆CC · 代码增强点审查

日期:2026-07-04
类型:代码审查(找增强机会,非进度审计)
方法:扫描真实代码(i18n、健壮性、测试、边界、UX、性能)

---

## 结论速览

核心功能已完整,代码整体干净(生产路径无裸 unwrap、reduced-motion 已处理、27 单测)。但有**两个高价值增强点**值得优先做,加若干打磨项:

| 优先级 | 增强点 | 类型 | 影响 |
| --- | --- | --- | --- |
| 🔴 高 | 自动切换缺冷却/防抖 | 健壮性 | 后台无人值守时可能反复切换 + 重复重启 Codex |
| 🔴 高 | 总览页零 i18n | 一致性/市场 | 切英文时主页面仍全中文,挡住海外用户 |
| 🟡 中 | sessions.rs 无测试 | 质量 | 容错解析器最该有测试却没有 |
| 🟢 低 | LaunchAgent 日志在 /tmp | 打磨 | 不随应用数据清理 |
| 🟢 低 | CSP 含 unsafe-eval | 安全 | 可评估收紧 |

---

## 🔴 1. 自动切换缺冷却机制(健壮性,建议优先)

**现状**:`auto_switch_snooze_path` / `auto_switch_pending_path` 已声明,但**只在关闭自动切换时被删除**(repository.rs:1688-1689),决策 `build_auto_switch_decision` 和 `run_daemon_once` 执行路径里**没有任何基于时间的守卫**。

**问题**:LaunchAgent 每 60s 跑一次。若活跃账号持续低于阈值、或两个账号都在阈值附近震荡,daemon 会**反复触发切换 + 反复重启 Codex**——而重启会打断正在进行的工作。虽然"无健康候选"分支能挡住无限循环,但缺少"刚切过就别再切"的冷却,不适合无人值守长跑。

**增强建议**(基础设施已在,只差用起来):
- 执行一次真实切换后,把切换时间戳写入 `auto_switch_snooze_path`。
- `build_auto_switch_decision` 开头检查:距上次切换 < 冷却窗口(如 10–15 分钟,或设为可配)则返回 `action:"none" / code:"cooldown"`,不切换。
- 可选:切换后给桌面通知,让用户知道"已自动切到 X 账号"。
- 加单测覆盖"冷却期内不切换"。

预计 0.5–1 天。这是让"后台自动切换"真正生产可用的关键一环。

## 🔴 2. 总览页零国际化(一致性 + 变现相关)

**现状**:app 有完整 i18n(zh/en 各 294 键)+ 设置页语言切换;各页面都用 `t()`(mcp 24 / skills 21 / settings 48 / maintenance 25 / 自定义指令 63)——**唯独 overview-page 有 0 个 `t()`,整页硬编码中文**(账号、限流仪表、近期会话、自动切换、空/错态文案全是写死的中文)。

**问题**:用户在设置里切到 English 时,**最重要的主页面仍然全是中文**。这既是明显的质量不一致,也直接挡住海外用户——而商业化方案里"面向英文市场"是放大路径之一。

**增强建议**:
- 把 overview-page 的中文文案抽成 i18n 键(约 35–45 个),补进 `zh.json` / `en.json`。
- 含我之前加的 sessions/usage 相关文案("还没有会话""额度获取中""登录已过期"等),以及仪表/空态/按钮。
- 顺带核对新功能(OAuth 过期、usage)是否都走了 i18n。

预计 0.5–1 天。做完 app 才算真正双语。

## 🟡 3. sessions.rs 缺单元测试

**现状**:会话标题的**容错解析**(兼容多种 rollout JSON 结构、跳过 environment_context、回退 cwd/文件名)是最该被测试的逻辑,但 `sessions.rs` 有 0 测试。

**增强建议**:加几个单测覆盖——user 消息文本提取(string / array 两种 content)、注入上下文跳过、cwd 回退、文件名回退。低成本、防回归。

## 🟢 4. 打磨项

- **LaunchAgent 日志路径**:现写 `/tmp/xiaoduo-cc-auto-switch*.log`,建议移到 `~/.codex/accounts/`(随应用数据统一管理与清理)。
- **CSP `unsafe-eval`**:排查打包依赖是否真需要,能去则去(可能去不掉,低优先)。
- **切换/刷新的用户可见反馈**:自动切换成功、令牌静默刷新成功,可考虑桌面通知或总览页 toast,提升"它确实在替我干活"的可感知度。

---

## 建议顺序

1. **自动切换冷却**(🔴 健壮性,让无人值守真正可用)。
2. **总览页 i18n**(🔴 一致性 + 为海外变现铺路)。
3. **sessions 单测**(🟡 顺手补,防回归)。
4. 打磨项按需。

> 我可以从第 1 项开始落地(加冷却逻辑 + 单测),你 Mac 上 `cargo test` 验证。或按你想先做的来。

## 关键路径
- 冷却:`repository.rs::build_auto_switch_decision / run_daemon_once`,`paths.auto_switch_snooze_path`
- i18n:`src/components/overview/overview-page.tsx`、`src/locales/{zh,en}.json`
- 会话测试:`src-tauri/src/core/sessions.rs`
