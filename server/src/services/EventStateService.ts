import { listByEvent as listParticipants } from '../repositories/ParticipantRepository.js'
import { selectEvent } from '../repositories/EventRepository.js'
import type {
  EventConfig,
  EventState,
  ParticipantRecord,
  ParticipantState
} from '../types.js'

function mapParticipant(record: ParticipantRecord): ParticipantState {
  const metadata = record.metadataJson ? JSON.parse(record.metadataJson) : {}
  const extra =
    metadata && typeof metadata === 'object' ? (metadata as Record<string, unknown>) : {}
  return {
    id: record.id,
    displayName: record.displayName,
    lightColor: record.lightColor,
    blessing: record.blessing || undefined,
    avatarUri: record.avatarUri || undefined,
    isOnline: record.isOnline === 1,
    ...extra
  }
}

export function buildEventState(eventId: string): EventState {
  const event = selectEvent(eventId)
  const config = JSON.parse(event.configJson) as EventConfig
  const participants = listParticipants(eventId).map(mapParticipant)
  return {
    event: {
      id: event.id,
      name: event.name,
      theme: event.theme,
      config
    },
    participants,
    stage: 'idle'
  }
}
