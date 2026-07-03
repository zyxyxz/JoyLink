import { nanoid } from 'nanoid'
import { db } from '../db.js'
import { defaultEventConfig } from '../defaults.js'
import { migrateEventConfig, needsMigration } from '../utils/migration.js'
import type {
  EventConfig,
  EventRecord,
  EventTheme,
  FlowAudienceConfig,
  FlowPrizeConfig,
  FlowStep,
  InteractionStepConfig
} from '../types.js'

const insertEventStmt = db.prepare(
  'INSERT INTO events (id, name, theme, config_json) VALUES (?, ?, ?, ?)'
)

const selectEventStmt = db.prepare('SELECT * FROM events WHERE id = ?')
const listEventsStmt = db.prepare('SELECT * FROM events ORDER BY created_at DESC')
const updateEventStmt = db.prepare(
  'UPDATE events SET name = ?, theme = ?, config_json = ? WHERE id = ?'
)

export interface CreateEventInput {
  name: string
  theme: EventTheme
  config?: Partial<EventConfig>
}

export function createEvent(input: CreateEventInput): EventRecord {
  const id = nanoid(10)
  const baseConfig: EventConfig = {
    ...defaultEventConfig,
    ...input.config,
    prize: input.config?.prize
      ? { ...defaultEventConfig.prize, ...input.config.prize }
      : defaultEventConfig.prize,
    lightboard: { ...defaultEventConfig.lightboard, ...input.config?.lightboard },
    race: { ...defaultEventConfig.race, ...input.config?.race },
    flows: input.config?.flows
      ? normalizeFlows(input.config.flows)
      : defaultEventConfig.flows
  }
  insertEventStmt.run(id, input.name, input.theme, JSON.stringify(baseConfig))
  return selectEvent(id)
}

export function selectEvent(id: string): EventRecord {
  const row = selectEventStmt.get(id)
  if (!row) {
    throw new Error('Event not found')
  }
  const event = normalizeEventRecord(mapRow(row))

  // 自动迁移旧数据
  const config = JSON.parse(event.configJson) as EventConfig
  if (needsMigration(config)) {
    console.log(`[Migration] Migrating event ${id} from flows to sessions`)
    const migratedConfig = migrateEventConfig(config)
    const updated: EventRecord = {
      ...event,
      configJson: JSON.stringify(migratedConfig)
    }
    updateEvent(updated)
    return updated
  }

  return event
}

export function listEvents(): EventRecord[] {
  return listEventsStmt
    .all()
    .map((row) => normalizeEventRecord(mapRow(row)))
}

export function updateEvent(event: EventRecord): void {
  updateEventStmt.run(event.name, event.theme, event.configJson, event.id)
}

export function upsertConfig(
  eventId: string,
  mutate: (config: EventConfig) => EventConfig
): EventRecord {
  const current = selectEvent(eventId)
  const config = JSON.parse(current.configJson) as EventConfig
  const next = mutate(config)
  const updated: EventRecord = {
    ...current,
    configJson: JSON.stringify(next)
  }
  updateEvent(updated)
  return updated
}

function normalizeEventRecord(record: EventRecord): EventRecord {
  try {
    const parsed = record.configJson ? JSON.parse(record.configJson) : {}
    if (parsed && typeof parsed === 'object') {
      parsed.flows = normalizeFlows(parsed.flows)
      parsed.display = normalizeDisplay(parsed.display)
      return {
        ...record,
        configJson: JSON.stringify(parsed)
      }
    }
  } catch (error) {
    console.error('Failed to normalize event config', error)
  }
  return {
    ...record,
    configJson: JSON.stringify({ ...defaultEventConfig })
  }
}

function normalizeDisplay(display: unknown): EventConfig['display'] {
  const base = defaultEventConfig.display ?? {
    aspectRatio: '16:9',
    contentScale: 'standard',
    hiddenSections: {}
  }
  if (!display || typeof display !== 'object') {
    return { ...base }
  }
  const candidate = display as Record<string, unknown>
  const aspectRatio = typeof candidate.aspectRatio === 'string' && candidate.aspectRatio.trim()
    ? candidate.aspectRatio.trim()
    : base.aspectRatio
  const contentScale =
    candidate.contentScale === 'compact' || candidate.contentScale === 'standard' || candidate.contentScale === 'roomy'
      ? candidate.contentScale
      : base.contentScale
  const hiddenSectionsCandidate = candidate.hiddenSections
  const hiddenSections: Record<string, boolean> = {}
  if (hiddenSectionsCandidate && typeof hiddenSectionsCandidate === 'object') {
    ;['header', 'participants', 'footer', 'qr'].forEach((key) => {
      const value = (hiddenSectionsCandidate as Record<string, unknown>)[key]
      if (typeof value === 'boolean') {
        hiddenSections[key] = value
      }
    })
  }
  const fullscreenTiling = typeof candidate.fullscreenTiling === 'boolean'
    ? candidate.fullscreenTiling
    : base.fullscreenTiling
  return {
    aspectRatio,
    contentScale,
    hiddenSections: Object.keys(hiddenSections).length ? hiddenSections : base.hiddenSections,
    ...(fullscreenTiling !== undefined ? { fullscreenTiling } : {})
  }
}

