import { buildEventState } from './EventStateService.js'
import type {
  AudienceModuleType,
  EventState,
  FlowRuntime,
  FlowStep,
  MediaStepConfig,
  MusicStepConfig,
  ParticipantState,
  PrizeGridSlot,
  PrizeModuleType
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
}

type FlowRuntimeState = FlowRuntime

interface CurrentStepState {
  id: string
  type: FlowStep['type']
  name: string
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
  flow?: FlowRuntimeState
  currentStep?: CurrentStepState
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

  const moduleData = {
    ...baseModuleData
  }

  return {
    ...base,
    participants: enrichedParticipants,
    stage: runtime.stage,
    moduleData
  }
}
