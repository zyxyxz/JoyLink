import { Router, type NextFunction, type Request, type Response } from 'express'
import createError from 'http-errors'
import { nanoid } from 'nanoid'
import { z } from 'zod'
import {
  createEvent,
  listEvents,
  selectEvent,
  updateEvent,
  upsertConfig
} from '../repositories/EventRepository.js'
import { deleteAllDrawLogs } from '../repositories/DrawLogRepository.js'
import { buildEventState } from '../services/EventStateService.js'
import { resetRuntime } from '../services/RuntimeStore.js'
import type { EventConfig, EventTheme, GameSession, ModuleConfig } from '../types.js'

const router = Router()

const themeEnum = z.enum(['romance', 'golden', 'classic', 'custom'])

const createEventSchema = z.object({
  name: z.string().min(1).max(50),
  theme: themeEnum.default('romance'),
  config: z.any().optional()
})

const updateConfigSchema = z.object({
  name: z.string().min(1).max(50).optional(),
  theme: themeEnum.optional(),
  config: z.any().optional()
})

router.get('/', (_req: Request, res: Response) => {
  const events = listEvents().map((event) => ({
    id: event.id,
    name: event.name,
    theme: event.theme,
    createdAt: event.createdAt
  }))
  res.json({ events })
})

router.post('/', (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = createEventSchema.parse(req.body)
    const event = createEvent({
      name: payload.name,
      theme: payload.theme,
      config: payload.config as Partial<EventConfig> | undefined
    })
    res.status(201).json({ event })
  } catch (error) {
    next(error)
  }
})

router.get('/:eventId', (req: Request, res: Response, next: NextFunction) => {
  try {
    const event = selectEvent(req.params.eventId)
    res.json({ event })
  } catch (error) {
    next(error)
  }
})

router.get('/:eventId/state', (req: Request, res: Response, next: NextFunction) => {
  try {
    const state = buildEventState(req.params.eventId)
    res.json({ state })
  } catch (error) {
    next(error)
  }
})

router.patch('/:eventId', (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = updateConfigSchema.parse(req.body)
    const event = selectEvent(req.params.eventId)
    const currentConfig = JSON.parse(event.configJson) as EventConfig
    const nextConfig = payload.config
      ? {
          ...currentConfig,
          ...(payload.config as Partial<EventConfig>)
        }
      : currentConfig
    const updated = {
      ...event,
      name: payload.name ?? event.name,
      theme: (payload.theme ?? event.theme) as EventTheme,
      configJson: JSON.stringify(nextConfig)
    }
    updateEvent(updated)
    const fresh = selectEvent(req.params.eventId)
    res.json({ event: fresh })
  } catch (error) {
    next(error)
  }
})

// ============ Session Management Routes ============

// 创建环节
router.post('/:eventId/sessions', (req: Request, res: Response, next: NextFunction) => {
  try {
    const { name } = req.body
    if (!name || typeof name !== 'string') {
      throw createError(400, '环节名称不能为空')
    }

    const updated = upsertConfig(req.params.eventId, (config) => {
      const sessions = config.sessions || []
      const newSession: GameSession = {
        id: nanoid(10),
        name,
        modules: [],
        data: {}
      }
      return {
        ...config,
        sessions: [...sessions, newSession]
      }
    })

    const config = JSON.parse(updated.configJson) as EventConfig
    const newSession = config.sessions?.[config.sessions.length - 1]
    res.status(201).json({ session: newSession })
  } catch (error) {
    next(error)
  }
})

// 更新环节
router.patch('/:eventId/sessions/:sessionId', (req: Request, res: Response, next: NextFunction) => {
  try {
    const { name } = req.body
    const { eventId, sessionId } = req.params

    const updated = upsertConfig(eventId, (config) => {
      const sessions = config.sessions || []
      const index = sessions.findIndex(s => s.id === sessionId)
      if (index === -1) {
        throw createError(404, '环节不存在')
      }

      const updatedSessions = [...sessions]
      updatedSessions[index] = {
        ...updatedSessions[index],
        ...(name ? { name } : {})
      }

      return {
        ...config,
        sessions: updatedSessions
      }
    })

    const config = JSON.parse(updated.configJson) as EventConfig
    const session = config.sessions?.find(s => s.id === sessionId)
    res.json({ session })
  } catch (error) {
    next(error)
  }
})

// 删除环节
router.delete('/:eventId/sessions/:sessionId', (req: Request, res: Response, next: NextFunction) => {
  try {
    const { eventId, sessionId } = req.params

    upsertConfig(eventId, (config) => {
      const sessions = config.sessions || []
      return {
        ...config,
        sessions: sessions.filter(s => s.id !== sessionId)
      }
    })

    res.status(204).send()
  } catch (error) {
    next(error)
  }
})

