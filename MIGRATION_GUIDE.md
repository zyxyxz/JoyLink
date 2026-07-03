# Session 系统迁移指南

## 概述

已完成从 Flow 到 Session 的架构重构。新系统支持更灵活的环节和模块管理。

## 后端 API

### Session 管理

```bash
# 创建环节
POST /api/events/:eventId/sessions
Body: { "name": "第一轮抽奖" }

# 更新环节
PATCH /api/events/:eventId/sessions/:sessionId
Body: { "name": "第二轮抽奖" }

# 删除环节
DELETE /api/events/:eventId/sessions/:sessionId
```

### Module 管理

```bash
# 添加模块到环节
POST /api/events/:eventId/sessions/:sessionId/modules
Body: {
  "type": "lightboard" | "race" | "prize-grid" | "music" | "media",
  "name": "灯牌抽奖",
  "config": { /* 模块配置 */ }
}

# 更新模块
PATCH /api/events/:eventId/sessions/:sessionId/modules/:moduleId
Body: {
  "name": "灯牌抽奖 v2",
  "enabled": true,
  "config": { /* 更新配置 */ }
}

# 删除模块
DELETE /api/events/:eventId/sessions/:sessionId/modules/:moduleId
```

## Socket.IO 事件

### 启动环节
```javascript
socket.emit('session:start', { sessionId: 'xxx' }, (response) => {
  if (response.ok) {
    console.log('环节已启动')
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

## 数据结构

### GameSession
```typescript
interface GameSession {
  id: string
  name: string
  modules: ModuleConfig[]
  data?: SessionData
}
```

### ModuleConfig
```typescript
type ModuleConfig =
  | { id: string; type: 'lightboard'; name: string; enabled: boolean; config: LightboardConfig }
  | { id: string; type: 'race'; name: string; enabled: boolean; config: RaceConfig }
  | { id: string; type: 'prize-grid'; name: string; enabled: boolean; config: { gridSlots: PrizeGridSlot[] } }
  | { id: string; type: 'music'; name: string; enabled: boolean; config: MusicStepConfig }
  | { id: string; type: 'media'; name: string; enabled: boolean; config: MediaStepConfig }
```

## 数据迁移

旧的 `flows` 数据会自动迁移到 `sessions`：

- **Interaction Flow** → 拆分为独立的 `lightboard/race` 模块 + `prize-grid` 模块
- **Music Flow** → `music` 模块
- **Media Flow** → `media` 模块

迁移是自动的，在读取 Event 时触发。

## 使用示例

### 1. 创建一个包含灯牌抽奖和九宫格的环节

```bash
# 1. 创建环节
curl -X POST http://localhost:4000/api/events/EVENT_ID/sessions \
  -H "Content-Type: application/json" \
  -d '{"name": "第一轮互动"}'

# 响应: { "session": { "id": "SESSION_ID", "name": "第一轮互动", "modules": [] } }

# 2. 添加灯牌抽奖模块
curl -X POST http://localhost:4000/api/events/EVENT_ID/sessions/SESSION_ID/modules \
  -H "Content-Type: application/json" \
  -d '{
    "type": "lightboard",
    "name": "灯牌抽奖",
    "config": {
      "shimmerDurationMs": 3200,
      "shimmerPalette": ["#FDE68A", "#FEE2E2"],
      "blessingTemplate": "甜甜蜜蜜",
      "countdownSeconds": 5
    }
  }'

# 3. 添加九宫格模块
curl -X POST http://localhost:4000/api/events/EVENT_ID/sessions/SESSION_ID/modules \
  -H "Content-Type: application/json" \
  -d '{
    "type": "prize-grid",
    "name": "九宫格选礼",
    "config": {
      "gridSlots": [
        { "id": "1", "title": "一等奖", "subtitle": "iPhone 15", "weight": 1 },
        { "id": "2", "title": "二等奖", "subtitle": "iPad", "weight": 2 }
      ]
    }
  }'
```

### 2. 运行环节

```javascript
// 前端代码
const socket = io('http://localhost:4000', {
  query: { eventId: 'EVENT_ID', role: 'admin' }
})

// 启动环节
socket.emit('session:start', { sessionId: 'SESSION_ID' })

// 启动灯牌抽奖模块
socket.emit('module:start', { moduleId: 'LIGHTBOARD_MODULE_ID' })

// 灯牌抽奖结束后，启动九宫格
socket.emit('module:start', { moduleId: 'PRIZE_GRID_MODULE_ID' })

// 环节结束
socket.emit('session:stop', {})
```

## 前端集成注意事项

1. **读取 sessions**: `state.event.config.sessions`
2. **当前运行的 session**: `state.moduleData?.session`
3. **兼容旧数据**: 如果没有 `sessions`，系统会继续支持 `flows`
4. **UI 更新**: 需要更新管理后台，显示 sessions 列表和模块控制面板

## 下一步

1. 更新前端 AdminEvent 组件，显示 sessions 和 modules
2. 添加 UI 来创建/编辑/删除 sessions 和 modules
3. 测试完整流程