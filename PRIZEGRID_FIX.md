# 九宫格状态持久化修复说明

## 问题描述

1. **启动模块时显示"待配置"**：启动 prize-grid 模块后，九宫格显示"待配置"而不是已配置的奖品名称
2. **状态未持久化**：打开/盖上格子的状态没有保存到数据库，刷新页面后丢失

## 修复内容

### 1. 修复 `startModule` 中的 prize-grid 初始化逻辑 (hub.ts:1207-1286)

**问题**：没有正确加载和初始化 session 的 prize-grid 配置

**修复**：
- 检查 `session.data.prizeGrid.slots` 是否存在
- 如果存在：使用已保存的状态（保留 revealed 状态）
- 如果不存在：从模块配置初始化，所有格子默认 `revealed: false`（盖上状态）
- 首次初始化时，将状态同时保存到 runtime 和数据库

```typescript
case 'prize-grid':
  const prizeGridConfig = module.config as any
  const configSlots = prizeGridConfig?.gridSlots || []

  if (configSlots.length === 0) {
    throw createError(400, '九宫格奖品未配置')
  }

  // 检查是否已有保存的状态
  const existingSessionSlots = session.data.prizeGrid?.slots
  let slotsToUse: any[]

  if (existingSessionSlots && existingSessionSlots.length > 0) {
    // 使用已保存的状态（保留 revealed 状态）
    slotsToUse = existingSessionSlots.map(s => ({
      id: s.id,
      title: s.title,
      subtitle: s.subtitle,
      imageUri: s.imageUri,
      weight: s.weight,
      prizeId: s.prizeId,
      revealed: s.revealed
    }))
  } else {
    // 首次初始化：从配置创建，所有格子盖上
    slotsToUse = configSlots.map((slot: any) => ({
      id: slot.id,
      title: slot.title,
      subtitle: slot.subtitle || '',
      imageUri: slot.imageUri,
      weight: slot.weight || 1,
      prizeId: slot.prizeId,
      revealed: false // 默认全部盖上
    }))

    // 保存初始状态到 runtime
    updateSessionState(eventId, (current) => ...)

    // 保存初始状态到数据库
    upsertConfig(eventId, (cfg) => ...)
  }

  startPrizeGrid(io, eventId, { slots: slotsToUse })
```

### 2. 修复 `startPrizeGrid` 函数中的 slots 合并逻辑 (hub.ts:577-580)

**问题**：原代码总是合并 `configSlots` 和 `optionSlots`，导致 session 传入的状态被覆盖

```typescript
// 旧代码（错误）
const board = syncPrizeBoardSlots(eventId, [...configSlots, ...optionSlots])
```

**修复**：当 `optionSlots` 存在时（session 模式），只使用 `optionSlots`

```typescript
// 新代码
const slotsToSync = optionSlots.length ? optionSlots : [...configSlots, ...optionSlots]
const board = syncPrizeBoardSlots(eventId, slotsToSync)
```

### 3. 添加 reveal/cover 操作的数据库持久化 (hub.ts:1459-1500)

**问题**：`prize:grid:board:update` 事件处理器只更新了 runtime 状态，没有保存到数据库

**修复**：在 `setPrizeSlotRevealState` 调用后，添加数据库持久化逻辑

```typescript
case 'cover':
case 'reveal': {
  // ... 原有的 reveal/cover 逻辑 ...
  setPrizeSlotRevealState(data.eventId, slotId, revealed, slotDetails)

  // 新增：保存到数据库
  const runtime = getRuntime(data.eventId)
  const activeSession = runtime.session
  if (activeSession) {
    const updatedBoard = getPrizeBoard(data.eventId)
    if (updatedBoard) {
      // 更新 runtime 中的 session state
      updateSessionState(data.eventId, (current) =>
        current ? {
          ...current,
          data: {
            ...current.data,
            prizeGrid: {
              slots: updatedBoard.slots,
              selections: current.data.prizeGrid?.selections || []
            }
          }
        } : current
      )

      // 保存到数据库
      upsertConfig(data.eventId, (cfg) => {
        const sessions = cfg.sessions || []
        const sessionIndex = sessions.findIndex(s => s.id === activeSession.id)
        if (sessionIndex >= 0) {
          const updatedSessions = [...sessions]
          updatedSessions[sessionIndex] = {
            ...updatedSessions[sessionIndex],
            data: {
              ...updatedSessions[sessionIndex].data,
              prizeGrid: {
                slots: updatedBoard.slots,
                selections: updatedSessions[sessionIndex].data.prizeGrid?.selections || []
              }
            }
          }
          return { ...cfg, sessions: updatedSessions }
        }
        return cfg
      })
    }
  }
  break
}
```

