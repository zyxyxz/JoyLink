import { buildEventState } from './EventStateService.js'
import type {
  AudienceModuleType,
  EventState,
  FlowRuntime,
  FlowStep,
  MediaStepConfig,
  ModuleType,
  MusicStepConfig,
  ParticipantState,
  PrizeGridSlot,
  PrizeGridSlotState,
  PrizeModuleType,
  SessionData,
  SessionRuntime
} from '../types.js'

type ModuleData = Record<string, unknown>

interface RaceRuntimeState {
  targetShakes: number
  progress: Record<string, number>
  finished: boolean
  startedAt?: number
  countdownEndsAt?: number
  winners?: string[]
  flowId?: string
  sessionId?: string
}

type FlowRuntimeState = FlowRuntime

interface CurrentStepState {
  id: string
  type: FlowStep['type']
  name: string
}

interface PrizeBoardRuntimeState {
  slots: PrizeGridSlotState[]
}

interface RuntimeState {
  stage: EventState['stage']
  moduleData: ModuleData
  updatedAt: number
  lastWinner?: {
    participantId: string
    displayName: string
    source: 'lightboard' | 'race' | 'manual'
  }
  race?: RaceRuntimeState
  flow?: FlowRuntimeState  // 保留用于向后兼容
  session?: SessionRuntime  // 新的 session 状态
  currentStep?: CurrentStepState
  prizeBoard?: PrizeBoardRuntimeState
}

const runtimeState = new Map<string, RuntimeState>()

function ensureRuntime(eventId: string): RuntimeState {
  if (!runtimeState.has(eventId)) {
    runtimeState.set(eventId, {
      stage: 'idle',
      moduleData: {},
      updatedAt: Date.now()
    })
  }
  return runtimeState.get(eventId) as RuntimeState
}

export function getRuntime(eventId: string): RuntimeState {
  return ensureRuntime(eventId)
}

export function patchRuntime(
  eventId: string,
  updater: (state: RuntimeState) => RuntimeState
): RuntimeState {
  const current = ensureRuntime(eventId)
  const next = updater(current)
  runtimeState.set(eventId, { ...next, updatedAt: Date.now() })
  return runtimeState.get(eventId) as RuntimeState
}

export function setRuntimeStage(
  eventId: string,
  stage: RuntimeState['stage'],
  moduleData: ModuleData = {}
): RuntimeState {
  return patchRuntime(eventId, (state) => ({
    ...state,
    stage,
    moduleData: {
      ...(state.moduleData?.['showQr'] !== undefined ? { showQr: state.moduleData.showQr } : {}),
      ...moduleData
    }
  }))
}

export function setLastWinner(
  eventId: string,
  winner?: RuntimeState['lastWinner']
): RuntimeState {
  return patchRuntime(eventId, (state) => ({
    ...state,
    lastWinner: winner
  }))
}

export function updateRaceState(
  eventId: string,
  updater: (race: RaceRuntimeState | undefined) => RaceRuntimeState | undefined
): RuntimeState {
  return patchRuntime(eventId, (state) => ({
    ...state,
    race: updater(state.race)
  }))
}

export function updateFlowState(
  eventId: string,
  updater: (flow: FlowRuntimeState | undefined) => FlowRuntimeState | undefined
): RuntimeState {
  return patchRuntime(eventId, (state) => ({
    ...state,
    flow: updater(state.flow)
  }))
}

export function updateSessionState(
  eventId: string,
  updater: (session: SessionRuntime | undefined) => SessionRuntime | undefined
): RuntimeState {
  return patchRuntime(eventId, (state) => ({
    ...state,
    session: updater(state.session)
  }))
}

export function setCurrentStep(
  eventId: string,
  step: CurrentStepState | undefined
): RuntimeState {
  return patchRuntime(eventId, (state) => ({
    ...state,
    currentStep: step
  }))
}

export function setShowQr(eventId: string, show: boolean): RuntimeState {
  return patchRuntime(eventId, (state) => ({
    ...state,
    moduleData: {
      ...state.moduleData,
      showQr: show
    }
  }))
}

function clonePrizeBoard(board?: PrizeBoardRuntimeState): PrizeBoardRuntimeState | undefined {
  if (!board) {
    return undefined
  }
  return {
    slots: board.slots.map((slot) => ({ ...slot }))
  }
}

function normalizeBoardSlots(slots: PrizeGridSlotState[]): PrizeGridSlotState[] {
  return slots
    .map((slot) => ({ ...slot }))
    .sort((a, b) => {
      if (a.position !== b.position) {
        return a.position - b.position
      }
      return a.id.localeCompare(b.id)
    })
    .map((slot, index) => ({ ...slot, position: index + 1 }))
}

export function getTopPrizeBoardSlots(
  slots: PrizeGridSlotState[],
  highlightId?: string,
  limit = 9
): PrizeGridSlotState[] {
  const sorted = normalizeBoardSlots(slots)
  if (!sorted.length) {
    return []
  }
  const result: PrizeGridSlotState[] = []
  for (const slot of sorted) {
    result.push({ ...slot })
    if (result.length === limit) {
      break
    }
  }
  if (highlightId && !result.some((slot) => slot.id === highlightId)) {
    const highlight = sorted.find((slot) => slot.id === highlightId)
    if (highlight) {
      if (result.length >= limit) {
        result[result.length - 1] = { ...highlight }
      } else {
        result.push({ ...highlight })
      }
      result.sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
    }
  }
  return result.slice(0, limit)
}

