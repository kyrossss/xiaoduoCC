# 小哆CC OAuth 静默刷新闭环报告

## 本轮请求

继续闭环开发小哆CC，优先补齐上轮进度审核里建议的独立增强项：ChatGPT/Codex OAuth `access_token` 过期后，利用 `refresh_token` 静默刷新，减少后台额度刷新和自动切换长期运行时对手动重登的依赖。

## 改动范围

- `src-tauri/src/core/api_client.rs`
  - 新增 OAuth refresh token 调用：`https://auth.openai.com/oauth/token`。
  - 使用 Codex 登录客户端 ID：`app_EMoamEEZ73f0CkXaXp7hrann`。
  - 支持 `CODEX_REFRESH_TOKEN_URL_OVERRIDE`，便于测试或临时诊断。
  - 将 `wham/usage` 的 401/403 从普通字符串错误升级为结构化 `AuthExpired`，让上层只在明确登录过期时触发刷新。
  - OAuth refresh 响应兼容 `snake_case` 和 `camelCase` 字段。

- `src-tauri/src/core/auth.rs`
  - 新增 `persist_oauth_refresh_response()`。
  - 写入新 `access_token`，按返回内容可选更新 `id_token` / `refresh_token`。
  - 保留 `auth.json` 里的未知字段和已有可选令牌字段。
  - 写入前生成 `auth-before-token-refresh-{timestamp}.json` 备份。
  - 更新 `last_refresh`。

- `src-tauri/src/core/repository.rs`
  - `load_active_usage()` 接入“额度读取失败 → 判断登录过期 → 静默刷新 → 重新读取额度”的恢复链。
  - 刷新成功后同步 registry 快照，再把额度缓存写到刷新后的账号。
  - 增加账号一致性保护：如果刷新后解析出的账号 key 与刷新前账号不同，立即从备份恢复旧 `auth.json`，并返回需要重新登录的错误，避免额度或登录状态串号。

## 关键决策

- 只在 `wham/usage` 返回 401/403 时触发刷新，正常额度读取路径不变。
- 不在本轮新增后台调度行为；已有 daemon / GUI 刷新只是在遇到过期时多一次自愈。
- 刷新后必须二次读取 `wham/usage` 成功，才算额度刷新成功。
- 保持本地优先和最小写入：仅改 `auth.json` 的 token 字段与 `last_refresh`，并保留备份。

## 验证结果

已通过：

- `cargo fmt --manifest-path src-tauri/Cargo.toml`
- `cargo check --manifest-path src-tauri/Cargo.toml --all-targets`
- `cargo test --manifest-path src-tauri/Cargo.toml --lib`
  - 27 passed
- `pnpm build`
- `pnpm release:check`
  - 通过；仍提示 updater endpoints / pubkey 为空，这是既有外部发布配置缺口。
- `pnpm tauri build --bundles app --no-sign`
  - 已生成本地未签名 app：
  - `src-tauri/target/release/bundle/macos/小哆CC.app`
- `src-tauri/target/release/xiaoduo-cc daemon-preview`
  - 预览正常；未执行真实切换。

## 新增测试

- OAuth refresh 响应解析：
  - 支持 `access_token` / `id_token` / `refresh_token`
  - 支持 `accessToken` / `idToken` / `refreshToken`
  - 缺少 `access_token` 时明确失败

- auth 写回：
  - 写回前生成备份
  - 保留未知 root 字段和未知 token 字段
  - 保留 `account_id`
  - 当响应未返回新的 `id_token` / `refresh_token` 时保留旧值

## 未解决风险

- 没有主动跑真实 `usage-refresh` 来触发线上 token 刷新，因为这会读取真实 ChatGPT 后端，并在 token 过期时写回你的真实 `~/.codex/auth.json`。本轮只做了安全预览和发布链路验证。
- OAuth refresh endpoint 和 client id 来自本机 Codex 二进制字符串核对，代码已尽量贴近 Codex 行为，但最终仍建议在真实过期场景跑一次验证。
- 自更新仍未配置发布 endpoint / pubkey。
- macOS 签名与公证仍依赖你的 Apple Developer 账号。

## 后续建议

1. 正常打开小哆CC，点击刷新额度；如果 token 未过期，应和之前一样显示真实额度。
2. 等 Codex token 过期后，再点击刷新额度或让后台刷新触发，观察是否自动恢复。
3. 如需手动验证静默刷新，可先备份 `~/.codex/auth.json`，再在受控场景让 `access_token` 失效，运行 `usage-refresh`。
4. 准备公开分发前，补齐 updater endpoint / pubkey、Apple 签名与公证。
