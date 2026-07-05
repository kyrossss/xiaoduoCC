# 小哆CC闭环完善记录：顶部入口与路径动作打磨

## 请求

用户要求基于旧界面截图和 AiMaMi 功能对齐结果继续做闭环完善，重点复核“按钮点了是否真有动作”、补齐功能入口、链接和细节，并推进到本地可发布状态。

## 本轮改动

1. 顶部搜索入口从装饰按钮改为真实“快速操作”弹窗。
   - 支持点击搜索框打开。
   - 支持 Cmd/Ctrl+K 打开。
   - 可搜索并跳转到所有主页面。
   - 可打开 Codex 主目录、账号目录、启动 Codex。

2. 顶部通知按钮从空按钮改为真实下拉菜单。
   - 展示本地闭环状态。
   - 展示仍需人工验证的公开发布/真机门槛。
   - 可直接跳转维护检查页。

3. 顶部帮助按钮从空按钮改为真实帮助菜单。
   - 可打开功能对齐检查。
   - 可打开真机验证手册。
   - 可打开发布说明。
   - 文档打开失败时有 toast 提示，不再静默失败。

4. 新增后端 `open_bundled_doc` 命令。
   - 支持打开 `docs/内部验收_真机闭环验证手册.md`。
   - 支持打开 `RELEASE.md`。
   - 同时兼容开发目录和 Tauri 打包后的 `Contents/Resources/_up_` 资源位置。

5. 打包资源补齐。
   - `RELEASE.md` 已加入 Tauri bundle resources。
   - `docs/内部验收_真机闭环验证手册.md` 已加入 Tauri bundle resources。

6. 侧边栏分组补 i18n。
   - “工作台 / 扩展”改为中英文文案键。

7. MCP / Skills 路径卡补真实打开动作。
   - MCP 配置文件路径支持复制和打开。
   - Skills 根目录、备份根目录支持复制和打开。

## 关键决策

- 不把旧 AiMaMi 的高风险“路由接管 / 注入”能力直接塞进普通用户路径；这类功能应作为高级模式单独设计、默认关闭、带回滚。
- 不恢复未闭环的语音入口；避免出现用户可点击但运行层不完整的假功能。
- 帮助文档入口必须走打包资源解析，而不是依赖前端相对路径。

## 验证

- `pnpm build`：通过。
- `cargo check --manifest-path src-tauri/Cargo.toml --all-targets`：通过。
- `cargo test --manifest-path src-tauri/Cargo.toml --lib`：36 passed。
- `pnpm release:check`：通过；仅提示 updater endpoint/pubkey 未配置。
- `pnpm closure:check`：通过本地安全门禁；仍提示签名、公证、更新服务器和真机演练为人工门槛。
- `pnpm tauri build --bundles app --no-sign`：通过，已生成本地无签名 macOS App。
- 包内资源确认存在：
  - `src-tauri/target/release/bundle/macos/小哆CC.app/Contents/Resources/_up_/RELEASE.md`
  - `src-tauri/target/release/bundle/macos/小哆CC.app/Contents/Resources/_up_/docs/内部验收_真机闭环验证手册.md`

## 当前产物

- 本地 App：
  - `src-tauri/target/release/bundle/macos/小哆CC.app`

## 未解决风险 / 人工门槛

1. 公开发布仍未完成签名、公证、updater endpoint、updater pubkey。
2. 双账号真实自动切换仍需要第二个真实账号或受控快照演练。
3. OAuth 真实过期后的静默刷新仍需真机过期场景复核。
4. GUI 视觉与所有按钮仍建议用本地 App 逐项目测一次，尤其是顶部快速操作、通知、帮助、MCP/Skills 打开路径。

## 后续建议

1. 下一轮优先做“独立账号管理页”，把当前添加账号弹窗升级为可查看、同步、打开目录、重建、查看 active 状态的完整页面。
2. 再做“会话/线程管理页”，承接旧界面里的线程列表、搜索、打开会话目录等能力。
3. 公开分发前再处理签名、公证、更新服务器和严格发布门禁。
