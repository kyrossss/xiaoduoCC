# 小哆CC 项目位置更新记录

## 本轮请求

用户确认项目位置已经变更到：

```text
/Users/kyros/Desktop/codx/
```

需要后续工作全部按新位置处理。

## 已确认的新位置

小哆CC 项目实际路径为：

```text
/Users/kyros/Desktop/codx/xiaoduo CC/xiaoduo-cc
```

对照基线 AiMaMi 路径为：

```text
/Users/kyros/Desktop/codx/xiaoduo CC/AiMaMi
```

## 本轮更新

1. 更新工作区根规则文件中的旧路径：
   - `/Users/kyros/Desktop/codx/AGENTS.md`
   - `/Users/kyros/Desktop/codx/CLAUDE.md`
   - `/Users/kyros/Desktop/codx/README.md`
   - `/Users/kyros/Desktop/codx/00_WORKSPACE/WORKSPACE_GUIDE.md`
   - `/Users/kyros/Desktop/codx/00_WORKSPACE/AGENT_SYNC.md`
   - `/Users/kyros/Desktop/codx/00_WORKSPACE/templates/standard-project-structure.md`
   - `/Users/kyros/Desktop/codx/00_WORKSPACE/scripts/new_project.sh`

2. 更新小哆CC 当前设计文档里的活跃项目路径：
   - `docs/design/技术开发手册-AiMaMi功能对齐与镜像.md`

3. 保留历史记录中的旧路径：
   - `docs/task-summaries/` 下早期开发总结记录的是当时真实发生的路径。
   - `00_WORKSPACE/inventories/` 下的 2026-06-28 清单也是历史迁移证据。
   - 这些不做批量改写，避免破坏历史可追溯性。

## 验证

已确认：

- `/Users/kyros/Desktop/codx/xiaoduo CC/xiaoduo-cc` 是 Git 仓库。
- 远程仓库仍为 `https://github.com/kyrossss/xiaoduoCC.git`。
- 当前分支为 `main` 并跟踪 `origin/main`。
- 当前活跃文档中未再发现 `/Users/kyros/Desktop/coze/xiaoduo CC/AiMaMi` 或 `/Users/kyros/Desktop/coze/xiaoduo CC/xiaoduo-cc`。

## 后续使用

后续所有小哆CC开发、验证、打包、提交推送均应使用：

```bash
cd "/Users/kyros/Desktop/codx/xiaoduo CC/xiaoduo-cc"
```
