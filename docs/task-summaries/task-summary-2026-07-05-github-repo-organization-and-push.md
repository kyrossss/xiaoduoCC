# 小哆CC GitHub 仓库整理与推送总结

## 本轮请求

将本地小哆CC项目整理后推送到 GitHub 仓库：

```text
https://github.com/kyrossss/xiaoduoCC
```

## 整理动作

1. 初始化 Git 仓库
   - 本地目录此前不是 Git 仓库。
   - 已初始化 `main` 分支。
   - 已配置远程仓库 `origin` 指向 `https://github.com/kyrossss/xiaoduoCC.git`。

2. 归档根目录开发记录
   - 将 `task-summary-*.md` 移入 `docs/task-summaries/`。
   - 将 `task-plan-*.md` 移入 `docs/plans/`。
   - 将 `task-report-*.md` 移入 `docs/reports/`。
   - 将商业化、授权码、AiMaMi 对齐技术文档移入 `docs/design/`。

3. 补充文档索引
   - 新增 `docs/README.md`，说明验收、发布、设计、计划、报告与过程记录的位置。
   - 更新 `docs/内部验收_真机闭环验证手册.md` 中已移动的 GUI 检查清单路径。

4. 补齐忽略规则
   - 排除本机依赖、构建产物、Rust target、本地交付包、工具链缓存与本机 agent 缓存。
   - 重点排除：
     - `node_modules/`
     - `dist/`
     - `src-tauri/target/`
     - `src-tauri/gen/schemas/`
     - `release-local/`
     - `.tooling/`
     - `.agents/`

5. 修正发布文档
   - `RELEASE.md` 中本地交付命令改为：

```bash
pnpm release:local:package
```

## 安全检查

已做提交前扫描：

- GitHub CLI 已登录 `kyrossss`，具备 repo 权限。
- 目标仓库存在，且无已配置默认分支，适合首次推送。
- 未发现真实 GitHub token、OpenAI key、私钥内容。
- 命中的 `access_token` / `refresh_token` 为 Rust 单测中的假值。
- 命中的 `OPENAI_API_KEY` 为代码中使用的环境变量名，不是密钥值。

## 验证

已运行：

```bash
pnpm self:check
```

结果：

- JSON 配置与 locale 解析通过。
- 中英文翻译 key 对齐通过。
- 静态 i18n 引用检查通过。
- 发布相关代码无 `TODO` / `FIXME` / `todo!()` / `unimplemented!()` / `recharts` / `QuotaHistoryPayload` 残留。
- `pnpm build` 通过。
- `cargo check --manifest-path src-tauri/Cargo.toml --all-targets` 通过。
- Rust 单测通过：51 passed。
- `pnpm closure:check` 通过。
- `daemon-preview` 确认只读安全：不执行切换、不刷新额度。

## 仍需注意

公开发布仍未完成以下外部基建：

- updater endpoint
- updater pubkey
- Apple Developer 签名
- notarization

这些未作为本次仓库推送阻塞项，因为当前目标是源码与本地交付链路入仓。
