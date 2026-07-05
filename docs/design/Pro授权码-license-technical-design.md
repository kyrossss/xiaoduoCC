# 小哆CC · Pro 授权码机制 技术设计

日期:2026-07-04
类型:技术设计(为商业化服务)
原则:离线验证、零 phone-home、不破坏"全程本地 / 只连 OpenAI"隐私叙事、轻量软门

---

## 一、诚实的前提(决定设计强度)

- 这是**开源 fork 的本地应用**,任何强 DRM 都能被绕过。**授权码不是硬锁,是"激活 + 便利 + 反随手分享"**。
- 真正的护城河是三件事,授权码只是把它们串起来:
  1. **open-core**:Pro 功能源码**不公开**,只在你分发的签名成品里 → 别人无法轻易编译免费 Pro。
  2. **签名 + 公证的成品** + 自动更新 + 支持 → 用户买的是省事。
  3. 授权码 → 谁付过钱、发放更新、维系好感。
- 结论:**设计要轻**。别在混淆 / 反调试上浪费精力,把力气花在 Pro 功能本身和分发上。

## 二、方案总览:Ed25519 离线签名授权码

- 你(卖方)持有 **Ed25519 私钥**,用它**签发**授权码。
- App 内嵌对应 **公钥**,启动 / 输入时**本地验签**,通过即解锁 Pro。
- 全程离线:验签不需要任何服务器,不发任何网络请求 → 延续隐私卖点。
- 伪造需要私钥 → 防止随手编造 / 分享改内容;但同一个码可复制(软门,可接受)。

### 授权码格式
```
XDCC-<payload_b64url>.<signature_b64url>
```
- `payload` = JSON:`{"email":"buyer@x.com","plan":"pro","issuedAt":1720000000,"updatesUntil":1751536000}`
- `signature` = Ed25519( payload_bytes ) 的 base64url。
- App 侧:拆分 → base64 解码 payload → 用内嵌公钥验签 → 通过则读 plan / updatesUntil。

## 三、数据与存储

- 在 `XiaoduoCCSettings`(`src-tauri/src/core/repository.rs:120`)增字段:
  ```rust
  #[serde(default)]
  pub license: Option<String>,   // 原始授权码字符串
  ```
- 落地:`~/.codex/xiaoduo-cc/settings.json`(已有 settings_path)。
- 只存原始码;每次读时验签,不缓存"已解锁"布尔,避免被改文件绕过。

## 四、后端实现

新增 `src-tauri/src/core/license.rs`:
```rust
// 依赖:Cargo.toml 增 ed25519-dalek = "2"(纯 Rust,无 C);已有 base64/serde_json
const LICENSE_PUBKEY: &str = "<你的 Ed25519 公钥 base64>";

pub struct LicenseStatus {
    pub is_pro: bool,
    pub plan: String,          // "free" | "pro"
    pub email: Option<String>,
    pub updates_until: Option<i64>,
    pub reason: Option<String>, // 无效原因(格式/签名/字段)
}

pub fn verify_license(key: &str) -> LicenseStatus { /* 拆分→解码→验签→读字段 */ }
```
命令(`commands/system.rs` 或新 `commands/license.rs`):
- `set_license(key: String) -> LicenseStatus`:验签通过才写入 settings.license,返回状态。
- `get_license_status() -> LicenseStatus`:读 settings.license → verify。
- `clear_license()`:清除。
在 `lib.rs` invoke_handler 注册。

### Pro 功能门控(两层)
1. **后端硬门(关键 Pro 命令)**:如 `load_analytics_report` / `export_usage_csv` / `set_auto_switch(enable)` 在执行前 `get_license_status().is_pro` 判断,非 Pro 返回 `PRO_REQUIRED`。
2. **前端软门(UI)**:Pro 面板加锁遮罩 + "升级解锁"。免费功能永远可用。

> open-core 前提下,Pro 命令的**实现源码**本就不在公开仓库,后端硬门 + 私有源码 = 足够。

## 五、前端实现

- `src/types/index.ts`:`LicenseStatus` 接口。
- `src/lib/api.ts`:`setLicense / getLicenseStatus / clearLicense`。
- `src/hooks/use-license.ts`:react-query 查询 license 状态,导出 `isPro`。
- **设置页**(`settings-page.tsx`)新增「订阅 / 授权」区:
  - 未激活:输入框贴授权码 + "激活" + "购买 Pro"(跳落地页)。
  - 已激活:显示 plan / 邮箱 / 更新有效期 / "移除授权"。
- Pro 面板(额度趋势看板 / 报表 / 自动切换开关)用 `isPro` 包裹:未解锁显示锁态 + 升级引导。

## 六、签发工具(你本地用)

一个小 CLI / 脚本(可放 `scripts/issue_license.mjs` 或单独 Rust bin,**私钥绝不进公开仓库**):
- 输入:买家 email、plan、更新有效期。
- 输出:签好的 `XDCC-...` 授权码。
- 对接:Lemon Squeezy / Gumroad 购买成功 webhook → 自动签发 + 邮件发码(进阶);初期可手动跑脚本发码。

## 七、密钥与 updater 的关系

- 你已经要为 updater 做 `tauri signer generate`(minisign / ed25519)。**授权码可复用同一套签名思路**(也是 Ed25519),但**建议用独立密钥对**(职责分离:一把签更新包、一把签授权码)。
- 公钥内嵌进 app;私钥离线保管(密码管理器 / 加密备份),泄露=授权体系失守。

## 八、撤销(可选,轻量)

- 离线机制无法实时吊销泄露的码。低成本做法:app 内嵌一个 `revoked_ids` 小黑名单,随版本更新下发;`verify_license` 命中黑名单则失效。
- 副业阶段可先不做,泄露量级不值当。

## 九、实施步骤与工作量

1. `cargo add ed25519-dalek`;生成密钥对(公钥内嵌 / 私钥保管)。(~0.5d)
2. `core/license.rs` + 命令 + 注册 + settings 字段。(~0.5d)
3. 前端:types / api / use-license / 设置页 Pro 区 / 面板门控。(~0.5–1d)
4. 签发脚本 `issue_license`。(~0.5d)
5. 选 3–5 个 Pro 功能挂后端硬门。(~0.5d)

合计约 **2–3 天**即可跑通"输入授权码 → 解锁 Pro"闭环。

## 十、安全 / 隐私声明(也是卖点)

- 验签**纯本地、零联网**,不采集、不上报任何信息 —— 和"只连 OpenAI、零遥测"的既有承诺一致,可写进落地页当信任背书。
- 授权码只含买家 email + plan + 时间,无隐私敏感数据;存本地 settings.json。

---

## 我可以下一步直接做

- 落地实现第 1–3 步(加依赖 + license.rs + 命令 + 前端设置页 Pro 区),你在 Mac 上 `cargo check` 验证;
- 或先只写签发脚本 + 定 Pro 功能清单,你先跑通收款侧。

（本设计基于当前真实代码结构:`XiaoduoCCSettings`、settings.json 路径、命令/react-query 范式,均已核对。）
