# 小哆CC 本地交付打包闭环总结

## 本轮请求

继续完成开发，把当前已经通过自检的应用推进到更接近“可交付”的状态。

## 本轮改动

1. 新增本地交付打包脚本：

```bash
scripts/package_local_release.mjs
```

2. 新增 package 命令：

```bash
pnpm release:local:package
```

3. 脚本执行内容：
   - 先运行 `pnpm self:check`。
   - 再运行 `pnpm tauri build --bundles app --no-sign`。
   - 复制 `.app` 与 CLI 二进制到独立交付目录。
   - 复制 `RELEASE.md` 与 `docs/` 验收文档。
   - 生成 `manifest.json`。
   - 生成交付包内 `README.md`。
   - 记录 CLI 二进制 SHA256。
   - 明确标注本地包未签名、updater 未配置、仍需人工真机验证。

## 生成产物

交付目录：

```text
release-local/小哆CC-1.0.0-macos-local
```

包含：

```text
小哆CC.app
xiaoduo-cc
manifest.json
README.md
RELEASE.md
docs/
```

产物大小：

```text
release-local/小哆CC-1.0.0-macos-local      35M
release-local/小哆CC-1.0.0-macos-local/小哆CC.app  18M
release-local/小哆CC-1.0.0-macos-local/xiaoduo-cc  17M
```

CLI 二进制 SHA256：

```text
fffbe1a117176485b5d6cc5c0d25b5702034d2d399995c6595c75ed1c2228553
```

## 关键决策

1. 本轮只做本地交付包，不伪装成公开发布包
   - 当前 updater endpoint / pubkey 仍未配置。
   - 当前 `.app` 仍是 `--no-sign` 未签名包。
   - 因此脚本命名为 `release:local:package`，产物 channel 标为 `local-manual`。

2. 不跳过自检
   - 每次打包前强制跑 `pnpm self:check`。
   - 自检包含前端构建、Rust check、Rust 单测、闭环安全检查、i18n 与残留扫描。

3. 交付包内保留验收文档
   - 包内附带 `docs/内部验收_真机闭环验证手册.md`。
   - 方便后续拿到交付目录后直接按清单做 GUI / token / 双账号验证。

4. 修复脚本小问题
   - 初版 README 中“未签名”警告重复出现。
   - 已改为去重警告并缓存签名检查结果。

## 验证结果

已运行：

```bash
pnpm release:local:package
```

过程中自动完成：

- `pnpm self:check` 通过。
- `pnpm build` 通过。
- `cargo check --manifest-path src-tauri/Cargo.toml --all-targets` 通过。
- Rust 单测通过：51 passed。
- `pnpm closure:check` 通过。
- `daemon-preview` 确认只读安全：不切换账号、不刷新额度。
- `pnpm tauri build --bundles app --no-sign` 通过。
- 本地交付目录生成成功。

最终又单独运行：

```bash
pnpm self:check
```

结果通过。

## 仍需人工确认

这些仍是外部环境或真实账号门槛，代码无法完全自证：

1. GUI 真机目测。
2. 真实过期令牌静默刷新演练。
3. 双账号真实切换或受控快照演练。
4. 公开发布前配置 updater endpoint / pubkey。
5. 公开发布前完成 Apple Developer 签名与公证。

## 后续常用命令

生成本地交付包：

```bash
pnpm release:local:package
```

只跑自动门禁：

```bash
pnpm self:check
```

公开发布严格门禁：

```bash
pnpm release:check:strict
```

当前严格门禁预期会因 updater / 签名未配置而失败，这是正确的公开发布保护。
