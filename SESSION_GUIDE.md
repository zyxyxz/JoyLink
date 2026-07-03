# Session 系统使用指南

## 🎉 重构完成！

新的 Session 系统已经完全实现，支持更灵活的环节和模块管理。

## 快速开始

### 1. 启动服务器

```bash
npm run build
npm start
```

服务器将在 http://localhost:4000 运行

### 2. 访问 Session 管理界面

打开浏览器访问：
```
http://localhost:4000/admin/event/{YOUR_EVENT_ID}/sessions
```

或者从管理后台点击 **"🎯 新环节系统 (Session)"** 链接

### 3. 创建环节和模块

#### 通过界面操作：

1. **创建环节**：点击 "创建新环节" 按钮
2. **添加模块**：展开环节，点击 "添加模块"
3. **选择模块类型**：灯牌抽奖、摇一摇赛跑、九宫格选礼等
4. **开始环节**：点击 "开始环节" 按钮
5. **启动模块**：在环节运行时，点击模块的 "启动" 按钮

#### 通过 API 操作：

```bash
# 使用测试脚本快速创建（需要先有一个事件 ID）
./test-session.sh YOUR_EVENT_ID
```

或者手动调用 API：

```bash
# 1. 创建环节
curl -X POST http://localhost:4000/api/events/YOUR_EVENT_ID/sessions \
  -H "Content-Type: application/json" \
  -d '{"name": "第一轮抽奖"}'

# 返回: {"session": {"id": "SESSION_ID", ...}}

# 2. 添加模块
curl -X POST http://localhost:4000/api/events/YOUR_EVENT_ID/sessions/SESSION_ID/modules \
  -H "Content-Type: application/json" \
  -d '{
    "type": "lightboard",
    "name": "灯牌抽奖",
    "config": {
      "shimmerDurationMs": 3200,
      "shimmerPalette": ["#FDE68A", "#FEE2E2"],
      "blessingTemplate": "恭喜恭喜",
      "countdownSeconds": 5
    }
  }'
```

## 核心概念

### Session (环节)
- 一个活动可以包含多个环节
- 每个环节是独立的，有自己的名称和配置
- 环节可以单独启动和停止
- 一次只能运行一个环节

### Module (模块)
- 每个环节可以包含多个模块
- 支持的模块类型：
  - **lightboard** - 灯牌抽奖
  - **race** - 摇一摇赛跑
  - **prize-grid** - 九宫格选礼
  - **music** - 播放音乐
  - **media** - 展示媒体

- 模块可以独立启动和停止
- 模块可以启用/禁用
- 一次只能运行一个模块

## API 参考

### Session API

#### 创建环节
```
POST /api/events/:eventId/sessions
Body: { "name": "环节名称" }
Response: { "session": GameSession }
```

#### 更新环节
```
PATCH /api/events/:eventId/sessions/:sessionId
Body: { "name": "新名称" }
Response: { "session": GameSession }
```

#### 删除环节
```
DELETE /api/events/:eventId/sessions/:sessionId
Response: 204 No Content
```

### Module API

#### 添加模块
```
POST /api/events/:eventId/sessions/:sessionId/modules
Body: {
  "type": "lightboard" | "race" | "prize-grid" | "music" | "media",
  "name": "模块名称",
  "config": { /* 模块配置 */ }
}
Response: { "module": ModuleConfig }
```

#### 更新模块
```
PATCH /api/events/:eventId/sessions/:sessionId/modules/:moduleId
Body: {
  "name": "新名称",
  "enabled": true,
  "config": { /* 更新配置 */ }
}
Response: { "module": ModuleConfig }
```

#### 删除模块
```
DELETE /api/events/:eventId/sessions/:sessionId/modules/:moduleId
Response: 204 No Content
```

## Socket.IO 事件

### 启动环节
```javascript
socket.emit('session:start', { sessionId: 'xxx' }, (response) => {
  if (response.ok) {
    console.log('环节已启动')
  } else {
    console.error('启动失败:', response.error)
  }
})
```

### 停止环节
```javascript
socket.emit('session:stop', {}, (response) => {
  if (response.ok) {
    console.log('环节已停止')
  }
})
```

### 启动模块
```javascript
socket.emit('module:start', { moduleId: 'xxx' }, (response) => {
  if (response.ok) {
    console.log('模块已启动')
  } else {
    console.error('启动失败:', response.error)
  }
})
```

### 停止模块
```javascript
socket.emit('module:stop', {}, (response) => {
  if (response.ok) {
    console.log('模块已停止')
  }
})
```

## 模块配置示例

### 灯牌抽奖
```json
{
  "type": "lightboard",
  "name": "灯牌抽奖",
  "config": {
    "shimmerDurationMs": 3200,
    "shimmerPalette": ["#FDE68A", "#FEE2E2", "#FBCFE8"],
    "blessingTemplate": "甜甜蜜蜜，永结同心",
    "countdownSeconds": 5
  }
}
```

### 摇一摇赛跑
```json
{
  "type": "race",
  "name": "摇一摇赛跑",
  "config": {
    "targetShakes": 80,
    "countdownSeconds": 3,
    "maxDurationSeconds": 20
  }
}
```

### 九宫格选礼
```json
{
  "type": "prize-grid",
  "name": "九宫格选礼",
  "config": {
    "gridSlots": [
      {
        "id": "1",
        "title": "一等奖",
        "subtitle": "iPhone 15 Pro",
        "weight": 1
      },
      {
        "id": "2",
        "title": "二等奖",
        "subtitle": "iPad Air",
        "weight": 2
      }
      // ... 最多 9 个
    ]
  }
}
```

## 数据迁移

旧的 Flow 系统数据会自动迁移：
- 首次读取事件时自动触发
- Interaction Flow → 拆分为独立的 lightboard/race + prize-grid 模块
- Music Flow → music 模块
- Media Flow → media 模块
- 原始 flows 配置保留，新的 sessions 配置自动生成

## 文件结构

```
server/src/
├── types.ts                      # Session 类型定义
├── utils/migration.ts            # 数据迁移工具
├── services/RuntimeStore.ts      # Session 运行时状态管理
├── socket/hub.ts                 # Session Socket.IO 事件处理
└── routes/events.ts              # Session REST API

client/src/
├── types.ts                      # 前端 Session 类型
├── utils/sessionApi.ts           # Session API 客户端
├── components/SessionManager.tsx # Session 管理组件
└── routes/admin/
    └── SessionManagementPage.tsx # Session 管理页面
```

## 常见问题

### Q: 如何在环节之间切换？
A: 停止当前环节，然后启动另一个环节。

### Q: 可以同时运行多个模块吗？
A: 不可以。一次只能运行一个模块，但可以快速切换。

### Q: 九宫格奖品如何重置？
A: 每个环节的九宫格数据是独立的。如果需要重置，可以创建新环节或通过 API 更新模块配置。

### Q: 旧的 Flow 系统还能用吗？
A: 可以。新系统完全向后兼容，旧的 Flow 数据会自动迁移为 Sessions，但仍然可以通过旧的 API 访问。

### Q: 如何自定义模块配置？
A: 创建模块时传入 `config` 参数，或使用 PATCH API 更新模块配置。

## 支持

- 查看 `MIGRATION_GUIDE.md` 了解更多 API 细节
- 查看 `CLAUDE.md` 了解项目架构
- 问题反馈：在项目仓库创建 Issue