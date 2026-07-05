# 2026-07-05 额度历史与可视化闭环开发总结

## 本轮请求

- 承接 `task-report-2026-07-04-完整度审核与可视化提升方案.md`。
- 继续把已发现的可视化缺口落到真实代码里：接通 `quota-history.jsonl`，复用现有 SVG 图表组件，让总览、维护、MCP 页面更图像化、更轻便。
- 同时清理无用依赖和容易误导后续维护的重复类型。

## 已完成改动

### 1. 额度历史链路真实接通

- 新增 `src-tauri/src/core/quota_history.rs`：
  - 成功刷新真实额度后追加写入 `quota-history.jsonl`。
  - 按账号读取最近 7 天历史。
  - 自动保留最近 2000 行，避免历史文件无限增长。
  - 遇到损坏 JSONL 行会跳过并记录 warning，不会整体读取失败。
- 更新 `src-tauri/src/core/mod.rs`、`src-tauri/src/core/models.rs`、`src-tauri/src/core/repository.rs`：
  - `UsagePayload` 增加 `history` 字段。
  - `load_active_usage()` 成功刷新后会写入历史，再把当前账号最近历史返回给前端。
  - 本地无凭证、API key、失败等分支统一返回空历史数组，保证前端结构稳定。

### 2. 总览页接入真实趋势图

- 更新 `src/components/overview/overview-page.tsx`：
  - 使用现有 `LineChart` 显示 5 小时额度与每周额度趋势。
  - 使用现有 `DonutChart` 显示账号池健康占比。
  - 图表使用 v10 语义色：jade/cyan/gold/cinnabar/muted。
- 更新 `src/locales/zh.json`、`src/locales/en.json`：
  - 补齐额度趋势、账号健康占比相关中英文文案。

### 3. 维护页与 MCP 页补轻量图像化总览

- 更新 `src/components/maintenance/maintenance-page.tsx`：
  - 在 AiMaMi 功能对齐检查区增加状态环图。
  - 展示“已对齐/需处理/需验证/未启用”计数，保留原有逐项清单和打开路径按钮。
- 更新 `src/components/mcp/mcp-page.tsx`：
  - 增加 MCP 启用占比环图。
  - 增加 stdio/HTTP/SSE/unknown 协议分布环图。
  - 保留原有服务数、启用数、配置文件复制/打开能力。
- 更新 `src/locales/zh.json`、`src/locales/en.json`：
  - 补齐维护页和 MCP 页新增图表文案。

### 4. 清理无用依赖和重复类型

- 删除未被业务使用的 `src/components/ui/chart.tsx`。
- 移除 `recharts` 依赖，更新 `package.json` 与 `pnpm-lock.yaml`。
- 清理 `src/types/index.ts` 中旧的 `QuotaHistoryPoint` / `QuotaHistoryPayload` 残留，只保留与真实后端一致的 `capturedAt` 结构。

## 关键决策

- 没有新造图表库，直接复用项目已有 `src/components/ui/svg-charts.tsx`。
- 额度历史只在真实 API 刷新成功后写入，避免把失败态或空数据污染趋势。
- 历史数据按账号隔离读取，避免多账号曲线混在一起。
- MCP/维护页只加小型概览，不重做信息架构，保持软件轻便。
- `recharts` 没有业务引用，删除比保留更干净。

## 已验证

- `python3 -m json.tool src/locales/zh.json`
- `python3 -m json.tool src/locales/en.json`
- `pnpm build`：通过。
- `cargo test --manifest-path src-tauri/Cargo.toml -- --nocapture`：51 个测试全部通过。
- `pnpm release:check`：通过。

发布检查仍提示：

- Updater endpoints 为空。
- Updater pubkey 为空。

这是公开分发前需要配置的基础设施项，本地个人使用不受影响。

## 残留风险

- 额度趋势需要真实刷新两次以上才会出现折线；第一次刷新只会显示空态提示。
- MCP/维护页图表已通过构建验证，但还未在真实 Tauri 窗口里做人工目测。
- 公开发布仍需要 updater endpoint/pubkey、macOS 签名与公证。
- 主入口 JS chunk 仍有 Vite 大包 warning，目前不影响运行，可后续做代码分包。

## 相关路径

- 额度历史后端：`src-tauri/src/core/quota_history.rs`
- 额度 payload：`src-tauri/src/core/models.rs`
- 额度刷新/历史写入入口：`src-tauri/src/core/repository.rs`
- 总览页：`src/components/overview/overview-page.tsx`
- 维护页：`src/components/maintenance/maintenance-page.tsx`
- MCP 页：`src/components/mcp/mcp-page.tsx`
- 图表组件：`src/components/ui/svg-charts.tsx`
- 前端类型：`src/types/index.ts`
- 文案：`src/locales/zh.json`、`src/locales/en.json`

## 后续建议命令

```bash
pnpm tauri dev
```

在真实窗口里目测总览趋势、维护状态环图和 MCP 协议分布。

```bash
cargo run --manifest-path src-tauri/Cargo.toml -- usage-refresh
```

刷新真实额度两次以上后，总览页额度趋势会从空态变为折线。

```bash
pnpm release:mac:local
```

生成本地未签名 macOS app 包。