## 数据流

### 初次启动模块
1. 用户点击"启动模块"
2. `startModule` 检查 `session.data.prizeGrid.slots`，发现为空
3. 从 `module.config.gridSlots` 读取配置
4. 创建所有格子，设置 `revealed: false`
5. 保存到 runtime: `updateSessionState`
6. 保存到数据库: `upsertConfig`
7. 调用 `startPrizeGrid({ slots: slotsToUse })`
8. 客户端显示奖品名称，所有格子盖上

### 打开/盖上格子
1. 用户点击"打开"或"盖上"按钮
2. 客户端发送 `prize:grid:board:update` 事件
3. 服务端调用 `setPrizeSlotRevealState` 更新 runtime
4. 服务端调用 `updateSessionState` 更新 session runtime
5. 服务端调用 `upsertConfig` 保存到数据库
6. 服务端广播状态更新
7. 客户端更新 UI

### 再次启动模块（恢复状态）
1. 用户点击"启动模块"
2. `startModule` 检查 `session.data.prizeGrid.slots`，发现存在
3. 直接使用已保存的 slots（包含 revealed 状态）
4. 调用 `startPrizeGrid({ slots: slotsToUse })`
5. 客户端显示奖品名称和之前的打开/盖上状态

## 数据存储位置

### Runtime (内存，服务器重启后丢失)
- `RuntimeStore.sessions[sessionId].data.prizeGrid.slots[]`
- 每个 slot 包含：`id, title, subtitle, imageUri, weight, prizeId, revealed`

### Database (SQLite，持久化)
- 表：`events`
- 字段：`config_json`
- 路径：`config.sessions[sessionIndex].data.prizeGrid.slots[]`

## 测试步骤

1. **首次启动测试**
   - 创建一个带 prize-grid 模块的 session，配置 9 个奖品
   - 点击"启动模块"
   - 验证：显示 9 个奖品名称，所有格子盖上

2. **打开格子测试**
   - 点击某个格子的"打开"按钮
   - 验证：格子打开，显示奖品详情
   - 查看数据库 `events.config_json`，确认 `revealed: true`

3. **盖上格子测试**
   - 点击已打开格子的"盖上"按钮
   - 验证：格子恢复盖上状态
   - 查看数据库，确认 `revealed: false`

4. **状态恢复测试**
   - 打开几个格子
   - 点击"停止模块"
   - 再次点击"启动模块"
   - 验证：之前打开的格子仍然是打开状态

5. **刷新页面测试**
   - 打开几个格子
   - 刷新浏览器页面
   - 验证：打开/盖上状态保持不变

6. **服务器重启测试**
   - 打开几个格子
   - 停止服务器 (Ctrl+C)
   - 重启服务器 (npm start)
   - 重新打开管理页面
   - 启动 session
   - 验证：打开/盖上状态从数据库恢复

## 调试日志

代码中添加了以下调试日志，可在服务器控制台查看：

```
[startModule] prize-grid configSlots: X items
[startModule] Using existing session slots with states
  或
[startModule] Initializing prize-grid with config, all covered
[startModule] Starting prize-grid with X slots
```

## 注意事项

1. **向后兼容**：修复保持了与旧 Flow 系统的兼容性
2. **数据隔离**：每个 session 的九宫格状态独立存储
3. **默认状态**：新创建的九宫格默认全部盖上 (`revealed: false`)
4. **状态同步**：runtime 和 database 的状态保持一致