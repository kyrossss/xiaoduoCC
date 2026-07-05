# 小哆CC UI v4 落地总结

## 请求

- 将 `xiaoduo-cc-ui-prototype-v4.html` 的收官方向落到真实 `xiaoduo-cc` 项目。
- 保留已完成的工作副本和全局改名，不重复复制仓库。
- 重点同步 v4 的空态逻辑、顶栏结构、侧栏图标、智能路由语义和按钮文案。

## 改动

- 修改 `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/overview/overview-page.tsx`
  - 页面大标题改为 `总览`，自动切换状态以小 chip 附在标题后。
  - 空态下隐藏 `刷新额度`，保留 `添加账号`。
  - 主空态按钮改为 `添加账号` / `从 Codex 导入`，并补充 `读取 ~/.codex/auth.json · 全程本地`。
  - 右侧卡从 `近期状态` 调整为 `近期会话`；空态显示 `还没有会话`。
  - 自动切换卡空态改成独立空卡：`尚未启用 · 添加至少两个账号后，自动切换才可用`。
  - 智能路由不再跟随账号空态禁用；作为配置级功能，在空态仍显示 `OpenAI 官方 / API 中转 / MCP / Skills`。
  - 路由中新增 `API 中转` 行，展示直连或手动代理端点。
- 修改 `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/site-header.tsx`
  - 顶栏去掉可见页面标题，改为搜索框主导。
  - 保留当前页面标题在搜索按钮 `aria-label` 中，兼顾可访问性。
- 修改 `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/layout/sidebar.tsx`
  - 设置图标改为 `SlidersHorizontal`，维护保留 `Wrench`，与 v4 原型一致。

## 关键决策

- 真实项目不重新复制 `AiMaMi`，因为 `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc` 工作副本和全局改名已经完成。
- `近期会话` 在真实项目里暂不伪造具体会话列表；正常态展示本机会话目录/账号凭证/注册表等真实可读状态，空态展示会话空占位。
- 智能路由被视为账号无关配置，因此空态下仍可用；账号相关内容不再混入该卡。
- 没有引入 v4 原型的内联 display 机制，避免 CSS 优先级问题。

## 验证

- `pnpm build` 通过。
- 已知 Vite warning 仍为 Tauri API 动态导入分包提示，非本次改动引入。
- 视觉/DOM 检查截图：
  - `/tmp/xiaoduo-v4-landing-populated.png`
  - `/tmp/xiaoduo-v4-landing-empty.png`
  - `/tmp/xiaoduo-v4-landing-mobile.png`
- DOM 检查结果：
  - 顶栏不再显示 `仪表盘` 页面标题，只显示搜索框。
  - 不再出现 `工作台 /` 面包屑。
  - 空态下不出现 `Team-Shared` 和 `运行中`。
  - 空态下不出现 `刷新额度`。
  - 空态下智能路由仍显示 `API 通信正常 / API 中转 / MCP / Skills`。
  - 移动端 390px 无横向溢出。
- 扫描验证：
  - 未发现旧品牌/第三方端点：`AiMaMi`、`aimami`、`CodexMate`、`codexmate`、`iiiiitoken`、`gpt-image-2-x`、`niu-image-gen`。
  - 未发现 `when-full`、内联 display 冲突、`color-mix`、旧面包屑、错误图标导入残留。
  - dev server 和 headless Chrome 调试进程均已停止。

## 未解决风险

- populated 视觉检查使用临时 Tauri mock 数据；真实 Tauri 窗口仍建议后续再做一次端到端目测。
- `近期会话` 目前还没有真实最近会话列表 API，后续如果接入 sessions index，可以把当前状态行替换成真实会话条目。

## 后续命令和路径

- 构建：`pnpm build`
- 本地预览：`pnpm dev --host 127.0.0.1`
- 主要文件：
  - `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/overview/overview-page.tsx`
  - `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/site-header.tsx`
  - `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/layout/sidebar.tsx`
- v4 原型：
  - `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc-ui-prototype-v4.html`
