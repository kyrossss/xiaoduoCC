# 小哆 CC 开发深化总结：会话预览与发布闭环复核

日期：2026-07-04

## 本轮请求

用户要求继续开发、继续深化小哆 CC，并保持闭环测试、推理、验证、完善、优化的节奏。当前项目目标仍然是把小哆 CC 推到内部可用、接近可发布状态。

## 本轮完成内容

### 1. 会话页从“列表”深化为“可读预览”

在已有近期会话列表基础上，新增了只读会话详情预览能力：

- 会话行标题可点击打开预览。
- 每条会话增加“预览”入口。
- 预览弹窗展示：
  - 会话标题；
  - 更新时间、文件大小、工作目录；
  - user / assistant / system / tool 等角色标签；
  - 对应 JSONL 行号；
  - 经过清理后的消息片段；
  - 打开原始会话文件、复制路径。

这让“近期会话”不再只是路径索引，而是能直接帮助用户判断某个会话里发生了什么。

### 2. 后端新增安全的会话详情读取

新增后端能力：

- `SessionPreviewEntry`
- `SessionDetailPayload`
- `sessions::load_session_detail(...)`
- Tauri 命令 `load_session_detail`
- 前端 API `api.loadSessionDetail(path)`

实现重点：

- 只读，不写入、不修改、不删除任何会话文件。
- 只读取 Codex sessions 目录内的文件。
- 使用 canonical path 校验，拒绝目录外路径。
- 限制读取字节数和预览条数，避免超大文件拖垮页面。
- 自动跳过空行、坏 JSON、注入上下文类噪音内容。

### 3. 前端类型与中英文本补齐

同步补齐：

- TypeScript 类型定义；
- API 封装；
- 中文 i18n；
- 英文 i18n；
- 会话预览加载态、空态、失败态、截断提示。

## 涉及文件

- `src-tauri/src/core/models.rs`
- `src-tauri/src/core/sessions.rs`
- `src-tauri/src/commands/sessions.rs`
- `src-tauri/src/lib.rs`
- `src/types/index.ts`
- `src/lib/api.ts`
- `src/components/sessions/sessions-page.tsx`
- `src/locales/zh.json`
- `src/locales/en.json`

## 关键决策

1. 会话预览先做“只读轻量预览”，不做全文编辑、不做删除、不做重命名，避免破坏 Codex 原始记录。
2. 路径安全优先：前端传入的 path 必须在后端重新 canonicalize 并确认位于 sessions 根目录内。
3. 预览内容做上限保护：只读文件头部、只取有限条消息，保证旧机器和大体积会话也能稳定打开。
4. 继续保持去第三方、零遥测、官方域名边界，不为会话页新增任何网络依赖。

## 验证结果

已完成并通过：

- `pnpm build`
- `cargo check --manifest-path src-tauri/Cargo.toml --all-targets`
- `cargo test --manifest-path src-tauri/Cargo.toml --lib`
  - 结果：39 个测试通过。
  - 新增覆盖：
    - 正常会话详情解析；
    - 目录外路径拒绝。
- `pnpm release:check`
- `pnpm closure:check`
- `pnpm tauri build --bundles app --no-sign`

已重新生成本地 app：

- `src-tauri/target/release/bundle/macos/小哆CC.app`

打包产物中已包含验收与发布相关文档：

- `src-tauri/target/release/bundle/macos/小哆CC.app/Contents/Resources/_up_/RELEASE.md`
- `src-tauri/target/release/bundle/macos/小哆CC.app/Contents/Resources/_up_/docs/内部验收_真机闭环验证手册.md`

## 安全复核

源码层已复核以下项没有残留命中：

- `tauri-plugin-shell`
- `shell:allow-open`
- `@tauri-apps/plugin-shell`

注意：`src-tauri/target/` 构建产物目录中可能仍存在历史字符串残留，不代表源码权限回退。后续审计应以源码路径为准，或先清理 target 后再全盘扫描。

## 尚未闭环的真实环境项

这些不是代码阻塞项，仍需在用户 Mac 上做真机验证：

1. GUI 全流程目测：
   - 总览页；
   - 账号页；
   - 会话页预览；
   - 设置页；
   - 维护页；
   - 顶部命令与帮助入口。
2. 双账号真实自动切换：
   - 需要第二个真实账号，或安全演练快照。
3. OAuth 真实过期后的静默刷新：
   - 代码路径已完成，但需要真实过期场景验证。
4. 公开发布基建：
   - updater endpoint；
   - updater pubkey；
   - Apple Developer 签名；
   - macOS 公证。

## 后续建议

优先级建议：

1. 先在真机打开新构建的 `.app`，重点验会话预览、账号管理、刷新额度、自动切换状态。
2. 有第二账号后跑一次真实切换闭环，这是核心卖点最后的实机证明。
3. 若准备公开分发，再补 updater 与签名公证；自用场景可以暂缓。
4. 如果会话页还要继续深化，下一步可做“会话详情页 + 按角色过滤 + 复制单条消息”，但当前轻量预览已经足够支撑内部可用闭环。

