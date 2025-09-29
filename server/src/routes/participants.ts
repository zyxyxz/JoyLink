import { Router, type NextFunction, type Request, type Response } from 'express'
import createError from 'http-errors'
import { z } from 'zod'
import {
  createParticipant,
  listByEvent,
  setOnline,
  updateParticipant
} from '../repositories/ParticipantRepository.js'

interface RouteParams {
  eventId: string
  participantId?: string
}

const router = Router({ mergeParams: true })

const participantInputSchema = z.object({
  displayName: z.string().min(1).max(40),
  lightColor: z.string().min(3).max(20),
  blessing: z.string().max(50).optional(),
  avatarUri: z.string().url().optional(),
  metadata: z.record(z.any()).optional()
})

router.get('/', (req: Request<RouteParams>, res: Response, next: NextFunction) => {
  try {
    const participants = listByEvent(req.params.eventId)
    res.json({ participants })
  } catch (error) {
    next(error)
  }
})

router.post('/', (req: Request<RouteParams>, res: Response, next: NextFunction) => {
  try {
    const payload = participantInputSchema.parse(req.body)
    const participant = createParticipant({
      eventId: req.params.eventId,
      displayName: payload.displayName,
      lightColor: payload.lightColor,
      blessing: payload.blessing,
      avatarUri: payload.avatarUri,
      metadata: payload.metadata
    })
    res.status(201).json({ participant })
  } catch (error) {
    next(error)
  }
})

router.patch(
  '/:participantId',
  (req: Request<RouteParams>, res: Response, next: NextFunction) => {
    try {
      const payload = participantInputSchema.partial().parse(req.body)
      const participant = updateParticipant(req.params.participantId!, payload)
      res.json({ participant })
    } catch (error) {
      next(error)
    }
  }
)

router.post(
  '/:participantId/online',
  (req: Request<RouteParams>, res: Response, next: NextFunction) => {
    try {
      const schema = z.object({ isOnline: z.boolean() })
      const payload = schema.parse(req.body)
      const participant = setOnline(req.params.participantId!, payload.isOnline)
      res.json({ participant })
    } catch (error) {
      next(error)
    }
  }
)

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
