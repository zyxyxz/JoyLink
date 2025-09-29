import { nanoid } from 'nanoid'
import { db } from '../db.js'
import type { PrizeRecord } from '../types.js'

const insertStmt = db.prepare(
  `INSERT INTO prizes (
     id, event_id, title, description, image_uri, prize_type, stock, weight, metadata_json
   ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
)

const listByEventStmt = db.prepare('SELECT * FROM prizes WHERE event_id = ? ORDER BY created_at ASC')
const updateStockStmt = db.prepare('UPDATE prizes SET stock = ? WHERE id = ?')
const selectPrizeStmt = db.prepare('SELECT * FROM prizes WHERE id = ?')
const updatePrizeStmt = db.prepare(
  `UPDATE prizes SET title = ?, description = ?, image_uri = ?, prize_type = ?, stock = ?, weight = ?, metadata_json = ?
   WHERE id = ?`
)
const deletePrizeStmt = db.prepare('DELETE FROM prizes WHERE id = ?')

export interface CreatePrizeInput {
  eventId: string
  title: string
  description?: string
  imageUri?: string
  prizeType: 'fixed' | 'grid'
  stock?: number
  weight?: number
  metadata?: Record<string, unknown>
}

export function createPrize(input: CreatePrizeInput): PrizeRecord {
  const id = nanoid(12)
  insertStmt.run(
    id,
    input.eventId,
    input.title,
    input.description || null,
    input.imageUri || null,
    input.prizeType,
    input.stock ?? 1,
    input.weight ?? 1,
    input.metadata ? JSON.stringify(input.metadata) : null
  )
  return selectPrize(id)
}

export function listPrizes(eventId: string): PrizeRecord[] {
  return listByEventStmt.all(eventId) as PrizeRecord[]
}

export function selectPrize(id: string): PrizeRecord {
  const record = selectPrizeStmt.get(id) as PrizeRecord | undefined
  if (!record) {
    throw new Error('Prize not found')
  }
  return record
}

export function updatePrize(
  id: string,
  payload: Partial<Omit<CreatePrizeInput, 'eventId'>>
): PrizeRecord {
  const current = selectPrize(id)
  updatePrizeStmt.run(
    payload.title ?? current.title,
    payload.description ?? current.description,
    payload.imageUri ?? current.imageUri,
    payload.prizeType ?? current.prizeType,
    payload.stock ?? current.stock,
    payload.weight ?? current.weight,
    payload.metadata ? JSON.stringify(payload.metadata) : current.metadataJson,
    id
  )
  return selectPrize(id)
}

export function decrementPrizeStock(id: string): PrizeRecord {
  const prize = selectPrize(id)
  const nextStock = Math.max(0, prize.stock - 1)
  updateStockStmt.run(nextStock, id)
  return selectPrize(id)
}

export function deletePrize(id: string): void {
  deletePrizeStmt.run(id)
}
