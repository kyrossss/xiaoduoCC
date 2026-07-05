# 小哆CC · 接入真实额度数据 开发汇总

日期:2026-07-02
类型:技术开发(功能实现)

## 请求

让总览页的签名 UI ——「限流仪表(5 小时 / 每周窗口)」——从占位变为**真实数据驱动**。此前 `cached_primary_window / secondary_window` 在代码中只被赋 `None`,仪表无数据源;抓取逻辑原在被移除的闭源 `api_client` 中,需自研补齐。

## 研究结论(机制)

- Codex CLI 通过 **`GET https://chatgpt.com/backend-api/wham/usage`**(Header `Authorization: Bearer <access_token>`)获取限流数据,约每 60s 轮询。
- 响应 `rate_limit.primary_window`(5 小时/session)、`secondary_window`(每周),字段含 `used_percent`、`resets_in_seconds`(字段名可能有变体)。
- 仅 ChatGPT/OAuth 账号有此数据;API-key 账号无 5h/周窗口概念。
- 令牌 `last_refresh` > 8 天需刷新(本次未实现,遇 401 提示重登)。
- 参考来源:openai/codex(codex-rs/backend-client)、steipete/CodexBar 文档。

## 改动(逐文件)

后端(Rust,零新依赖):
- `src-tauri/src/core/api_client.rs`:新增 `CHATGPT_USAGE_URL` 常量、`RateLimitSnapshot` 结构、`fetch_rate_limits(context, proxy)`(带 Bearer 请求 + 401/网络错处理)、`parse_rate_limit_snapshot` / `parse_window`(容错解析 `primary_window/five_hour_limit/primary`、`used_percent/usedPercent`、`resets_in_seconds/resets_at` 等,换算 remaining、resets_at)。
- `src-tauri/src/core/models.rs`:新增 `UsagePayload { primary, secondary, source, reachable, fetched_at, error }`(serde camelCase)。复用已有 `RateLimitWindow`。
- `src-tauri/src/core/repository.rs`:新增 `load_active_usage() -> CoreEnvelope<UsagePayload>`——读 `auth.json` → 有 access_token 才抓取(用 settings 里的代理配置);API-key/无凭证/抓取失败均返回带 source/error 的空 payload,不报错。
- `src-tauri/src/commands/system.rs`:新增 `#[tauri::command] load_usage`。
- `src-tauri/src/lib.rs`:`invoke_handler` 注册 `commands::system::load_usage`。

前端(TS/React):
- `src/types/index.ts`:新增 `RateLimitWindow`、`UsagePayload` 接口。
- `src/lib/api.ts`:新增 `loadUsage()`。
- `src/components/overview/overview-page.tsx`:新增 `usageQuery`(react-query),派生 `primaryWindow/secondaryWindow/usageFallbackLabel/usageSourceLabel`,纳入 `isRefreshing`/`refreshAll`;**重写 `ThresholdMeter`**——入参改为 `usedPercent/resetsAt/thresholdRemaining/fallbackLabel`,渲染真实用量填充、已用%/剩余%、重置倒计时(`formatResetLabel`)、阈值切换线;无数据时降级显示「无数据 / API Key · 无窗口 / 额度未获取 / 额度获取中」;账号来源药丸改用 `usage.source`。

## 关键决策

- **最小侵入 MVP**:用独立 `load_usage` 命令直接返回实时窗口给前端,**不改** registry/quota_store/AppStatusPayload 的持久化链路,降低无法联调下的风险。持久化与自动切换消费真实额度留作后续增量。
- **零新依赖**:复用现有 reqwest;不引入额外 crate。
- **优雅降级优先**:任何失败都返回可渲染的 payload,保证 UI 永不崩。
- **安全**:请求由 Rust 后端发起(不受 WebView CSP 限制),新增出站主机 `chatgpt.com` 为官方端点、仅携带用户自有 token,符合「只连 OpenAI」原则。

## 验证

- `node_modules/.bin/tsc`:**通过(exit 0)**,前端类型正确。
- 静态一致性核对:Rust `UsagePayload`/`RateLimitWindow` 字段 ↔ TS camelCase 全部对齐;所有 wiring 引用(fetch 函数、repo 方法、command、注册、api 方法、query、仪表绑定)齐备。
- **cargo check / pnpm build 未在开发沙箱运行**:该环境无 Rust 工具链,且 node_modules 为 macOS 安装、缺 arm64-linux 原生二进制(rollup/esbuild)——属环境限制,非代码问题。Rust 已逐行核对类型/借用。

## 未解决风险

- `wham/usage` 精确 JSON 字段名基于研究文档;真机若不符,仪表显示「无数据」,需按真实返回微调 `parse_window`。
- 令牌过期(>8 天)自动刷新未实现;遇 401 提示重登。
- 未持久化额度到 quota_store/registry;自动切换尚未基于实时额度触发。

## 后续命令与路径

在 Mac 上确认:
```bash
cd "/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc"
cargo check --manifest-path src-tauri/Cargo.toml
pnpm build
pnpm tauri dev   # 登录 ChatGPT 账号后,仪表应显示真实 5h/周用量
```
关键文件:
- `src-tauri/src/core/api_client.rs`、`repository.rs`、`models.rs`
- `src-tauri/src/commands/system.rs`、`lib.rs`
- `src/components/overview/overview-page.tsx`、`src/lib/api.ts`、`src/types/index.ts`