// 添加模块到环节
router.post('/:eventId/sessions/:sessionId/modules', (req: Request, res: Response, next: NextFunction) => {
  try {
    const { type, name, config: moduleConfig } = req.body
    const { eventId, sessionId } = req.params

    if (!type || !name) {
      throw createError(400, '模块类型和名称不能为空')
    }

    const updated = upsertConfig(eventId, (config) => {
      const sessions = config.sessions || []
      const sessionIndex = sessions.findIndex(s => s.id === sessionId)
      if (sessionIndex === -1) {
        throw createError(404, '环节不存在')
      }

      const newModule: ModuleConfig = {
        id: nanoid(10),
        type,
        name,
        enabled: true,
        config: moduleConfig || {}
      } as ModuleConfig

      const updatedSessions = [...sessions]
      updatedSessions[sessionIndex] = {
        ...updatedSessions[sessionIndex],
        modules: [...updatedSessions[sessionIndex].modules, newModule]
      }

      return {
        ...config,
        sessions: updatedSessions
      }
    })

    const config = JSON.parse(updated.configJson) as EventConfig
    const session = config.sessions?.find(s => s.id === sessionId)
    const newModule = session?.modules[session.modules.length - 1]
    res.status(201).json({ module: newModule })
  } catch (error) {
    next(error)
  }
})

// 更新模块
router.patch('/:eventId/sessions/:sessionId/modules/:moduleId', (req: Request, res: Response, next: NextFunction) => {
  try {
    const { name, enabled, config: moduleConfig } = req.body
    const { eventId, sessionId, moduleId } = req.params

    const updated = upsertConfig(eventId, (config) => {
      const sessions = config.sessions || []
      const sessionIndex = sessions.findIndex(s => s.id === sessionId)
      if (sessionIndex === -1) {
        throw createError(404, '环节不存在')
      }

      const session = sessions[sessionIndex]
      const moduleIndex = session.modules.findIndex(m => m.id === moduleId)
      if (moduleIndex === -1) {
        throw createError(404, '模块不存在')
      }

      const updatedModules = [...session.modules]
      updatedModules[moduleIndex] = {
        ...updatedModules[moduleIndex],
        ...(name ? { name } : {}),
        ...(typeof enabled === 'boolean' ? { enabled } : {}),
        ...(moduleConfig ? { config: { ...updatedModules[moduleIndex].config, ...moduleConfig } } : {})
      } as ModuleConfig

      const updatedSessions = [...sessions]
      updatedSessions[sessionIndex] = {
        ...session,
        modules: updatedModules
      }

      return {
        ...config,
        sessions: updatedSessions
      }
    })

    const config = JSON.parse(updated.configJson) as EventConfig
    const session = config.sessions?.find(s => s.id === sessionId)
    const module = session?.modules.find(m => m.id === moduleId)
    res.json({ module })
  } catch (error) {
    next(error)
  }
})

// 删除模块
router.delete('/:eventId/sessions/:sessionId/modules/:moduleId', (req: Request, res: Response, next: NextFunction) => {
  try {
    const { eventId, sessionId, moduleId } = req.params

    upsertConfig(eventId, (config) => {
      const sessions = config.sessions || []
      const sessionIndex = sessions.findIndex(s => s.id === sessionId)
      if (sessionIndex === -1) {
        throw createError(404, '环节不存在')
      }

      const updatedSessions = [...sessions]
      updatedSessions[sessionIndex] = {
        ...updatedSessions[sessionIndex],
        modules: updatedSessions[sessionIndex].modules.filter(m => m.id !== moduleId)
      }

      return {
        ...config,
        sessions: updatedSessions
      }
    })

    res.status(204).send()
  } catch (error) {
    next(error)
  }
})

// POST /api/events/:eventId/clear-all-data - 清空所有数据（危险操作）
router.post('/:eventId/clear-all-data', (req: Request, res: Response, next: NextFunction) => {
  try {
    const { eventId } = req.params
    const event = selectEvent(eventId)
    if (!event) {
      throw createError(404, 'Event not found')
    }

    // 清空所有 sessions, flows, 以及相关的运行时数据
    const currentConfig = JSON.parse(event.configJson) as EventConfig
    const clearedConfig: EventConfig = {
      lightboard: currentConfig.lightboard || {
        shimmerDurationMs: 3200,
        shimmerPalette: ['#FDE68A', '#FEE2E2', '#FBCFE8', '#FDF2F8'],
        blessingTemplate: '百年好合',
        countdownSeconds: 5
      },
      race: currentConfig.race || {
        targetShakes: 80,
        countdownSeconds: 3,
        maxDurationSeconds: 20
      },
      prize: {
        mode: 'grid',
        gridSlots: Array.from({ length: 9 }).map((_, i) => ({
          id: `slot-${i + 1}`,
          title: '待配置',
          subtitle: '',
          weight: 1
        }))
      },
      flows: [],
      sessions: [],
      display: currentConfig.display
    }

    // 清空配置
    upsertConfig(eventId, () => clearedConfig)

    // 删除所有抽奖记录
    deleteAllDrawLogs(eventId)

    // 清空运行时状态（内存缓存）
    resetRuntime(eventId)

    res.json({
      success: true,
      message: '所有数据已清空'
    })
  } catch (error) {
    next(error)
  }
})

router.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    return next(err)
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({ error: 'Validation failed', details: err.flatten() })
    return
  }
  if (createError.isHttpError(err)) {
    res.status(err.status).json({ error: err.message })
    return
  }
  console.error(err)
  res.status(500).json({ error: 'Internal Server Error' })
})

export default router
