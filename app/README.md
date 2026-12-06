# 竞品情报台 · 公网演示版

给跨境电商卖家用的 AI 竞品情报工作台的演示版本：数据已脱敏、只读。

## 运行

- 无第三方依赖，Node 18+：`npm start`（等于 `node server.mjs`）
- 端口读环境变量 `PORT`，默认 3000
- 不需要数据库：所有数据是 `data/` 下的 JSON 文件和图片，由 `server.mjs` 按请求路径查 `data/index.json` 返回
- 不写任何数据：所有写操作（POST / PUT / PATCH / DELETE）返回 403「演示版只读」

## 目录

| 路径 | 内容 |
|---|---|
| `server.mjs` | 服务入口 |
| `public/` | 页面：`/` 竞品看板、`/replenish` 销量与补货、`/negrev` 评论看板、`/cs` 客服问题 |
| `data/index.json` | 请求路径 → 数据文件 |
| `data/r/` | 接口数据（JSON） |
| `data/img/` | 图片 |
