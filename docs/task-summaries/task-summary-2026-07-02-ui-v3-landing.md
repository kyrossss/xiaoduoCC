# 小哆CC UI v3 落地总结

## 请求

- 将 `xiaoduo-cc-ui-prototype-v3.html` 的方向落到真实 `xiaoduo-cc` 项目。
- 收掉 v2 评审中的 1-4 号问题：删趋势图、第二行平衡成两张卡、压掉 Team-Shared 的刺眼红、收紧密度。
- 补一个可切换预览的空状态示意。
- 继续沿用前面已完成的工作副本和全局改名结果。

## 改动

- 主要修改：`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/overview/overview-page.tsx`
- Overview 布局改成 v3 结构：
  - 顶部 8+4：`当前账号 · 限流窗口` + `近期状态`。
  - 第二行 6+6：`自动切换` + `智能路由`。
  - 断点从 Tailwind 默认 `xl` 改为 `min-[1120px]`，保证 1200x800 默认窗口能进入 v3 栅格。
- 删除趋势图区域和旧三卡第二行，保留真实功能信息：
  - 账号健康并入右侧 `近期状态`。
  - MCP / Skills 状态并入 `智能路由`。
- 主账号卡内新增账号切换器：
  - 当前 OpenAI 本机 Codex 账号。
  - Team-Shared 行使用中性色条 + 琥珀点提示，不再使用红色警示视觉。
- 新增空态预览开关：
  - 顶部按钮 `演示空态` / `退出空态`。
  - 真实无账号时和手动预览时共用 `EmptyAccountState`。
- 收紧密度：
  - 卡片最小高度从 312px 降到 292px。
  - 仪表条、账号切换器、自动切换键值卡的间距和高度压缩。
  - 1200x800 下第二行底部落在约 779px，基本进入首屏。

## 关键决策

- 右侧窄栏使用 `近期状态`，没有恢复 v1/v2 里容易变成虚荣指标的会话增长数字。
- Team-Shared 保留 96% 的原型信号，但改成中性灰文字和灰色进度条，只用小琥珀点表达关注状态。
- `演示空态` 是显式预览按钮，不改变真实账号状态；真实数据仍由 Tauri 查询结果决定。
- 构建与截图时用 headless Chrome 临时 mock 只读 Tauri invoke，避免改项目依赖或污染源码。

## 验证

- `pnpm build` 通过。
- 已知 Vite 提示仍为 Tauri API 动态导入分包警告，非本次改动引入。
- 运行过旧 UI/趋势残留扫描：
  - 未发现 `QuotaSparkline`、`额度轨迹`、`color-mix`、旧模板问候、旧卡片组件残留。
  - `destructive` 仅保留在真实错误横幅中。
- 运行过老品牌/第三方端点扫描：
  - 未发现 `AiMaMi`、`aimami`、`CodexMate`、`codexmate`、`iiiiitoken`、`gpt-image-2-x`、`niu-image-gen`。
- 视觉/布局检查截图：
  - `/tmp/xiaoduo-v3-populated-light-desktop.png`
  - `/tmp/xiaoduo-v3-empty-preview-desktop.png`
  - `/tmp/xiaoduo-v3-populated-dark-desktop.png`
  - `/tmp/xiaoduo-v3-populated-mobile.png`
- 自动化布局指标：
  - 1200x800 下顶部两张卡等高，约 394px。
  - 第二行两张卡等高，约 224px，底部约 779px。
  - 无横向溢出。
  - `Team-Shared` 文字色为中性灰，不是红色。
  - 空态预览切换后标题变为 `空状态预览：还没有账号`。

## 未解决风险

- Web 预览依赖 mock Tauri 数据；真实 Tauri 窗口仍建议再跑一次端到端目测。
- Team-Shared 当前仍是静态原型行，后续接真实账号池时应替换为真实备用账号数据。
- API 报错横幅、加载骨架已有，但还没有覆盖所有后台命令失败的产品级文案分支。

## 后续命令和路径

- 启动预览：`pnpm dev --host 127.0.0.1`
- 构建验证：`pnpm build`
- 主要文件：`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/overview/overview-page.tsx`
- v3 原型：`/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc-ui-prototype-v3.html`
