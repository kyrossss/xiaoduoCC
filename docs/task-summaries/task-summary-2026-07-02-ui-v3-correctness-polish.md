# 小哆CC UI v3 Correctness/Polish 修正总结

## 请求

- 修正 v3 空状态逻辑：空状态不能只让主卡变空，右侧状态、自动切换、智能路由也要同步进入空/禁用态。
- 检查侧栏设置/维护图标是否错配。
- 收掉面包屑重复和绿色使用过多的问题。

## 改动

- 修改 `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/overview/overview-page.tsx`
  - `showEmptyState` 现在驱动整页状态，而不只是主账号卡。
  - 近期状态卡在空态下显示 `未接入 / 等待账号 / 暂无会话 / 0/3 待接入`。
  - 自动切换卡在空态下显示 `未激活 / 无账号 / 不可用`。
  - 智能路由卡在空态下禁用路由，显示 `待账号 / 等待 auth.json / 暂停`。
  - 主卡状态点、auth/account 药丸、运行状态点从绿色改成中性/主色；绿色主要保留在限流仪表上。
- 修改 `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/site-header.tsx`
  - 顶栏从 `工作台 / 仪表盘` 简化为当前页面标题，去掉重复面包屑层。
- 检查 `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/layout/sidebar.tsx`
  - 真实项目里维护是 `Wrench`，设置是 `Settings`，没有原型里的时钟/齿轮错配，因此未改动。

## 关键决策

- 空态不是隐藏所有辅助卡，而是让每张卡进入自己对应的等待/禁用语义，这样布局稳定，也不会出现“没有账号但系统运行中”的矛盾。
- MCP/Skills 本身不是账号数据，因此空态下仍可展示本地数量，但路由状态标为 `暂停`，避免误导为账号链路可用。
- 没继续追求绝对一屏完整可见；当前实现只保证 1200x800 下核心结构合理，移动端自然滚动。

## 验证

- `pnpm build` 通过。
- 视觉/DOM 检查截图：
  - `/tmp/xiaoduo-v3-fix-populated.png`
  - `/tmp/xiaoduo-v3-fix-empty.png`
  - `/tmp/xiaoduo-v3-fix-mobile.png`
- 空态 DOM 检查：
  - 不再出现 `Team-Shared`。
  - 不再出现 `运行中`。
  - 不再出现 `API 通信正常`。
  - 显示 `未接入 / 等待账号 / 暂无会话 / 无账号 / 不可用 / 待账号 / 暂停`。
- 顶栏检查：
  - 不再出现 `工作台 /`。
- 扫描验证：
  - 老品牌/第三方端点未出现。
  - `#37C793` 和 `#17805A` 只剩在签名限流仪表相关代码中。
  - dev server 和 headless Chrome 调试进程均已停止。

## 未解决风险

- 截图中的 populated 数据来自临时 Tauri mock；真实 Tauri 窗口建议后续再做一次端到端目测。
- MCP/Skills 在空态下仍显示本地数量，这是产品语义选择；如果希望“整页极简空态”，可以进一步将该行改成 `等待账号` 或隐藏本地扩展统计。

## 后续命令和路径

- 构建：`pnpm build`
- 本地预览：`pnpm dev --host 127.0.0.1`
- 主要文件：
  - `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/overview/overview-page.tsx`
  - `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/site-header.tsx`
  - `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src/components/layout/sidebar.tsx`