function normalizeFlows(flows: unknown): FlowStep[] {
  if (!Array.isArray(flows)) {
    return []
  }
  return flows
    .map((flow) => normalizeFlowStep(flow))
    .filter((step): step is FlowStep => Boolean(step))
}

function normalizeFlowStep(flow: unknown): FlowStep | null {
  if (!flow || typeof flow !== 'object') {
    return null
  }
  const candidate = flow as Record<string, unknown>
  const id = typeof candidate.id === 'string' ? candidate.id : nanoid(10)
  const name = typeof candidate.name === 'string' ? candidate.name : '未命名环节'

  if (candidate.type === 'interaction' && typeof candidate.interaction === 'object') {
    const interaction = candidate.interaction as InteractionStepConfigInput
    return {
      id,
      type: 'interaction',
      name,
      interaction: normalizeInteraction(interaction)
    }
  }

  if (candidate.type === 'music' && typeof candidate.music === 'object') {
    const music = candidate.music as Record<string, unknown>
    const audioUrl = typeof music.audioUrl === 'string' ? music.audioUrl : ''
    if (!audioUrl) {
      return null
    }
    return {
      id,
      type: 'music',
      name,
      music: {
        audioUrl,
        loop: Boolean(music.loop),
        durationSeconds: toNumberOrUndefined(music.durationSeconds)
      }
    }
  }

  if (candidate.type === 'media' && typeof candidate.media === 'object') {
    const media = candidate.media as Record<string, unknown>
    const mode = media.mode === 'video' ? 'video' : 'image'
    return {
      id,
      type: 'media',
      name,
      media: {
        mode,
        imageUrl: typeof media.imageUrl === 'string' ? media.imageUrl : undefined,
        videoUrl: typeof media.videoUrl === 'string' ? media.videoUrl : undefined,
        audioUrl: typeof media.audioUrl === 'string' ? media.audioUrl : undefined,
        backgroundColor:
          typeof media.backgroundColor === 'string' ? media.backgroundColor : undefined,
        description: typeof media.description === 'string' ? media.description : undefined,
        fullScreen: media.fullScreen === true
      }
    }
  }

  if ('audience' in candidate && 'prize' in candidate) {
    const rounds = toNumber(candidate.rounds, 1)
    return {
      id,
      type: 'interaction',
      name,
      interaction: normalizeInteraction({
        rounds,
        audience: candidate.audience as FlowAudienceConfig,
        prize: candidate.prize as FlowPrizeConfig
      })
    }
  }

  return null
}

interface InteractionStepConfigInput {
  rounds?: unknown
  audience?: FlowAudienceConfig
  prize?: FlowPrizeConfig
}

function normalizeInteraction(input: InteractionStepConfigInput): InteractionStepConfig {
  return {
    rounds: Math.max(1, toNumber(input.rounds, 1)),
    audience: input.audience ?? { module: 'lightboard', config: {} },
    prize:
      input.prize ??
      ({
        module: 'grid',
        config: {
          gridSlots: defaultEventConfig.prize.gridSlots ?? []
        }
      } as FlowPrizeConfig)
  }
}

function toNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value === 'string') {
    const parsed = Number.parseInt(value, 10)
    if (Number.isFinite(parsed)) {
      return parsed
    }
  }
  return fallback
}

function toNumberOrUndefined(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value === 'string') {
    const parsed = Number.parseInt(value, 10)
    if (Number.isFinite(parsed)) {
      return parsed
    }
  }
  return undefined
}

function mapRow(row: any): EventRecord {
  return {
    id: row.id,
    name: row.name,
    theme: row.theme,
    configJson: row.config_json,
    createdAt: row.created_at
  }
}
