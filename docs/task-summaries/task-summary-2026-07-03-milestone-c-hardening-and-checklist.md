# 小哆CC · 里程碑 C 真机闭环验证 — 加固与验证清单

日期:2026-07-03
类型:技术开发(诊断加固)+ 真机验证清单
适用:用户在自己的 Mac 上执行;当前仅 1 个 ChatGPT 账号

---

## 一、本轮加固(已改代码,零侵入)

真机第一个最可能踩的坑:`wham/usage` 真实字段名若与解析假设不符,`fetch_rate_limits` 会 HTTP 成功但返回**空窗口**,UI 只显示"额度未获取",无法定位原因。为此新增一个**只读诊断命令 `usage-probe`**,直接打印原始响应结构 + 解析结果,不写任何文件、不重启任何进程。

后续真机验证又补了一个**安全刷新命令 `usage-refresh`**:它复用 GUI 的额度刷新逻辑,把当前账号真实 5h/周额度写入 quota store,但不切账号、不重启、不写自动切换日志。它用于连接 `usage-probe` 和 `daemon-preview`:先确认字段能解析,再安全写入缓存,最后预览决策是否读到真实额度。

改动文件:
- `src-tauri/src/core/api_client.rs`:新增 `probe_rate_limits()`——复用现有请求逻辑,返回 `(raw JSON, 解析后的 snapshot)`;非 2xx 时附带响应体前 400 字符便于排错。
- `src-tauri/src/core/repository.rs`:新增 `probe_active_usage()`——读 auth + 代理,输出人类可读报告(auth 模式、顶层键、rate_limit 对象、解析出的 primary/secondary)。只读。
- `src-tauri/src/lib.rs`:新增 `usage_probe_cli()` 和 `usage_refresh_cli()`。
- `src-tauri/src/main.rs`:新增 `usage-probe` 和 `usage-refresh` 子命令分发。

> 静态核对通过(签名/类型/借用/wiring)。**需在 Mac 上 `cargo check` 确认编译**(本开发环境无 cargo)。

---

## 二、真机验证清单

> 前置:`cd "/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc"` 且 `. "$HOME/.cargo/env"`

### 阶段 0 · 编译确认(必做)
```bash
cargo check --manifest-path src-tauri/Cargo.toml --all-targets
cargo test  --manifest-path src-tauri/Cargo.toml --lib
pnpm exec tsc --noEmit && pnpm build
```
预期:全通过,单测数不少于 18。若 `cargo check` 因本轮新增报错 → 把报错贴回,我修。

### 阶段 1 · 确认额度字段结构(单账号即可,关键一步)
```bash
cargo run --manifest-path src-tauri/Cargo.toml -- usage-probe
```
预期:打印 `wham/usage` 的顶层键 + rate_limit 对象 + 解析出的 primary/secondary。
判读:
- 若 `parsed primary/secondary` 都有值 → 字段结构与实现一致,✅ 进入阶段 2。
- 若 JSON 明显有数据但 `parsed = None` → **字段名不同**,把这段输出贴回,我按真实字段名微调 `parse_window`(1 分钟)。
- 若报 `access token expired/unauthorized` → 先在 Codex 里重新登录再试。
- 若报 `account uses an API key` → 该账号是 API-key 类型,没有 5h/周窗口(属正常,自动切换不适用此账号)。

### 阶段 2 · GUI 真机目测(单账号可验大部分)
```bash
pnpm tauri dev
```
逐项确认:
- [ ] 字体:标题/数字/等宽三套字体生效(非系统默认回退)。
- [ ] 深/浅主题切换正常。
- [ ] 空态:无账号时显示"还没有账号"引导。
- [ ] 满态:登录后当前账号卡显示真实邮箱/套餐。
- [ ] **限流仪表**:显示真实 5h/周 已用%、剩余%、重置倒计时(与阶段 1 probe 一致)。
- [ ] 近期会话:列出 `~/.codex/sessions` 里的真实会话。
- [ ] 自动切换卡 + 智能路由卡渲染正常。

### 阶段 3 · 决策链路(单账号,预期 healthy/无候选)
先安全刷新额度缓存:
```bash
cargo run --manifest-path src-tauri/Cargo.toml -- usage-refresh
```
预期:`source = "api"`, `reachable = true`, `primary/secondary` 有真实窗口;该命令只更新额度缓存,不切账号、不重启。

再预览自动切换决策:
```bash
cargo run --manifest-path src-tauri/Cargo.toml -- daemon-preview
```
预期(刷新过额度后):`decision.code` = `active_healthy` 或 `no_healthy_candidate`(单账号无候选属正常),`execution.code` = `decision_only`(preview 不执行)。
> 这一步验证"额度已进 quota store + 决策能读到"。若仍是 `active_usage_missing`,先重跑 `usage-refresh`;若刷新成功但预览仍缺缓存,再查 quota store / registry 写入。

---

## 三、切换执行验证(需第二个账号 — 单账号无法触发)

自动切换的"执行"必须有 ≥2 个账号才能触发 `switch_candidate`。你目前只有 1 个,有两条路:

**A. 暂缓**:等你有第二个真实账号时再验执行层(决策+执行代码已过单测,风险可控)。
**B. 安全造第二个 snapshot 做演练**(推荐,低风险):
1. 先备份:`cp ~/.codex/auth.json ~/codex-auth.backup.json`
2. 通过 app 的"添加账号/从 Codex 导入",或手动在 registry 里放入第二个账号 snapshot(我可以给你精确步骤)。
3. `daemon-preview` 应出现 `decision.code = switch_candidate`。
4. **真实执行**:`cargo run ... -- daemon-run-once`,然后确认:
   - `~/.codex/auth.json` 被写成候选账号;
   - `~/.codex/accounts/backups/` 下有原 auth 备份;
   - registry 的 `active_account_key` 更新;
   - Codex 被重启;
   - `~/.codex/accounts/auto-switch.log` 有记录(或用 `api.loadAutoSwitchLog()`)。
5. 演练后恢复:`cp ~/codex-auth.backup.json ~/.codex/auth.json`

> 走 B 之前告诉我,我给你第 2 步"安全造第二个账号 snapshot"的精确操作,避免污染真实数据。

---

## 四、剩余缺口(C 之后)

- 里程碑 D:App 图标替换、updater endpoint + 签名、`tauri build` 打包。
- 令牌过期(>8 天)自动刷新未实现,遇 401 提示重登。

## 五、关键路径

- 诊断:`src-tauri/src/core/api_client.rs::probe_rate_limits`、`repository.rs::probe_active_usage`
- CLI:`main.rs`(`usage-probe` / `usage-refresh` / `daemon-preview` / `daemon-run-once`)
- 执行层:`repository.rs::activate_account_inner / run_daemon_once`
