import { Router, type NextFunction, type Request, type Response } from 'express'
import createError from 'http-errors'
import { z } from 'zod'
import {
  createPrize,
  decrementPrizeStock,
  deletePrize,
  listPrizes,
  updatePrize
} from '../repositories/PrizeRepository.js'

interface RouteParams {
  eventId: string
  prizeId?: string
}

const router = Router({ mergeParams: true })

const prizeSchema = z.object({
  title: z.string().min(1).max(60),
  description: z.string().max(120).optional(),
  imageUri: z.string().url().optional(),
  prizeType: z.enum(['fixed', 'grid']).default('fixed'),
  stock: z.number().int().min(0).optional(),
  weight: z.number().int().min(1).max(100).optional(),
  metadata: z.record(z.any()).optional()
})

router.get('/', (req: Request<RouteParams>, res: Response, next: NextFunction) => {
  try {
    const prizes = listPrizes(req.params.eventId)
    res.json({ prizes })
  } catch (error) {
    next(error)
  }
})

router.post('/', (req: Request<RouteParams>, res: Response, next: NextFunction) => {
  try {
    const payload = prizeSchema.parse(req.body)
    const prize = createPrize({
      eventId: req.params.eventId,
      title: payload.title,
      description: payload.description,
      imageUri: payload.imageUri,
      prizeType: payload.prizeType,
      stock: payload.stock,
      weight: payload.weight,
      metadata: payload.metadata
    })
    res.status(201).json({ prize })
  } catch (error) {
    next(error)
  }
})

router.patch(
  '/:prizeId',
  (req: Request<RouteParams>, res: Response, next: NextFunction) => {
    try {
      const payload = prizeSchema.partial().parse(req.body)
      const prize = updatePrize(req.params.prizeId!, payload)
      res.json({ prize })
    } catch (error) {
      next(error)
    }
  }
)

router.post(
  '/:prizeId/decrement',
  (req: Request<RouteParams>, res: Response, next: NextFunction) => {
    try {
      const prize = decrementPrizeStock(req.params.prizeId!)
      res.json({ prize })
    } catch (error) {
      next(error)
    }
  }
)

router.delete(
  '/:prizeId',
  (req: Request<RouteParams>, res: Response, next: NextFunction) => {
    try {
      deletePrize(req.params.prizeId!)
      res.status(204).send()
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
