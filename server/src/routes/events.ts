import { Router, type NextFunction, type Request, type Response } from 'express'
import createError from 'http-errors'
import { z } from 'zod'
import {
  createEvent,
  listEvents,
  selectEvent,
  updateEvent
} from '../repositories/EventRepository.js'
import { buildEventState } from '../services/EventStateService.js'
import type { EventConfig, EventTheme } from '../types.js'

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
