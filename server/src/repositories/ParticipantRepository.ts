import { nanoid } from 'nanoid'
import { db } from '../db.js'
import type { ParticipantRecord } from '../types.js'

const insertStmt = db.prepare(
  `INSERT INTO participants (
     id, event_id, display_name, light_color, blessing, avatar_uri, is_online, metadata_json
   ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
)

const participantColumns = `
  id,
  event_id as eventId,
  display_name as displayName,
  light_color as lightColor,
  blessing,
  avatar_uri as avatarUri,
  is_online as isOnline,
  metadata_json as metadataJson,
  created_at as createdAt
`

const listByEventStmt = db.prepare(
  `SELECT ${participantColumns}
     FROM participants
    WHERE event_id = ?
    ORDER BY created_at ASC`
)

const updateOnlineStmt = db.prepare('UPDATE participants SET is_online = ? WHERE id = ?')

const updateParticipantStmt = db.prepare(
  `UPDATE participants
     SET display_name = ?, light_color = ?, blessing = ?, avatar_uri = ?, metadata_json = ?
   WHERE id = ?`
)

const selectParticipantStmt = db.prepare(
  `SELECT ${participantColumns} FROM participants WHERE id = ?`
)

const findByAvatarUriStmt = db.prepare(
  `SELECT ${participantColumns} FROM participants WHERE event_id = ? AND avatar_uri = ? LIMIT 1`
)

export interface CreateParticipantInput {
  eventId: string
  displayName: string
  lightColor: string
  blessing?: string
  avatarUri?: string
  metadata?: Record<string, unknown>
}

export function createParticipant(input: CreateParticipantInput): ParticipantRecord {
  const id = nanoid(12)
  insertStmt.run(
    id,
    input.eventId,
    input.displayName,
    input.lightColor,
    input.blessing || null,
    input.avatarUri || null,
    1,
    input.metadata ? JSON.stringify(input.metadata) : null
  )
  return selectParticipant(id)
}

export function listByEvent(eventId: string): ParticipantRecord[] {
  return listByEventStmt.all(eventId) as ParticipantRecord[]
}

export function selectParticipant(id: string): ParticipantRecord {
  const participant = selectParticipantStmt.get(id) as ParticipantRecord | undefined
  if (!participant) {
    throw new Error('Participant not found')
  }
  return participant
}

export function updateParticipant(
  id: string,
  payload: Partial<Omit<CreateParticipantInput, 'eventId'>>
): ParticipantRecord {
  const current = selectParticipant(id)
  updateParticipantStmt.run(
    payload.displayName ?? current.displayName,
    payload.lightColor ?? current.lightColor,
    payload.blessing ?? current.blessing,
    payload.avatarUri ?? current.avatarUri,
    payload.metadata ? JSON.stringify(payload.metadata) : current.metadataJson,
    id
  )
  return selectParticipant(id)
}

export function setOnline(id: string, isOnline: boolean): ParticipantRecord {
  updateOnlineStmt.run(isOnline ? 1 : 0, id)
  return selectParticipant(id)
}

export function findByAvatarUri(eventId: string, avatarUri: string): ParticipantRecord | null {
  const participant = findByAvatarUriStmt.get(eventId, avatarUri) as
    | ParticipantRecord
    | undefined
  return participant || null
}
