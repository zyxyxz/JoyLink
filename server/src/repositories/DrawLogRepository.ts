import { nanoid } from 'nanoid'
import { db } from '../db.js'
import type { DrawLogRecord } from '../types.js'

const insertStmt = db.prepare(
  'INSERT INTO draw_logs (id, event_id, module, payload_json) VALUES (?, ?, ?, ?)'
)
const listStmt = db.prepare(
  'SELECT * FROM draw_logs WHERE event_id = ? ORDER BY created_at DESC LIMIT ?'
)
const deleteAllStmt = db.prepare(
  'DELETE FROM draw_logs WHERE event_id = ?'
)

export interface CreateDrawLogInput {
  eventId: string
  module: string
  payload: Record<string, unknown>
}

export function createDrawLog(input: CreateDrawLogInput): DrawLogRecord {
  const id = nanoid(12)
  insertStmt.run(id, input.eventId, input.module, JSON.stringify(input.payload))
  return {
    id,
    eventId: input.eventId,
    module: input.module,
    payloadJson: JSON.stringify(input.payload),
    createdAt: new Date().toISOString()
  }
}

export function listDrawLogs(eventId: string, limit = 20): DrawLogRecord[] {
  return listStmt.all(eventId, limit) as DrawLogRecord[]
}

export function deleteAllDrawLogs(eventId: string): void {
  deleteAllStmt.run(eventId)
}
