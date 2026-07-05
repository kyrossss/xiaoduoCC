# 小哆 CC 排查总结：用户反馈 app 未变化

日期：2026-07-04

## 本轮请求

用户反馈：app 并没有改变。

## 排查过程

### 1. 确认最新构建时间

检查目标 app：

- `src-tauri/target/release/bundle/macos/小哆CC.app`

结果显示该 app 在本轮构建后已更新。

### 2. 确认源码与 dist 包含新入口

源码和 `dist` 中可以确认存在本轮新增的工作台入口文案：

- 账号管理；
- 线程管理；
- 中转注入；
- Account management；
- Relay injection。

说明前端代码和构建产物确实已经更新。

### 3. 确认当前运行进程

系统中同时存在：

- 最新小哆 CC：
  - `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc/src-tauri/target/release/bundle/macos/小哆CC.app/Contents/MacOS/xiaoduo-cc`
- 原版 AiMaMi：
  - `/Applications/AiMaMi.app/Contents/MacOS/AiMaMi`

这会造成视觉混淆：右下角打开的原版 AiMaMi 不会包含小哆 CC 的改动。

### 4. 重启最新小哆 CC

已关闭旧的小哆 CC 运行进程，并直接打开最新构建包：

- `src-tauri/target/release/bundle/macos/小哆CC.app`

当前运行进程已确认来自该路径。

### 5. 截图确认状态

截图显示：

- 最新小哆 CC 已在运行；
- 当前小哆 CC 停留在“账号池”页面；
- 本轮新增的三个工作台窗口入口位于“仪表盘/总览”主页面；
- 原版 AiMaMi 仍在右下角运行。

## 结论

本轮改动已经进入最新构建包，也已经重启了最新小哆 CC。用户没有看到变化的主要原因是：

1. 当前查看的是“账号池”页面，而新增入口在“仪表盘/总览”页面；
2. 屏幕上同时打开了原版 AiMaMi，容易误以为小哆 CC 没变；
3. macOS/Tauri 已运行进程不会因为重新打包而自动刷新，需要关闭旧进程后重新打开最新 app。

## 建议验证方式

1. 看窗口左上角品牌为“小哆CC”，不要看右下角原版 AiMaMi。
2. 在左侧栏点击“仪表盘”。
3. 在总览标题下方应看到三张工作台入口：
   - 账号管理；
   - 线程管理；
   - 中转注入。
4. 点击“添加账号”应打开账号管理窗口，而不是跳转页面。

## 后续可选优化

为了进一步减少混淆，后续可以：

1. 把三个窗口入口也加到“账号池”页顶部，但这会让账号页和总览页功能重复。
2. 增加构建号或“最近构建时间”显示，方便用户确认当前打开的是最新包。
3. 将最新 app 复制到固定路径，例如 `/Applications/小哆CC.app`，避免用户误开旧包或原版 AiMaMi。

