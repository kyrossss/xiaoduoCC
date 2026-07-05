# 小哆CC 按钮复核与添加账号闭环修复

## 本轮请求

用户反馈"点击 添加账号 根本就不行",要求把所有按键功能好好复核。

## 结论

问题属实。原来的"添加账号"并没有真正执行添加账号流程,只是跳转到设置页;而设置页没有账号添加/导入区域,所以用户点击后会感觉完全无效。空态里的"从 Codex 导入"也只是刷新总览数据,文案和行为不一致。

本轮已把账号入口改成真实可执行的本地账号管理流程:

1. 打开 Codex 登录。
2. 同步当前 `~/.codex/auth.json` 到小哆CC账号池。
3. 重建/打开本地账号池目录。

## 代码改动

### 后端

- `src-tauri/src/core/models.rs`
  - 新增 `ImportCurrentAccountPayload`。
- `src-tauri/src/core/repository.rs`
  - 新增 `import_current_account()`。
  - 行为:读取当前 Codex `auth.json`,写入账号快照,更新 `registry.json`,不切换账号、不重启 Codex。
  - 新增单测 `import_current_account_syncs_auth_into_registry`。
- `src-tauri/src/commands/system.rs`
  - 新增 Tauri 命令 `import_current_account`。
  - 新增 Tauri 命令 `launch_codex`。
- `src-tauri/src/lib.rs`
  - 注册上述两个命令。

### 前端

- `src/types/index.ts`
  - 新增 `ImportCurrentAccountPayload` 类型。
- `src/lib/api.ts`
  - 新增 `api.importCurrentAccount()`。
  - 新增 `api.launchCodex()`。
- `src/components/overview/overview-page.tsx`
  - 顶部"添加账号"改为打开账号管理弹窗,不再跳空的设置页。
  - 空态"添加账号"打开同一弹窗。
  - 空态"从 Codex 导入"改为真实调用 `import_current_account`。
  - 账号条"管理"改为打开账号管理弹窗。
  - 新增 `AccountManagerDialog`,包含:
    - 打开 Codex
    - 同步当前 Codex 登录
    - 打开账号目录
    - 重建账号池
  - 每个动作都加了成功/失败 toast。
- `src/locales/zh.json`
- `src/locales/en.json`
  - 补齐账号管理弹窗和导入流程文案。

## 按钮复核结果

已重点复核这些页面的可点入口:

- 总览页:
  - 添加账号:已从"跳设置页"修成账号管理弹窗。
  - 从 Codex 导入:已从"刷新数据"修成真实导入当前 Codex 登录。
  - 管理账号:已打开账号管理弹窗。
  - 刷新额度:仍为刷新总览/额度链路。
  - 阈值/策略/管理中转/近期会话:属于合理导航,分别进入设置或维护页。
- 设置页:
  - 主题/语言/强调色/热力图色:本地状态更新。
  - 自动切换:打开阈值弹窗或关闭后台服务。
  - 代理配置:打开代理弹窗,可检测/测试/保存。
  - 检查更新:调用现有更新检查链路。
- 维护页:
  - 诊断/清理/重建/重启:均接到真实后端命令,重启有确认。
- MCP / Skills / 自定义指令:
  - 新增、刷新、编辑、删除、导入、恢复、预览、应用等入口均有对应 mutation 或弹窗流程。

本轮没有把"近期会话点击跳维护页"改成打开具体会话,因为当前项目没有会话详情页;这是合理导航,不是空按钮。

## 验证

已通过:

```bash
pnpm build
cargo check --manifest-path src-tauri/Cargo.toml --all-targets
cargo test --manifest-path src-tauri/Cargo.toml --lib
pnpm release:check
pnpm closure:check
pnpm tauri build --bundles app --no-sign
```

结果:

- 前端构建通过。
- Rust 全目标检查通过。
- Rust 单测:36 passed。
- release check 通过。
- closure check 通过。
- 本地未签名 app 已重新生成:
  - `src-tauri/target/release/bundle/macos/小哆CC.app`

## 仍需真机点击验证

请在新版 app 里点:

1. 总览页"添加账号"。
2. 弹窗里"打开 Codex"。
3. 在 Codex 登录后回到小哆CC点"同步当前登录"。
4. 看 toast 是否提示账号已同步,总览账号数是否刷新。
5. 点"打开账号目录"和"重建账号池"确认反馈正常。

## 风险与说明

- 小哆CC 不直接嵌入 OpenAI 网页登录,避免引入凭据采集风险;正确路径是让 Codex 自己完成登录,小哆CC 只读取本机 `auth.json` 并保存本地快照。
- 双账号自动切换仍需要第二个真实账号或受控快照演练;本轮解决的是"添加/同步账号入口不可用"。
- 公开发布仍受签名、公证、更新服务器配置限制;本地 app 可用。
