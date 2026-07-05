# 小哆CC字体自托管与品牌残留清理总结

## 请求

- 把 Space Grotesk、Inter、JetBrains Mono 三套字体自托管进 `xiaoduo-cc`，并补齐 `@font-face`，避免 CSP 阻断 CDN 后静默回退系统字体。
- 清掉三处改名残留：`marketplace.json`、Cargo authors、插件作者。
- `script-src 'unsafe-eval'` 和「近期会话」真实 sessions API 暂不处理，作为后续项保留。

## 已改动

- 新增本地字体文件：
  - `src/assets/fonts/space-grotesk-latin.woff2`
  - `src/assets/fonts/inter-latin.woff2`
  - `src/assets/fonts/jetbrains-mono-latin.woff2`
- 在 `src/index.css` 顶部新增三组 `@font-face`，通过本地 `./assets/fonts/*.woff2` 加载字体。
- 更新 `.agents/plugins/marketplace.json`：
  - `aimami-plugins` 改为 `xiaoduo-cc-plugins`
  - `niu-image-gen` 改为 `xiaoduo-image-gen`
  - 插件路径改为 `./plugins/xiaoduo-image-gen`
- 更新 `src-tauri/Cargo.toml`：
  - `authors = ["borawong"]` 改为 `authors = ["Xiaoduo CC"]`
- 更新 `plugins/xiaoduo-image-gen/.codex-plugin/plugin.json`：
  - `author.name` 和 `interface.developerName` 改为 `Xiaoduo CC`

## 关键决定

- 字体使用 Latin 可变字体包；中文字符继续走系统中文字体 fallback。这样能保证英文、数字、代码和仪表数据命中设计里的三件套，同时不额外引入庞大的 CJK 字体包。
- CSP 不需要改动；现有 `font-src 'self' data:` 已允许本地字体加载。
- 未修改 `LICENSE` 中的原始版权行。全局旧作者扫描只剩这一处 `borawong`，它属于许可证归属，不是运行时品牌或插件元数据。

## 验证

- `pnpm build` 通过。
- 构建产物中已生成本地字体资产：
  - `dist/assets/space-grotesk-latin-*.woff2`
  - `dist/assets/inter-latin-*.woff2`
  - `dist/assets/jetbrains-mono-latin-*.woff2`
- 产物 CSS 中的 `@font-face` 指向 `/assets/*.woff2` 本地路径。
- 扫描 `src`、`dist`、`index.html`、`src-tauri/tauri.conf.json`，未发现 `fonts.gstatic`、`fonts.googleapis`、`https://fonts` 或 `@import` 外部字体引用。
- 扫描 `.agents`、`plugins`、`src-tauri`，未发现 `aimami`、`AiMaMi`、`CodexMate`、`codexmate`、`niu-image-gen`、`BORAWONG`、旧 Cargo authors。
- 使用项目内 Rust 工具链验证：
  - `CARGO_HOME="$PWD/.tooling/cargo" RUSTUP_HOME="$PWD/.tooling/rustup" .tooling/cargo/bin/rustup run stable cargo check --manifest-path src-tauri/Cargo.toml`
  - 结果通过。

## 后续风险与建议

- `src-tauri/tauri.conf.json` 仍保留 `script-src 'unsafe-eval'`，后续可以在依赖确认后评估收紧。
- 「近期会话」仍是 UI 预览数据，后续需要接真实 sessions API。
- 若进入正式分发阶段，建议单独整理第三方字体和上游项目的 LICENSE/NOTICE 归属说明。

## 常用路径

- 主 CSS：`src/index.css`
- 字体目录：`src/assets/fonts`
- 插件市场：`.agents/plugins/marketplace.json`
- Tauri Cargo 配置：`src-tauri/Cargo.toml`
- 图片插件元数据：`plugins/xiaoduo-image-gen/.codex-plugin/plugin.json`
