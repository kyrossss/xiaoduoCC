# 小哆CC 一键自检脚本收尾总结

## 本轮请求

继续闭环完善，把已经稳定的发布检查、闭环检查和手工自查沉淀成更容易重复执行的本地自检能力，减少后续发版前靠人工记忆逐项检查的风险。

## 本轮改动

1. 新增 `scripts/self_check.mjs`
   - 解析并校验关键 JSON 文件：
     - `package.json`
     - `src-tauri/tauri.conf.json`
     - `src/locales/zh.json`
     - `src/locales/en.json`
   - 校验中英文 locale key 完全一致。
   - 静态扫描前端 `t("...")` 翻译调用，确认 key 在中英文里都存在。
   - 扫描发布相关源码和脚本残留风险词：
     - `TODO`
     - `FIXME`
     - `todo!()`
     - `unimplemented!()`
     - `recharts`
     - `QuotaHistoryPayload`
   - 串联既有门禁：
     - `pnpm release:check`
     - `pnpm closure:check`
   - 输出统一的 Passed / Warnings / Manual validation still required 总结。

2. 更新 `package.json`
   - 新增命令：

```bash
pnpm self:check
```

## 关键决策

1. 不重复造 release / closure 逻辑
   - `release_check.mjs` 已经负责版本、CSP、图标、前端构建、Rust check、Rust 单测。
   - `closure_check.mjs` 已经负责发布二进制、`.app`、auth 形态、daemon-preview 只读安全性。
   - 新脚本只做总控和补充静态检查，避免三套脚本互相漂移。

2. 快检优先
   - JSON、i18n、残留扫描先跑。
   - 若快检失败，脚本直接停，不浪费时间进入完整构建和 Rust 检查。

3. 残留扫描覆盖 Rust
   - 第一版已通过后，又补严了扫描范围。
   - 现在 `src-tauri/src` 下的 `.rs` 也会被扫到，防止 `todo!()` / `unimplemented!()` 进入发布路径。

## 验证结果

已运行两轮：

```bash
pnpm self:check
```

第二轮结果：

- JSON 配置与语言文件解析通过。
- 中英文 locale key parity 通过，共 684 个 key。
- 静态 i18n 使用检查通过。
- 发布相关代码无 `TODO` / `FIXME` / `todo!()` / `unimplemented!()` / `recharts` / `QuotaHistoryPayload` 残留。
- `pnpm release:check` 通过。
- `pnpm build` 由 `release:check` 内部执行，通过。
- `cargo check --all-targets` 由 `release:check` 内部执行，通过。
- Rust 单测通过：51 passed。
- `pnpm closure:check` 通过。
- `daemon-preview` 仍保持只读安全：不执行切换、不刷新额度。

## 仍需人工确认的门禁

这些不是代码脚本能完全自证的真实环境项：

1. GUI 真机目测
   - 手册：`docs/内部验收_真机闭环验证手册.md`

2. 真实过期令牌静默刷新演练
   - 代码路径和单测已覆盖，但真实过期态仍需真机账户验证。

3. 双账号真实切换或受控快照演练
   - 自动切换执行链已在代码和单测层闭合，但真实双账号切换仍需第二账号或安全演练快照。

4. 公开发布基础设施
   - updater endpoint
   - updater pubkey
   - Apple Developer 签名
   - notarization

当前脚本会把这些列为 manual gates，不会误报为已完成。

## 后续常用命令

本地完整自检：

```bash
pnpm self:check
```

仅发布门禁：

```bash
pnpm release:check
```

仅安全闭环门禁：

```bash
pnpm closure:check
```

公开发布严格门禁：

```bash
pnpm release:check:strict
```

严格门禁目前预期会因为 updater / 签名未配置而失败，这是正确行为。
