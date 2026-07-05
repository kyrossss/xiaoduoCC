# 页面状态与错误反馈闭环总结

## 请求

继续推进小哆 CC 的 P1 体验闭环，重点处理页面查询失败、加载中误判为空态、以及部分按钮失败后静默无反馈的问题。

## 本轮改动

### 1. 新增通用页面状态组件

- `src/components/ui/page-state.tsx`
  - `PageErrorBanner`：页面级错误横幅，支持重试按钮。
  - `PageListSkeleton`：列表加载骨架。
  - `SettingsSkeleton`：设置项加载骨架。

### 2. Sessions 页面补状态闭环

- `src/components/sessions/sessions-page.tsx`
  - 最近会话加载失败时显示页面级错误横幅。
  - 最近会话加载中显示列表骨架，不再只显示“loading”文本。
  - 打开会话文件/目录失败时显示真实错误 toast。

### 3. MCP 页面补状态闭环

- `src/components/mcp/mcp-page.tsx`
  - MCP 列表加载失败时显示页面级错误横幅。
  - MCP 列表加载中显示列表骨架。
  - 打开配置文件失败时显示真实错误 toast。
  - 保留上一轮已补的启停、删除、保存失败 toast。

### 4. Skills 页面补状态闭环

- `src/components/skills/skills-page.tsx`
  - 已安装 Skills 加载失败显示错误横幅。
  - 备份列表加载失败显示错误横幅。
  - 已安装列表和备份列表加载中显示骨架。
  - 打开 Skills 目录/备份目录失败时显示真实错误 toast。

### 5. Settings 页面补状态闭环

- `src/components/settings/settings-page.tsx`
  - 运行状态加载失败时显示页面级错误横幅。
  - 模式切换区域加载中显示设置骨架。
  - 关闭自动切换失败时恢复本地乐观状态，并显示真实错误 toast。
  - 保存自动切换阈值/开启自动切换失败时显示真实错误 toast。
  - Hotspot 开关失败时显示真实错误 toast。

## 关键决策

- 页面级失败使用横幅，按钮级失败使用 toast；两者各司其职，避免用户错过关键状态。
- 加载中优先用骨架，不把“未加载完成”误渲染成“没有数据”。
- 不新增复杂配置项，不改变页面信息架构，只补反馈闭环。

## 验证

- `pnpm build`：通过。
- `cargo test --manifest-path src-tauri/Cargo.toml -- --nocapture`：通过，49 passed。
- `pnpm release:check`：通过。
  - 前端构建通过。
  - Rust check 通过。
  - Rust 单测通过。

## 仍未解决 / 后续建议

- Overview 页已经有部分错误提示，但多个并行查询仍可进一步整理为统一横幅组。
- Maintenance / Custom Instructions 页面已经有操作失败 toast，但查询加载骨架还可以继续补。
- 前端仍无自动化测试与 CI，这是下一轮最值得做的发布工程项。
- 自动更新 endpoint/pubkey 和 macOS 签名/公证仍依赖外部发布基建。

## 相关路径

- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/ui/page-state.tsx`
- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/sessions/sessions-page.tsx`
- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/mcp/mcp-page.tsx`
- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/skills/skills-page.tsx`
- `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/settings/settings-page.tsx`
