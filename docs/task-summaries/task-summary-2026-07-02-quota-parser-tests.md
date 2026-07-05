# 小哆CC · 真实额度解析测试开发汇总

日期: 2026-07-02 12:09 CST
类型: 技术开发 / 测试补强

## 请求

用户要求继续开发。上一轮已经补齐 Rust 工具链并通过后端编译检查,本轮继续增强真实额度数据接入的可靠性。

## 本次改动

- 修改 `src-tauri/src/core/api_client.rs`。
- 新增 `#[cfg(test)]` 测试模块,覆盖 `parse_rate_limit_snapshot` / `parse_window` 的关键行为:
  - 标准嵌套响应: `rate_limit.primary_window` / `secondary_window`。
  - 平铺响应与别名字段: `five_hour_limit` / `weekly_limit`。
  - snake_case 与 camelCase 字段: `used_percent` / `usedPercent`, `window_minutes` / `windowMinutes`, `resets_in_seconds` / `resetsInSeconds`。
  - 百分比边界裁剪: 小于 0 归 0,大于 100 归 100。
  - 缺少 `used_percent` 的窗口会被忽略,让 UI 进入无数据降级。

## 关键决策

- 只补测试,不改运行时代码,因为现有实现已经通过 `cargo check`。
- 测试直接放在 `api_client.rs` 内部模块中,可以访问私有解析函数,避免为了测试扩大公开 API。
- 不运行全仓 `cargo fmt`,因为项目已有多个无关 Rust 文件存在历史格式差异;本轮仅用 `rustfmt --check src-tauri/src/core/api_client.rs` 验证被修改文件。

## 验证

通过:

```bash
cd "/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc"
. "$HOME/.cargo/env"
cargo test --manifest-path src-tauri/Cargo.toml --lib core::api_client::tests
cargo check --manifest-path src-tauri/Cargo.toml --all-targets
cargo test --manifest-path src-tauri/Cargo.toml --lib
rustfmt --check src-tauri/src/core/api_client.rs
pnpm exec tsc --noEmit
pnpm build
```

结果:

- 新增额度解析测试: 3 passed。
- 后端 lib 单测: 10 passed。
- 后端 all-targets 检查: 通过。
- 前端类型检查: 通过。
- 前端生产构建: 通过。
- 被修改文件格式检查: 通过。

## 未解决风险

- 仍未在 Tauri 桌面运行态用真实 ChatGPT 登录账号验证 `wham/usage` 的实际响应。
- `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check` 全仓仍会受既有格式差异影响。
- 自动刷新过期 OAuth token 尚未实现;过期时仍依赖 UI 降级提示用户重登。

## 后续命令与路径

运行态验证:

```bash
cd "/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc"
. "$HOME/.cargo/env"
pnpm tauri dev
```

关键文件:

- `src-tauri/src/core/api_client.rs`
- `src-tauri/src/core/repository.rs`
- `src/components/overview/overview-page.tsx`

