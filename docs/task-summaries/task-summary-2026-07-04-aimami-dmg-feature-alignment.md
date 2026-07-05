# 小哆CC对齐 AiMaMi 1.1.8 DMG 功能与发布细节总结

日期: 2026-07-04

## 本轮请求

用户提供 `/Users/kyros/Desktop/AiMaMi-1.1.8-universal.dmg`，要求“对齐所有功能，链接，细节，深化到我们的 app 当中”。

本轮按“功能等价 + 安全重写”处理：只读盘点旧 DMG，将可安全吸收的能力落到小哆CC；涉及旧品牌、第三方供应商、旧更新地址、本地路由接管、未闭环语音能力的部分不直接照搬。

## DMG 盘点结果

DMG 只读挂载路径:

- `/Volumes/AiMaMi`

旧包基本信息:

- App: `AiMaMi.app`
- Bundle ID: `dev.aimami.desktop`
- Version: `1.1.8`
- URL scheme: `aimami://`
- 签名: `Developer ID Application: junwei Huang (T72Y4DY2FA)`

独立资源:

- `Contents/Resources/resources/voice/voice_sidecar`
- `Contents/Resources/resources/voice/voice_sidecar.swift`
- `water-drop-1.wav`
- `water-drop-2.wav`

二进制字符串中识别出的主要功能面:

- Codex 账号池、auth.json 快照、registry、额度 wham/usage。
- 自动切换、LaunchAgent、Codex 重启。
- MCP、Skills、自定义指令。
- Codex 本地路由/模型接管、本地代理、线程模型回滚。
- OAuth 登录/刷新。
- 语音输入侧车、Apple Speech、OpenAI transcription、Aliyun FunASR、音频提示、音量 ducking。
- 深链插件、全局快捷键。
- Updater endpoint 指向旧域名 `https://aionsale.iiiwp.com/updates/stable/latest.json`。
- 多个非 OpenAI 供应商余额接口痕迹，例如 OpenRouter、Kimi、StepFun、Novita、SiliconFlow、MiniMax 等。

## 本轮实现

### 1. App 内新增“功能对齐检查”

位置:

- 维护工具页

新增能力:

- 展示 AiMaMi 旧包能力与小哆CC当前实现的对齐状态。
- 明确区分:
  - 已对齐: 账号池、额度、MCP、Skills、自定义指令等。
  - 需验证: 自动切换双账号真机演练、真实额度刷新。
  - 需处理: 更新发布配置、安装位置。
  - 未启用: 语音输入运行层。
  - 已替代: Codex 路由接管用官方 OpenAI 通道 + 可选代理替代，不默认写入路由。
- 提供真实路径打开按钮:
  - Codex 主目录
  - 账号目录
  - 自动切换日志
  - 当前应用路径
- 提供真实“重新检查”按钮，调用当前诊断和安装位置检查。

涉及文件:

- `src/components/maintenance/maintenance-page.tsx`
- `src/locales/zh.json`
- `src/locales/en.json`

### 2. 发布权限收口

发现:

- 小哆CC代码里保留了语音类型、权限、样式和音量恢复骨架，但没有完整语音运行层和前端录音入口。
- 继续在发布包里声明麦克风/语音识别权限，会造成“权限存在但功能不可见”的产品不一致。

处理:

- 从默认 Tauri capability 中移除未实际使用的 `voice-overlay` / `voice-search-overlay` 窗口。
- 从 macOS `Info.plist` 移除麦克风与语音识别权限说明。
- 从 macOS entitlements 移除 `com.apple.security.device.audio-input`。
- `src/main.tsx` 只对实际存在的 `hotspot` 窗口应用透明窗口样式。

涉及文件:

- `src-tauri/capabilities/default.json`
- `src-tauri/Info.plist`
- `src-tauri/Entitlements.plist`
- `src/main.tsx`

## 关键决策

### 不照搬旧路由接管

AiMaMi 旧包里有 Codex router、模型 provider、passthrough、本地 `/codex/router/v1` 代理等能力。这类功能会改写 Codex 配置、影响请求路径，安全边界和可解释性都更重。

小哆CC当前选择:

- 保留官方 OpenAI / ChatGPT 通道。
- 仅允许用户显式配置本地代理。
- 不默认写入本地路由接管配置。

### 不照搬第三方供应商链接

旧包中识别到多个第三方供应商余额接口和供应商名称。小哆CC当前安全目标是只连 OpenAI / ChatGPT 官方域名，除用户显式代理外不引入第三方出站目标。

### 不半成品开放语音

旧包语音功能相对完整，但小哆CC当前只有部分骨架。若直接暴露入口，会产生新的“按钮可见但功能不闭环”问题。本轮先清掉发布权限残留，后续若要做语音，应作为独立里程碑补齐:

- voice sidecar 资源与打包。
- runtime command 注册。
- 权限引导。
- 前端录音入口。
- 识别结果粘贴与失败恢复。
- 单测与真机录音验证。

## 验证已完成

已通过:

- `pnpm build`
- `cargo check --manifest-path src-tauri/Cargo.toml --all-targets`
- `cargo test --manifest-path src-tauri/Cargo.toml --lib`，36 个测试通过

待本报告后继续执行:

- `pnpm release:check`
- `pnpm closure:check`
- `pnpm tauri build --bundles app --no-sign`

## 剩余风险与后续

仍需真机确认:

- 维护工具页“功能对齐检查”视觉与打开路径按钮是否符合预期。
- 添加账号弹窗四个动作是否全链路符合预期。
- 双账号真实自动切换。
- 真实过期令牌静默刷新。

公开发布仍需:

- Updater endpoint。
- Updater pubkey。
- macOS 签名与公证。

可选后续里程碑:

- 语音输入独立开发。
- Codex 路由接管作为高风险高级模式重新设计，默认关闭，并提供一键回滚和安全审计。