function mergeBoardSlots(
  currentSlots: PrizeGridSlotState[],
  nextSlots: PrizeGridSlot[]
): PrizeGridSlotState[] {
  const map = new Map<string, PrizeGridSlotState>()
  currentSlots.forEach((slot) => {
    map.set(slot.id, { ...slot })
  })
  nextSlots.forEach((slot, index) => {
    const existing = map.get(slot.id)
    const position = existing?.position ?? index + 1
    map.set(slot.id, {
      id: slot.id,
      title: slot.title,
      subtitle: slot.subtitle,
      imageUri: slot.imageUri,
      weight: slot.weight,
      prizeId: slot.prizeId,
      position,
      revealed: existing?.revealed ?? false
    })
  })
  return normalizeBoardSlots(Array.from(map.values()))
}

function withPrizeBoard(
  eventId: string,
  mutator: (board: PrizeBoardRuntimeState) => PrizeBoardRuntimeState
): PrizeBoardRuntimeState {
  const updated = patchRuntime(eventId, (state) => {
    const current: PrizeBoardRuntimeState = state.prizeBoard
      ? { slots: state.prizeBoard.slots.map((slot) => ({ ...slot })) }
      : { slots: [] }
    const next = mutator(current)
    return {
      ...state,
      prizeBoard: {
        slots: normalizeBoardSlots(next.slots)
      }
    }
  })
  return clonePrizeBoard(updated.prizeBoard) ?? { slots: [] }
}

export function getPrizeBoard(eventId: string): PrizeBoardRuntimeState | undefined {
  const runtime = getRuntime(eventId)
  return clonePrizeBoard(runtime.prizeBoard)
}

export function syncPrizeBoardSlots(
  eventId: string,
  slots: PrizeGridSlot[]
): PrizeBoardRuntimeState {
  return withPrizeBoard(eventId, (current) => ({
    slots: mergeBoardSlots(current.slots, slots)
  }))
}

export function resetPrizeBoard(
  eventId: string,
  slots: PrizeGridSlot[]
): PrizeBoardRuntimeState {
  const normalized = slots.map((slot, index) => ({
    id: slot.id,
    title: slot.title,
    subtitle: slot.subtitle,
    imageUri: slot.imageUri,
    weight: slot.weight,
    prizeId: slot.prizeId,
    position: index + 1,
    revealed: false
  }))
  return withPrizeBoard(eventId, () => ({ slots: normalized }))
}

export function setPrizeSlotRevealState(
  eventId: string,
  slotId: string,
  revealed: boolean,
  slotDetails?: PrizeGridSlot
): PrizeBoardRuntimeState {
  return withPrizeBoard(eventId, (current) => {
    const slotsMap = new Map<string, PrizeGridSlotState>()
    current.slots.forEach((slot) => {
      slotsMap.set(slot.id, { ...slot })
    })
    if (!slotsMap.has(slotId) && slotDetails) {
      slotsMap.set(slotId, {
        id: slotDetails.id,
        title: slotDetails.title,
        subtitle: slotDetails.subtitle,
        imageUri: slotDetails.imageUri,
        weight: slotDetails.weight,
        prizeId: slotDetails.prizeId,
        position: slotsMap.size + 1,
        revealed: false
      })
    }
    const target = slotsMap.get(slotId)
    if (!target) {
      return current
    }
    slotsMap.set(slotId, {
      ...target,
      ...(slotDetails
        ? {
            title: slotDetails.title,
            subtitle: slotDetails.subtitle,
            imageUri: slotDetails.imageUri,
            weight: slotDetails.weight,
            prizeId: slotDetails.prizeId
          }
        : {}),
      revealed
    })
    return { slots: Array.from(slotsMap.values()) }
  })
}

export function resetRuntime(eventId: string): void {
  runtimeState.delete(eventId)
}

export function composeBroadcastState(eventId: string): EventState {
  const base = buildEventState(eventId)
  const runtime = ensureRuntime(eventId)
  const baseModuleData: ModuleData = {
    ...runtime.moduleData,
    ...(runtime.lastWinner ? { lastWinner: runtime.lastWinner } : {}),
    ...(runtime.race ? { race: runtime.race } : {}),
    ...(runtime.flow ? { flow: runtime.flow } : {}),
    ...(runtime.session ? { session: runtime.session } : {}),
    ...(runtime.currentStep ? { currentStep: runtime.currentStep } : {})
  }
  const enrichedParticipants: ParticipantState[] = base.participants.map((participant) => {
    const progress = runtime.race?.progress?.[participant.id]
    const isWinner =
      runtime.lastWinner?.participantId === participant.id ||
      (runtime.moduleData?.['winnerId'] as string | undefined) === participant.id ||
      runtime.flow?.currentWinnerId === participant.id
    return {
      ...participant,
      ...(progress !== undefined ? { progress } : {}),
      ...(isWinner ? { isWinner: true } : {})
    }
  })

  const moduleData: ModuleData = {
    ...baseModuleData
  }

  if (runtime.prizeBoard) {
    moduleData.prizeBoard = {
      slots: runtime.prizeBoard.slots.map((slot) => ({ ...slot }))
    }
  }

  return {
    ...base,
    participants: enrichedParticipants,
    stage: runtime.stage,
    moduleData
  }
}
