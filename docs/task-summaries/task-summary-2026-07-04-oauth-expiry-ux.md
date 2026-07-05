# 小哆CC开发总结：登录过期体验与发布验证

## 请求

用户要求在小哆CC项目内继续闭环测试、推理、验证、完善和优化，并询问还有哪些地方需要修改优化。本轮选择优先处理发布前低风险高价值项：ChatGPT/Codex 登录令牌过期时的界面提示。

## 改动与分析

- 在 `src/components/overview/overview-page.tsx` 中新增登录过期识别逻辑。
  - 识别后端已有错误语义：`access token expired`、`unauthorized`、`re-login`、`401`、`403`。
  - 同时检查概览状态中的 `usageLastError` 和实时额度接口返回的 `usage.error`，避免其中一边的过期信号被泛化网络错误盖住。
- 优化总览页 API 错误横幅。
  - 登录过期时标题显示为 `Codex 登录已过期`。
  - 文案明确提示用户在 Codex 中重新登录，然后回到小哆CC刷新额度。
  - 按钮从原来的 `代理` 改为 `刷新`，避免把认证问题误导成代理配置问题。
  - 横幅说明改为可换行，避免长中文提示被截断。
- 优化限流窗口空数据标签。
  - 登录过期时显示 `登录已过期`，不再笼统显示 `额度未获取`。
- 修正前端类型。
  - `src/types/index.ts` 中 `UsageSource` 补上后端真实返回的 `apikey`。
  - `UsagePayload.source` 从宽泛 `string` 收紧为 `UsageSource`。

## 关键决策

- 未改 Rust 后端协议。本轮直接复用后端已有错误字符串，减少联动面，避免影响已经跑通的额度刷新、daemon preview 和发布检查链路。
- 未运行真实切换命令 `daemon-run-once`。只使用安全预览路径，避免写入 `~/.codex/auth.json` 或重启 Codex。
- 本轮继续保持本地手动发布可用状态；严格公开发布仍需 updater endpoint、pubkey 和代码签名。

## 验证

已完成：

- `pnpm exec tsc --noEmit`：通过。
- `pnpm build`：通过。仅保留 Vite 关于 Tauri API 动态/静态导入分包的既有提示。
- `pnpm release:check`：通过。
  - 前端构建通过。
  - Rust `cargo check --all-targets` 通过。
  - Rust 单测通过：20 passed。
  - 仍提示 updater endpoint/pubkey 为空，这是当前本地手动发布预期状态。
- `pnpm tauri build --bundles app --no-sign`：通过。
  - 已重新生成本地 macOS 应用包。
- `plutil -lint src-tauri/target/release/bundle/macos/小哆CC.app/Contents/Info.plist`：通过。
- `src-tauri/target/release/xiaoduo-cc daemon-preview`：安全预览通过。
  - `execution.attempted=false`
  - `switched=false`
  - 未执行账号切换。

## 当前产物

- 本地应用包：
  - `src-tauri/target/release/bundle/macos/小哆CC.app`
- 主要改动文件：
  - `src/components/overview/overview-page.tsx`
  - `src/types/index.ts`

## 未解决风险与后续

- 严格公开发布仍未闭环：
  - updater endpoints 为空。
  - updater pubkey 为空。
  - `.app` 未代码签名。
- 真正的多账号自动切换仍需要至少两个真实账号或安全演练快照才能完整实测。
- 后台 LaunchAgent 当前在本机预览状态中显示 `notInstalled`，如果要实现 GUI 不打开也自动切换，需要继续做后台安装/启停/状态恢复的真机闭环。
- 登录过期当前是 UI 识别后端错误字符串；未来可以进一步把后端错误升级为结构化 `usageErrorCode`，让 UI 不依赖字符串匹配。

## 常用后续命令

```bash
pnpm release:check
pnpm tauri build --bundles app --no-sign
pnpm release:check:strict
src-tauri/target/release/xiaoduo-cc daemon-preview
```

