# JoyLink 婚礼互动抽奖系统

JoyLink 是一套面向婚礼、宴会等线下场景的多端互动平台，集管理后台、大屏展示、宾客手机 H5 于一体，提供灯牌抽奖、摇一摇赛跑、九宫格选礼等互动玩法。

- 🎛️ **管理后台**：创建活动、一键启动各互动环节、实时查看中奖嘉宾与赛况。
- 🖥️ **大屏舞台**：喜庆视觉效果、实时人数进度、赢家高亮展示。
- 📱 **宾客 H5**：扫码即玩，自定义灯牌颜色祝福语、摇动手机冲刺、中奖后挑选礼物。
- 🔄 **实时同步**：基于 Socket.IO 的低延迟事件流，确保三端状态一致。
- 💾 **本地持久化**：采用 SQLite 无需额外依赖，适合快速部署与离线场地。

详细的模块设计说明见 [`docs/architecture.md`](docs/architecture.md)。

## 快速开始

确保已安装 Node.js 18+（推荐 Node 20）与 npm。

```bash
# 安装依赖
npm install

# 开发同时启动后端与前端
npm run dev

# 构建生产包
npm run build

# 启动生产后端（需先构建）
npm start
```

前端默认使用 Vite 开发服务器 (http://localhost:5173)，后端 Express 服务监听在 http://localhost:4000。

## 目录结构

```
.
├── client/         # React + Vite 前端（Admin / Screen / Mobile 共用一套路由）
├── server/         # Express + Socket.IO 后端
├── docs/           # 架构与流程说明
├── data/           # 默认 SQLite 数据库存放目录（运行时生成）
└── README.md
```

## 环境配置

复制 `.env.example` 为 `.env`，按需调整：

| 变量名 | 说明 |
| ------ | ---- |
| `PORT` | 后端监听端口，默认 `4000` |
| `HOST` | 绑定主机地址，默认 `0.0.0.0` |
| `CLIENT_ORIGIN` | 允许的前端来源（CORS），开发阶段可为空 |
| `SQLITE_PATH` | SQLite 数据库文件路径，默认 `./data/joylink.sqlite` |
| `WECHAT_APP_ID` / `WECHAT_TOKEN` | 预留用于对接微信 JS-SDK 的参数 |
| `ADMIN_SECRET` | 预留后台保护密钥（当前未强制使用） |

### 前端环境变量

在 `client/.env` 中可配置：

| 变量名 | 说明 |
| ------ | ---- |
| `VITE_API_BASE` | 可选，指定前端请求后端的基础路径，默认同源 |
| `VITE_SOCKET_URL` | 可选，显式指定 Socket.IO 连接地址，默认同源 |

## 主要功能模块

### 灯牌抽奖
- 宾客手机自定义灯牌颜色与祝福语。
- 管理端一键开始，倒计时后大屏闪耀随机选出幸运嘉宾。
- 中奖者手机触发庆祝动画，其余宾客展示祝福提示。

### 摇一摇赛跑
- 管理端发起倒计时，进入赛跑阶段。
- 宾客疯狂点击/摇动手机累计进度，实时同步大屏赛况。
- 首位冲线者自动记录在中奖列表，支持后续抽奖与九宫格选礼。

### 九宫格选礼
- 支持预配置 9 宫格奖品文案/图片。
- 最近的中奖嘉宾在手机端选择方格，大屏同步展示并揭晓礼物。

## 数据存储

使用 `better-sqlite3` 作为嵌入式数据库，应用启动时自动建表：
- `events`：活动基础信息、主题与交互配置。
- `participants`：宾客信息、灯牌样式、在线状态。
- `prizes`：奖品配置（用于九宫格等玩法扩展）。
- `draw_logs`：抽奖与赛跑记录，便于回放与审核。

数据文件默认写入 `./data/joylink.sqlite`，可通过 `SQLITE_PATH` 自定义。

## 前端路由

| 路径 | 用途 |
| ---- | ---- |
| `/` | 产品介绍页 |
| `/admin` | 管理后台入口 |
| `/admin/event/:eventId` | 指定活动控制台 + 二维码分享 |
| `/screen/:eventId` | 舞台大屏展示 |
| `/mobile/:eventId` | 宾客 H5 互动 |

## 部署建议

1. **生成静态资源**：`npm run build`，Vite 输出位于 `client/dist`，Express 会在生产模式自动托管。
2. **持久化数据**：确保 `SQLITE_PATH` 指向可写路径，并对数据目录做好备份。
3. **反向代理**：推荐通过 Nginx/Caddy 等代理到 Node 服务，并添加 HTTPS。
4. **扩展能力**：
   - 需要多实例部署可将 SQLite 替换为 PostgreSQL，并引入 Socket.IO Redis 适配器。
   - 微信 JS-SDK 的签名接口已在 `/api/wechat/config` 预留，可结合实际公众号配置实现真正分享 & 摇一摇检测。

## 开发小贴士

- 管理后台的分享二维码会根据当前域名生成，可直接投屏或打印。
- 所有实时事件在 `server/src/socket/hub.ts` 中集中处理，方便扩展新玩法。
- 前端动画与主题色位于 `client/src/styles/theme.css`/各页面样式，可灵活替换为品牌主题。

如需更深入的流程、状态机设计，请查阅 [`docs/architecture.md`](docs/architecture.md)。
