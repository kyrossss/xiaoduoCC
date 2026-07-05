# 小哆CC 闭环工具与发布手册补齐报告

## 本轮请求

基于闭环审核结论继续收尾。核心代码已完成,本轮目标不是继续堆功能,而是把剩余"验证 + 基建"工作做成可执行、可复查的工具和手册。

## 已完成

- 新增安全闭环检查脚本:
  - `scripts/closure_check.mjs`
  - `pnpm closure:check`
  - 检查 release 二进制、macOS `.app`、updater 配置、真实 Codex auth 文件形状、`daemon-preview` 安全性。
  - 明确保证预览不执行切换、不刷新额度,避免误动真实 `auth.json`。

- 新增内部真机验收手册:
  - `docs/内部验收_真机闭环验证手册.md`
  - 覆盖 GUI 目测、真实令牌过期到静默刷新、双账号真实切换或受控快照演练。
  - 写明备份、预期结果、失败判定和恢复方式。

- 新增公开发布模板:
  - `docs/公开发布_更新签名公证模板.md`
  - 覆盖 Tauri updater endpoint/pubkey、macOS 签名、公证、严格发布门禁。

- 更新发布说明:
  - `RELEASE.md`
  - 修正旧描述:OAuth 过期现在会先尝试静默刷新,失败后才要求 Codex 重新登录。

- 更新脚本入口:
  - `package.json`
  - 新增 `closure:check`。

## 关键决策

- `closure:check` 只做安全预检和只读/预览检查,不自动执行 `daemon-run-once`。
- 真实 token 失效验证和双账号切换仍放在人工手册中执行,因为它们会触碰真实登录状态或重启 Codex。
- 自用闭环和公开发布闭环继续分开:自用允许未签名 `.app` 和未配置 updater;公开发布必须走 strict 门禁。

## 验证

已通过:

```bash
pnpm closure:check
pnpm release:check
```

`closure:check` 结果:

- release binary 存在。
- macOS `.app` 存在。
- Codex `auth.json` 存在。
- `daemon-preview` 安全:不执行切换、不刷新额度。
- 预期警告:未签名、updater endpoint/pubkey 未配置。

`release:check` 结果:

- 前端构建通过。
- Rust check 通过。
- Rust 单测 27 passed。
- 预期警告:updater endpoint/pubkey 为空。

## 未完成/仍需人工

- GUI 真机目测仍需按手册执行。
- 真实令牌过期到静默刷新仍需在真实过期或受控失效场景验证。
- 双账号真实切换仍需第二账号或受控快照演练。
- 公开发布仍需 updater 服务器、公钥、Apple Developer 签名与公证。

## 关键路径

- 安全闭环检查: `scripts/closure_check.mjs`
- 内部验收手册: `docs/内部验收_真机闭环验证手册.md`
- 公开发布模板: `docs/公开发布_更新签名公证模板.md`
- 发布说明: `RELEASE.md`
- 脚本入口: `package.json`
