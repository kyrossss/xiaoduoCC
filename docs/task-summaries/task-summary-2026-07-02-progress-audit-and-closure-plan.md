# 小哆CC · 整体进度审核与闭环计划

日期:2026-07-02
类型:项目审核(进度评估 + 闭环路线)
审核对象:`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc`(基于本地真实代码核对,非仅凭记忆)

---

## 一、结论速览

小哆CC 从"怀疑有后门的开壳框架"到现在,**品牌、安全、UI 三条线已闭环;功能线完成约 75%**。核心卖点"额度管理 + 自动切换"——数据抓取、持久化、决策层都通了,**唯一缺口是自动切换的"执行动作"(写 auth.json + 重启 Codex)尚未实现**,目前只输出切换建议。距离一个"可日常使用的 1.0"还差一个执行层 + 真机联调 + 发布准备。

| 线 | 状态 | 说明 |
| --- | --- | --- |
| 品牌去 AiMaMi 化 | ✅ 完成 | productName/identifier/包名/数据目录全改,仅 LICENSE 版权行保留(合规必需) |
| 安全 posture | ✅ 基本完成 | 5 模块自研、只连 OpenAI/chatgpt.com、CSP 严格、遥测清零 |
| UI(宁静精准 + 双主题 + 字体) | ✅ 完成 | v4 落地,字体自托管生效,深浅主题 |
| 近期会话真实数据 | ✅ 完成 | sessions.rs 扫描 + 前端列表,cargo/build 已过 |
| 真实额度数据 | ✅ 完成 | wham/usage 抓取 + 持久化到 quota_store + 仪表绑定 |
| 自动切换 · 决策层 | ✅ 完成 | 读额度、比阈值、选健康候选,有单测 |
| **自动切换 · 执行层** | ❌ **未做** | **最大缺口**:无代码真正切换账号 + 重启 |
| 后台定时刷新额度 | ⚠️ 部分 | 前端 30s query 有;后台 daemon 只读决策,无独立执行 binary |
| 令牌过期(>8天)刷新 | ❌ 未做 | 遇 401 仅提示重登 |
| 更新器 endpoint | ❌ 未配 | `plugins:{}` 空,自动更新不可用 |
| App 图标美术 | ❌ 未换 | 128x128.png / icon.icns 仍与 AiMaMi 逐字节相同 |
| CSP `unsafe-eval` | ⚠️ 保留 | 仍在 script-src,可评估收紧 |
| 真机端到端目测 | ⏳ 待办 | 只能在用户 Mac 上做 |

---

## 二、逐项发现

### ✅ 已扎实完成

- **构建健康**:用户 Mac 上 `cargo check --all-targets`、`cargo test --lib`(13 passed)、`pnpm build`、`tsc` 全绿。dist 为 2026-07-02 19:20 最新构建。Rust 工具链已装(rustc/cargo 1.96.1)。
- **额度链路打通**:`load_active_usage()` 抓 wham/usage → `persist_active_usage_snapshot()` 写入 registry.cached_window + quota_store → `build_auto_switch_decision()` 消费 quota_store 做决策。三段已串联(比早期"只返回窗口"更进一步)。
- **决策层完整且保守**:候选账号必须有额度窗口、token 状态 ok、5h/周双窗口均高于阈值,按 score+captured_at 选最优;覆盖 disabled/no_active/usage_missing/healthy/candidate_ready/no_candidate 全分支,有定向单测。

### ❌ 高优先级缺口(阻碍闭环)

1. **自动切换执行层缺失**(最关键)。`build_auto_switch_decision` 只产出 `action:"switch_candidate"` 建议,**没有任何代码执行**:把候选账号快照写回 auth.json、更新 active_account_key、重启 Codex。这是 app 核心卖点的"最后一公里"。相关能力其实已具备(snapshot 读写、`restart_codex`、registry 更新都存在),需组装成一个 `activate_account(key)` 并接到决策后。
2. **无独立 daemon 执行体**。launchd 的 LaunchAgent 会被安装,但没有 `src-tauri/src/bin/` 下的独立 daemon 二进制去周期性跑决策+执行。`run_daemon_once` 是 GUI 内命令,GUI 不开就不切换。要么做后台 binary,要么在 GUI 内起定时器执行。

### ⚠️ 中优先级(发布前该做)

3. **更新器 endpoint 未配**(`plugins:{}` 空)——自动更新不可用,需指向你自己的服务器 + 签名公钥。
4. **App 图标仍是 AiMaMi 原图**——`128x128.png`、`icon.icns` 与原仓逐字节相同,发布前需换成小哆CC 自有美术。
5. **令牌过期自动刷新未实现**——OAuth token >8 天需刷新,现仅遇 401 提示重登,长期挂机会断。

### 🟢 低优先级

6. CSP 仍含 `script-src 'unsafe-eval'`(多数打包依赖需要,可后评估)。
7. `cargo fmt --check` 因历史格式差异不通过(非错误,统一格式化即可)。
8. 决策未加 quota 缓存过期判断(可能基于过旧额度决策)。

---

## 三、闭环计划(建议顺序)

目标:达到"可日常使用的内部 1.0"。按依赖与价值排序:

**里程碑 A — 让自动切换真正可用(核心,1~2 轮)**
- A1. 实现 `activate_account(account_key)`:备份当前 auth.json → 写入候选快照 → 更新 registry.active_account_key → `restart_codex`。加单测。
- A2. 把执行接到决策:决策为 `switch_candidate` 时调用 A1;写 `auto-switch.log`。
- A3. 决策加 quota 缓存过期判断(太旧则先 refresh 不切换)。

**里程碑 B — 后台自动运行(1 轮)**
- B1. 决定形态:独立 daemon binary(launchd 调用)或 GUI 内定时器。推荐先做 GUI 内定时器(简单、够用),daemon binary 作增强。
- B2. 定时:按 usage_refresh_interval 刷新额度 → 触发决策+执行。

**里程碑 C — 真机端到端验证(你在 Mac,1 轮)**
- C1. `pnpm tauri dev`,登录 ChatGPT 账号,确认 wham/usage 返回真实字段(若字段名不符,回贴 JSON 微调 parse_window)。
- C2. 验证:字体/深浅/空满态/仪表真实数据/近期会话/触发一次真实切换。

**里程碑 D — 发布准备(1~2 轮)**
- D1. 换 App 图标 + 托盘图标美术。
- D2. 配 updater endpoint + 签名;`tauri build` 产出安装包。
- D3. 令牌过期自动刷新(可延后到 1.1)。

**建议最短闭环路径**:A → C(先让核心功能真机验证可用)→ B → D。即先补执行层,立刻真机联调核心闭环,再做后台自动化和发布包装。

---

## 四、后续命令与路径

```bash
cd "/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc"
. "$HOME/.cargo/env"
cargo test --manifest-path src-tauri/Cargo.toml --lib
cargo check --manifest-path src-tauri/Cargo.toml --all-targets
pnpm build && pnpm tauri dev
```
关键文件:
- 执行层将落在 `src-tauri/src/core/repository.rs`(activate + 决策消费)
- 决策/额度:`repository.rs::build_auto_switch_decision / load_active_usage / persist_active_usage_snapshot`
- 发布配置:`src-tauri/tauri.conf.json`(updater/icon)、`src-tauri/icons/`
