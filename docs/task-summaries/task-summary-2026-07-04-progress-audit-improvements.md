# 小哆CC · 最新进度审核与改进清单

日期:2026-07-04
类型:项目审核(进度核实 + 改进优先级)
方法:核对真实代码/配置/构建产物(非仅凭总结),对照此前审计报告的缺口逐项复验

---

## 一、结论速览

自上次审核(07-02)以来,项目**几乎全线闭合**。此前列的"高/中优先级缺口"绝大多数已解决:自动切换执行层、后台 daemon、图标替换、OAuth 过期 UX、本地发布链路都已完成并通过测试(**Rust 单测 22 passed**,`.app` 可打包 ~18MB)。

剩下的**不是"没做完",而是三类**:①只能在你 Mac 上做的验证(GUI 目测、双账号切换);②需要你外部基础设施的发布项(更新服务器 + 苹果签名);③一个可选功能(令牌静默刷新)。**距离"内部可用"已经到位;距离"公开分发"差签名与更新基建。**

---

## 二、此前缺口复验(已闭合 ✅)

| 缺口(07-02 审计) | 现状 | 核实证据 |
| --- | --- | --- |
| 自动切换只决策不执行 | ✅ 已完成 | `activate_account_inner`(校验→备份 auth→写入→更新 registry→重启),`run_daemon_once` 走刷新→决策→执行→日志 |
| 无后台 daemon | ✅ 基本完成 | LaunchAgent plist `ProgramArguments` 调真实二进制 `daemon-run-once`,StartInterval 跟随刷新间隔,安装失败回滚,XML 转义,Windows 计划任务路径;有测试 |
| App 图标仍是 AiMaMi 原图 | ✅ 已替换 | `128x128.png`/`32x32.png`/`icon.icns`/托盘 `women.png` 均与 AiMaMi 逐字节不同;release_check 会校验图标背离 |
| 额度未持久化 | ✅ 已完成 | `load_active_usage` 写入 registry.cached_window + quota_store;CLI `usage-refresh` 验证真实额度落缓存 |
| 令牌过期无处理 | ✅ UX 已完成 | 前端识别 401/403/expired,横幅"Codex 登录已过期"、仪表"登录已过期"、按钮改"刷新";类型 `UsageSource` 收紧含 `apikey`(注:自动静默刷新仍未做,见下) |
| 发布准备缺失 | ✅ 本地就绪 | `release:check`/`release:mac` 脚本、`RELEASE.md`、`Info.plist`(修复打包)、`.app` 可 build、strict 模式正确拦截 |
| CLI 验证链不完整 | ✅ 已闭合 | `usage-probe`→`usage-refresh`→`daemon-preview`;单账号 `active_healthy`;真实字段确认(windowMinutes 300/10080) |

---

## 三、剩余改进项(按类型分)

### 类型 1 · 只能你 Mac 上做(我已备好工具/清单)

1. **GUI 真机目测(阶段 2)**——清单已给(`...gui-inspection-checklist.md`),尚未反馈完成。重点验限流仪表真实数字、字体、空满态。**建议:先做这个,成本最低。**
2. **双账号真实切换执行**——核心闭环唯一未端到端跑过的一环(`daemon-run-once` 实际切换)。需第二个账号或安全演练快照。决策+执行代码已过单测,风险可控。**我可提供"安全造第二账号快照"的精确步骤。**

### 类型 2 · 需要你的外部基础设施(我无法独立完成)

3. **更新服务器 + updater 配置**——`tauri.conf.json` 的 `endpoints:[]`、`pubkey:""` 仍空(strict 模式已正确拦截)。需要:你自建的更新分发地址 + 用 `tauri signer generate` 生成的签名密钥对。**我能做的**:把配置骨架和签名/发布流程写成可执行步骤,你填入自己的地址与密钥。
4. **macOS 代码签名 + 公证**——公开分发必需。需要你的 Apple Developer 账号(证书 + notarytool)。**我能做的**:写签名/公证脚本模板,你填入证书身份。

### 类型 3 · 可选功能 / 打磨(我可独立做)

5. **OAuth 令牌静默自动刷新**(真实功能缺口)——目前令牌 >8 天过期只能手动重登;长时间无人值守挂机会断。Codex 用 refresh_token 走 OAuth token 端点刷新。**价值:让后台自动切换能真正长期无人值守运行**。有一定实现量和外部端点不确定性,但可做。
6. **CSP 收紧 `unsafe-eval`**——排查依赖是否真需要 eval,能去则去(低优先,多数打包依赖需要,可能去不掉)。
7. **LaunchAgent 日志路径**——现写 `/tmp/xiaoduo-cc-auto-switch*.log`,可考虑移到 `~/.codex/accounts/` 便于随应用清理(很小的打磨)。

---

## 四、改进优先级建议

**闭环优先(让"内部可用"真正验证完):**
1. GUI 真机目测(你,~15 分钟)。
2. 双账号切换演练(你 + 我给步骤)。

**做完上面两步,小哆CC 就是"核心功能真机验证可用"的完整工具。**

**发布优先(要公开分发才需要):**
3. updater 配置 + 签名/公证(需你的更新服务器 + Apple 账号;我给脚本模板)。

**可选增强:**
4. 令牌静默刷新(我可独立实现,让无人值守更稳)。
5. CSP 收紧、日志路径(打磨)。

> 我的建议:**先把类型 1 的两步跑完(真正验证核心闭环)**,再决定是走"发布"还是"令牌刷新增强"。如果你近期不打算公开分发,类型 2 可以缓,优先做令牌刷新会让日常使用体验更完整。

---

## 五、关键路径与命令

```bash
cd "/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc"
. "$HOME/.cargo/env"
pnpm release:check            # 本地发布自检(build + cargo check/test)
pnpm tauri dev               # GUI 目测
src-tauri/target/release/xiaoduo-cc daemon-preview   # 安全预览,不切换
node scripts/release_check.mjs --strict              # 公开发布门禁(会因 updater/签名未配而失败,符合预期)
```
- 执行层:`src-tauri/src/core/repository.rs::activate_account_inner`
- 后台安装:`src-tauri/src/platform/daemon.rs`
- 发布门禁:`scripts/release_check.mjs`、`RELEASE.md`、`src-tauri/tauri.conf.json`(updater 空待配)
