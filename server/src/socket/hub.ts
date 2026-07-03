import type { Server, Socket } from 'socket.io'
import createError from 'http-errors'
import {
  composeBroadcastState,
  getRuntime,
  getPrizeBoard,
  patchRuntime,
  setCurrentStep,
  setLastWinner,
  setRuntimeStage,
  setShowQr,
  setPrizeSlotRevealState,
  resetPrizeBoard,
  syncPrizeBoardSlots,
  updateFlowState,
  updateRaceState,
  updateSessionState,
  getTopPrizeBoardSlots
} from '../services/RuntimeStore.js'
import {
  createParticipant,
  findByAvatarUri,
  listByEvent,
  setOnline,
  updateParticipant
} from '../repositories/ParticipantRepository.js'
import { listPrizes } from '../repositories/PrizeRepository.js'
import { selectEvent, upsertConfig } from '../repositories/EventRepository.js'
import { createDrawLog } from '../repositories/DrawLogRepository.js'
import type {
  EventConfig,
  FlowAudienceConfig,
  FlowPrizeConfig,
  FlowStep,
  InteractionStepConfig,
  LightboardConfig,
  MediaStepConfig,
  MusicStepConfig,
  ParticipantRecord,
  PrizeGridSlot,
  PrizeGridSlotState,
  RaceConfig
} from '../types.js'

interface SocketData {
  role: 'admin' | 'screen' | 'mobile'
  eventId: string
  participantId?: string
}

interface FlowContext {
  flowId: string
}

type TimerKey =
  | 'lightboard'
  | 'raceCountdown'
  | 'raceTicker'
  | 'raceTimeout'
  | 'flowNextRound'

interface LightboardOptions {
  overrides?: Partial<LightboardConfig>
  flowContext?: FlowContext
}

interface PrizeGridOptions {
  slots?: PrizeGridSlot[]
  flowContext?: FlowContext
  winnerId?: string
  winnerName?: string
  replaceSlots?: boolean // 是否完全替换 slots（session 模式下为 true，避免混入其他 session 的数据）
}

interface PrizeRevealOptions {
  flowContext?: FlowContext
}

interface RaceOptions {
  overrides?: Partial<RaceConfig>
  flowContext?: FlowContext
}

type Role = SocketData['role']

const timerRegistry = new Map<string, Partial<Record<TimerKey, NodeJS.Timeout>>>()

function parseRole(role?: string | string[]): Role {
  if (typeof role !== 'string') {
    return 'mobile'
  }
  if (role === 'admin' || role === 'screen' || role === 'mobile') {
    return role
  }
  return 'mobile'
}

function roomName(eventId: string): string {
  return `event:${eventId}`
}

function participantRoomName(eventId: string, participantId: string): string {
  return `event:${eventId}:participant:${participantId}`
}

function ensureEvent(eventId?: string) {
  if (!eventId) {
    throw createError(400, 'Event ID required')
  }
  selectEvent(eventId)
  return eventId
}

function broadcastState(io: Server, eventId: string): void {
  const state = composeBroadcastState(eventId)
  io.to(roomName(eventId)).emit('event:state', state)
}

function broadcast(io: Server, eventId: string, event: string, payload?: unknown): void {
  io.to(roomName(eventId)).emit(event, payload)
}

function setTimer(
  eventId: string,
  key: TimerKey,
  handler: () => void,
  delayMs: number
): void {
  clearTimer(eventId, key)
  const timeout = setTimeout(() => {
    clearTimer(eventId, key)
    handler()
  }, delayMs)
  const bundle = timerRegistry.get(eventId) ?? {}
  bundle[key] = timeout
  timerRegistry.set(eventId, bundle)
}

function setIntervalTimer(
  eventId: string,
  key: TimerKey,
  handler: () => void,
  intervalMs: number
): void {
  clearTimer(eventId, key)
  const interval = setInterval(handler, intervalMs)
  const bundle = timerRegistry.get(eventId) ?? {}
  bundle[key] = interval
  timerRegistry.set(eventId, bundle)
}

function clearTimer(eventId: string, key: TimerKey): void {
  const bundle = timerRegistry.get(eventId)
  if (!bundle) return
  const timer = bundle[key]
  if (timer) {
    clearTimeout(timer)
    clearInterval(timer)
    delete bundle[key]
  }
  timerRegistry.set(eventId, bundle)
}

function clearAllTimers(eventId: string): void {
  const bundle = timerRegistry.get(eventId)
  if (!bundle) return
  ;(Object.keys(bundle) as TimerKey[]).forEach((key) => clearTimer(eventId, key))
}

function getEventConfig(eventId: string): EventConfig {
  const event = selectEvent(eventId)
  return JSON.parse(event.configJson) as EventConfig
}

function getFlowStep(eventId: string, stepId: string): FlowStep {
  const config = getEventConfig(eventId)
  const flows = config.flows ?? []
  const step = flows.find((item) => item.id === stepId)
  if (!step) {
    throw createError(404, '环节不存在或已删除')
  }
  return step
}

type InteractionStep = Extract<FlowStep, { type: 'interaction' }>

function hasInteractionConfig(
  step: FlowStep
): step is FlowStep & { interaction: InteractionStepConfig; name?: string } {
  return typeof (step as { interaction?: unknown }).interaction === 'object'
}

function hasLegacyInteraction(
  step: FlowStep
): step is FlowStep & {
  audience: FlowAudienceConfig
  prize: FlowPrizeConfig
  rounds?: number
  name?: string
} {
  return (step as { audience?: unknown }).audience !== undefined && (step as { prize?: unknown }).prize !== undefined
}

function ensureInteractionStep(step: FlowStep): InteractionStep {
  if (step.type === 'interaction') {
    return {
      ...step,
      interaction: {
        ...step.interaction,
        rounds: Math.max(1, step.interaction.rounds || 1)
      }
    }
  }

  if (hasInteractionConfig(step)) {
    const fallback = step.interaction
    return {
      id: step.id,
      type: 'interaction',
      name: step.name ?? '互动环节',
      interaction: {
        ...fallback,
        rounds: Math.max(1, fallback.rounds || 1)
      }
    }
  }

  if (hasLegacyInteraction(step)) {
    const legacyAudience = step.audience
    const legacyPrize = step.prize
    const legacyRounds = Math.max(1, Number.parseInt((step as any).rounds, 10) || 1)
    return {
      id: step.id,
      type: 'interaction',
      name: step.name ?? '互动环节',
      interaction: {
        rounds: legacyRounds,
        audience: legacyAudience,
        prize: legacyPrize
      }
    }
  }

  throw createError(400, '该环节不是互动玩法')
}

function computeSelectableSlotIds(
  boardSlots: PrizeGridSlotState[],
  runtimeState: ReturnType<typeof getRuntime>,
  candidateIds?: string[]
): string[] {
  const revealedSet = new Set(boardSlots.filter((slot) => slot.revealed).map((slot) => slot.id))
  if (candidateIds && candidateIds.length) {
    return candidateIds.filter((slotId) => !revealedSet.has(slotId))
  }
  if (
    runtimeState.flow &&
    runtimeState.flow.prizeModule === 'grid' &&
    runtimeState.flow.remainingSlots
  ) {
    return runtimeState.flow.remainingSlots
      .map((slot) => slot.id)
      .filter((slotId) => !revealedSet.has(slotId))
  }
  return boardSlots.filter((slot) => !slot.revealed).map((slot) => slot.id)
}

function chooseRandomParticipant(participants: ParticipantRecord[]): ParticipantRecord {
  const index = Math.floor(Math.random() * participants.length)
  return participants[index]
}

function toOnlineParticipants(eventId: string): ParticipantRecord[] {
  return listByEvent(eventId).filter(
    (participant) =>
      participant.isOnline === 1 && participant.avatarUri && participant.avatarUri.trim()
  )
}

function startLightboard(io: Server, eventId: string, options?: LightboardOptions): void {
  // 先进入扫码加入状态，而不是直接开始抽奖
  const runtime = getRuntime(eventId)
  const flow = runtime.flow && options?.flowContext ? runtime.flow : undefined

  setRuntimeStage(eventId, 'lightboard-joining', {
    module: 'lightboard',
    flowId: options?.flowContext?.flowId,
    flowRound: flow
      ? { current: flow.currentRound, total: flow.totalRounds, name: flow.name }
      : undefined
  })
  broadcastState(io, eventId)
}

function startLightboardCountdown(
  io: Server,
  eventId: string,
  options?: LightboardOptions
): void {
  const participants = toOnlineParticipants(eventId)
  if (!participants.length) {
    throw createError(400, '当前没有在线宾客，无法抽奖')
  }
  const baseConfig = getEventConfig(eventId).lightboard
  const config: LightboardConfig = {
    ...baseConfig,
    ...(options?.overrides ?? {})
  }
  const countdownMs = Math.max(1, config.countdownSeconds) * 1000
  const countdownEndsAt = Date.now() + countdownMs
  setLastWinner(eventId, undefined)
  const runtime = getRuntime(eventId)
  const flow = runtime.flow && options?.flowContext ? runtime.flow : undefined
  setRuntimeStage(eventId, 'lightboard-running', {
    module: 'lightboard',
    countdownEndsAt,
    palette: config.shimmerPalette,
    flowId: options?.flowContext?.flowId,
    flowRound: flow
      ? { current: flow.currentRound, total: flow.totalRounds, name: flow.name }
      : undefined
  })
  broadcast(io, eventId, 'lightboard:start', {
    countdownEndsAt,
    palette: config.shimmerPalette,
    shimmerDurationMs: config.shimmerDurationMs,
    flowId: options?.flowContext?.flowId
  })
  broadcastState(io, eventId)
  setTimer(eventId, 'lightboard', () => resolveLightboard(io, eventId, options), countdownMs)
}

function resolveLightboard(
  io: Server,
  eventId: string,
  options?: LightboardOptions
): void {
  const participants = toOnlineParticipants(eventId)
  if (!participants.length) {
    setRuntimeStage(eventId, 'idle')
    broadcastState(io, eventId)
    return
  }
  const winner = chooseRandomParticipant(participants)
  setLastWinner(eventId, {
    participantId: winner.id,
    displayName: winner.displayName,
    source: 'lightboard'
  })
  const runtime = getRuntime(eventId)
  const flow = runtime.flow && options?.flowContext ? runtime.flow : undefined
  setRuntimeStage(eventId, 'lightboard-winner', {
    module: 'lightboard',
    winnerId: winner.id,
    winnerName: winner.displayName,
    blessing: winner.blessing,
    lightColor: winner.lightColor,
    flowId: options?.flowContext?.flowId,
    flowRound: flow
      ? { current: flow.currentRound, total: flow.totalRounds, name: flow.name }
      : undefined
  })
  broadcast(io, eventId, 'lightboard:winner', {
    winnerId: winner.id,
    winnerName: winner.displayName,
    flowId: options?.flowContext?.flowId
  })
  io
    .to(participantRoomName(eventId, winner.id))
    .emit('lightboard:win', { winnerId: winner.id })
  broadcastState(io, eventId)
  createDrawLog({
    eventId,
    module: 'lightboard',
    payload: {
      winnerId: winner.id,
      winnerName: winner.displayName,
      flowId: options?.flowContext?.flowId
    }
  })
  if (options?.flowContext) {
    handleFlowWinner(io, eventId, winner, options.flowContext)
  }
}

function stopLightboard(io: Server, eventId: string): void {
  clearTimer(eventId, 'lightboard')
  setRuntimeStage(eventId, 'idle')
  broadcastState(io, eventId)
}

function startRace(io: Server, eventId: string, options?: RaceOptions): void {
  const participants = toOnlineParticipants(eventId)
  if (!participants.length) {
    throw createError(400, '当前没有在线宾客，无法开始赛跑')
  }
  const baseConfig = getEventConfig(eventId).race
  const config: RaceConfig = {
    ...baseConfig,
    ...(options?.overrides ?? {})
  }
  const countdownMs = Math.max(1, config.countdownSeconds) * 1000
  const countdownEndsAt = Date.now() + countdownMs
  const progressEntries = participants.map((participant) => [participant.id, 0])
  updateRaceState(eventId, () => ({
    targetShakes: config.targetShakes,
    progress: Object.fromEntries(progressEntries),
    finished: false,
    countdownEndsAt,
    flowId: options?.flowContext?.flowId
  }))
  setRuntimeStage(eventId, 'race-countdown', {
    module: 'race',
    countdownEndsAt,
    targetShakes: config.targetShakes,
    flowId: options?.flowContext?.flowId
  })
  setLastWinner(eventId, undefined)
  broadcast(io, eventId, 'race:start', {
    countdownEndsAt,
    targetShakes: config.targetShakes,
    flowId: options?.flowContext?.flowId
  })
  broadcastState(io, eventId)
  setTimer(eventId, 'raceCountdown', () => beginRace(io, eventId, options), countdownMs)
}

function beginRace(io: Server, eventId: string, options?: RaceOptions): void {
  const runtime = getRuntime(eventId)
  const race = runtime.race
  if (!race || race.finished) {
    return
  }
  const startedAt = Date.now()
  updateRaceState(eventId, (current) =>
    current
      ? {
          ...current,
          startedAt,
          finished: false
        }
      : current
  )
  setRuntimeStage(eventId, 'race-running', {
    module: 'race',
    startedAt,
    targetShakes: race.targetShakes,
    flowId: options?.flowContext?.flowId
  })
  broadcast(io, eventId, 'race:go', {
    startedAt,
    targetShakes: race.targetShakes,
    flowId: options?.flowContext?.flowId
  })
  broadcastState(io, eventId)
  setIntervalTimer(eventId, 'raceTicker', () => broadcastRaceProgress(io, eventId), 250)
  const baseConfig = getEventConfig(eventId).race
  const merged: RaceConfig = {
    ...baseConfig,
    ...(options?.overrides ?? {})
  }
  setTimer(
    eventId,
    'raceTimeout',
    () => finishRace(io, eventId, { reason: 'timeout' }),
    merged.maxDurationSeconds * 1000
  )
}

function broadcastRaceProgress(io: Server, eventId: string): void {
  const runtime = getRuntime(eventId)
  if (!runtime.race || runtime.race.finished) {
    return
  }
  io.to(roomName(eventId)).emit('race:progress', runtime.race.progress)
  broadcastState(io, eventId)
}

function registerRaceShake(io: Server, eventId: string, participantId: string): void {
  const runtime = getRuntime(eventId)
  const race = runtime.race
  if (!race || runtime.stage !== 'race-running' || race.finished) {
    return
  }
  if (!(participantId in race.progress)) {
    return
  }
  updateRaceState(eventId, (current) => {
    if (!current || current.finished) {
      return current
    }
    const currentValue = current.progress[participantId] ?? 0
    const nextValue = Math.min(current.targetShakes, currentValue + 1)
    const nextProgress = {
      ...current.progress,
      [participantId]: nextValue
    }
    const hasWinner = nextValue >= current.targetShakes
    return {
      ...current,
      progress: nextProgress,
      winners: hasWinner
        ? Array.from(new Set([...(current.winners ?? []), participantId]))
        : current.winners,
      finished: hasWinner
    }
  })
  const updated = getRuntime(eventId)
  const updatedRace = updated.race
  if (updatedRace?.finished && updatedRace.winners && updatedRace.winners.length > 0) {
    finishRace(io, eventId)
  } else {
    broadcastRaceProgress(io, eventId)
  }
}

function finishRace(
  io: Server,
  eventId: string,
  options?: { reason?: string }
): void {
  clearTimer(eventId, 'raceCountdown')
  clearTimer(eventId, 'raceTicker')
  clearTimer(eventId, 'raceTimeout')
  const runtime = getRuntime(eventId)
  const race = runtime.race
  if (!race) {
    setRuntimeStage(eventId, 'idle')
    broadcastState(io, eventId)
    return
  }
  const progressEntries = Object.entries(race.progress)
  const ranking = progressEntries.sort((a, b) => b[1] - a[1])
  const winners = race.winners && race.winners.length > 0 ? race.winners : ranking.map(([id]) => id).slice(0, 3)
  const participants = listByEvent(eventId)
  const topWinner = participants.find((participant) => participant.id === winners[0])
  if (topWinner) {
    setLastWinner(eventId, {
      participantId: topWinner.id,
      displayName: topWinner.displayName,
      source: 'race'
    })
  }
  updateRaceState(eventId, (current) =>
    current
      ? {
          ...current,
          finished: true,
          winners
        }
      : current
  )
  setRuntimeStage(eventId, 'race-finished', {
    module: 'race',
    winners,
    progress: race.progress,
    reason: options?.reason ?? 'completed',
    flowId: race.flowId
  })
  broadcast(io, eventId, 'race:finish', {
    winners,
    progress: race.progress,
    reason: options?.reason ?? 'completed',
    flowId: race.flowId
  })
  broadcastState(io, eventId)
  createDrawLog({
    eventId,
    module: 'race',
    payload: {
      winners,
      progress: race.progress,
      reason: options?.reason ?? 'completed',
      flowId: race.flowId
    }
  })
  if (topWinner && race.flowId) {
    const flow = runtime.flow
    if (flow && flow.id === race.flowId) {
      handleFlowWinner(io, eventId, topWinner, { flowId: race.flowId })
    }
  }
}

function stopRace(io: Server, eventId: string): void {
  clearAllTimers(eventId)
  updateRaceState(eventId, () => undefined)
  setRuntimeStage(eventId, 'idle')
  broadcastState(io, eventId)
}

function startPrizeGrid(io: Server, eventId: string, options?: PrizeGridOptions): void {
  const config = getEventConfig(eventId).prize
  const configSlots = config.gridSlots ?? []
  const optionSlots = options?.slots ?? []
  const candidateSlots = optionSlots.length ? optionSlots : configSlots
  if (!candidateSlots.length) {
    throw createError(400, '九宫格奖品未配置')
  }

  // 如果 replaceSlots 为 true（session 模式），完全替换 slots；否则合并（向后兼容）
  let board: { slots: PrizeGridSlotState[] }
  if (options?.replaceSlots) {
    // 完全替换模式：只保留传入的 slots，保留 revealed 状态
    const replacedSlots = optionSlots.map((slot, index) => ({
      id: slot.id,
      title: slot.title,
      subtitle: slot.subtitle,
      imageUri: slot.imageUri,
      weight: slot.weight,
      prizeId: slot.prizeId,
      position: index + 1,
      revealed: (slot as any).revealed ?? false
    }))
    patchRuntime(eventId, (state) => ({
      ...state,
      prizeBoard: { slots: replacedSlots }
    }))
    board = { slots: replacedSlots }
  } else {
    // 合并模式：向后兼容旧的行为
    board = syncPrizeBoardSlots(eventId, optionSlots.length ? optionSlots : configSlots)
  }
  const runtime = getRuntime(eventId)
  const flow = runtime.flow && options?.flowContext ? runtime.flow : undefined
  const candidateIds = optionSlots.length ? optionSlots.map((slot) => slot.id) : undefined
  const stageSlots = getTopPrizeBoardSlots(board.slots)
  const selectableSlotIds = computeSelectableSlotIds(stageSlots, runtime, candidateIds)

  if (!selectableSlotIds.length) {
    throw createError(400, '九宫格奖品已全部揭晓，请先重置再开启')
  }

  setRuntimeStage(eventId, 'prize-selection', {
    module: 'prize-grid',
    slots: stageSlots,
    selectableSlotIds,
    winnerId: options?.winnerId,
    winnerName: options?.winnerName,
    flowId: options?.flowContext?.flowId,
    flowRound: flow
      ? { current: flow.currentRound, total: flow.totalRounds, name: flow.name }
      : undefined
  })

  broadcast(io, eventId, 'prize:grid:start', {
    slots: stageSlots,
    selectableSlotIds,
    winnerId: options?.winnerId,
    flowId: options?.flowContext?.flowId
  })
  broadcastState(io, eventId)
}

function revealPrize(
  io: Server,
  eventId: string,
  participantId: string,
  slotId: string,
  options?: PrizeRevealOptions
): void {
  const runtime = getRuntime(eventId)
  if (runtime.stage !== 'prize-selection') {
    return
  }
  const config = getEventConfig(eventId)
  const board =
    getPrizeBoard(eventId) ??
    syncPrizeBoardSlots(eventId, config.prize.gridSlots ?? [])
  const targetSlot = board.slots.find((item) => item.id === slotId)
  if (!targetSlot) {
    throw createError(404, '奖品格不存在')
  }
  const updatedBoard = setPrizeSlotRevealState(eventId, targetSlot.id, true, targetSlot)
  const updatedSlot = updatedBoard.slots.find((item) => item.id === targetSlot.id)
  if (!updatedSlot) {
    throw createError(404, '奖品格不存在')
  }

  // 如果是 session 模式，保存状态到 session.data
  if (runtime.session) {
    updateSessionPrizeGridData(eventId, updatedBoard.slots, {
      participantId,
      slotId: updatedSlot.id,
      prize: updatedSlot,
      timestamp: Date.now()
    })
  }

  const stageSlots = getTopPrizeBoardSlots(updatedBoard.slots, updatedSlot.id)
  const selectableSlotIds = computeSelectableSlotIds(stageSlots, runtime)
  setRuntimeStage(eventId, 'prize-reveal', {
    module: 'prize-grid',
    slots: stageSlots,
    selectableSlotIds,
    selectedSlotId: updatedSlot.id,
    prize: updatedSlot,
    winnerId: participantId,
    flowId: options?.flowContext?.flowId
  })
  broadcast(io, eventId, 'prize:grid:reveal', {
    slot: updatedSlot,
    winnerId: participantId,
    flowId: options?.flowContext?.flowId
  })
  broadcastState(io, eventId)
  createDrawLog({
    eventId,
    module: 'prize-grid',
    payload: {
      winnerId: participantId,
      slotId: updatedSlot.id,
      prize: updatedSlot,
      flowId: options?.flowContext?.flowId
    }
  })
  if (options?.flowContext) {
    completeFlowRound(io, eventId, options.flowContext, updatedSlot)
  }
}

function stopPrize(io: Server, eventId: string): void {
  setRuntimeStage(eventId, 'idle')
  broadcastState(io, eventId)
}

function refreshPrizeStage(io: Server, eventId: string): void {
  const runtime = getRuntime(eventId)
  if (runtime.stage !== 'prize-selection' && runtime.stage !== 'prize-reveal') {
    broadcastState(io, eventId)
    return
  }
  const board = getPrizeBoard(eventId)
  if (!board) {
    broadcastState(io, eventId)
    return
  }
  const currentSelected = runtime.moduleData?.['selectedSlotId'] as string | undefined
  const stageSlots = getTopPrizeBoardSlots(board.slots, currentSelected)
  const selectableSlotIds = computeSelectableSlotIds(stageSlots, runtime)
  patchRuntime(eventId, (state) => ({
    ...state,
    moduleData: {
      ...state.moduleData,
      slots: stageSlots.map((slot) => ({ ...slot })),
      selectableSlotIds
    }
  }))
  broadcastState(io, eventId)
}

type MusicStep = Extract<FlowStep, { type: 'music' }>
type MediaStep = Extract<FlowStep, { type: 'media' }>

function startInteractionFlow(io: Server, eventId: string, step: InteractionStep): void {
  const interaction = step.interaction
  let remainingSlots: PrizeGridSlot[] | undefined
  const totalRounds = Math.max(1, interaction.rounds || 1)
  let prizeConfig: {
    gridSlots?: PrizeGridSlot[]
    fixedSequence?: PrizeGridSlot[]
    randomPool?: PrizeGridSlot[]
  } = {}
  switch (interaction.prize.module) {
    case 'grid': {
      const gridSlots = interaction.prize.config.gridSlots ?? []
      if (gridSlots.length < totalRounds) {
        throw createError(400, '九宫格奖品数量不足以覆盖玩法轮次')
      }
      prizeConfig = {
        gridSlots: gridSlots.map((slot) => ({ ...slot }))
      }
      remainingSlots = prizeConfig.gridSlots?.map((slot) => ({ ...slot }))
      break
    }
    case 'fixed': {
      const sequence = interaction.prize.config.sequence ?? []
      if (sequence.length < totalRounds) {
        throw createError(400, '指定奖品数量不足以覆盖玩法轮次')
      }
      prizeConfig = {
        fixedSequence: sequence.map((slot) => ({ ...slot }))
      }
      break
    }
    case 'random': {
      const pool = interaction.prize.config.pool ?? []
      if (pool.length < totalRounds) {
        throw createError(400, '奖品池数量不足以覆盖玩法轮次')
      }
      prizeConfig = {
        randomPool: pool.map((slot) => ({ ...slot }))
      }
      remainingSlots = prizeConfig.randomPool?.map((slot) => ({ ...slot }))
      break
    }
    default:
      throw createError(400, '不支持的奖品玩法')
  }
  updateFlowState(eventId, () => ({
    type: 'interaction',
    id: step.id,
    name: step.name,
    totalRounds,
    currentRound: 1,
    status: 'audience',
    audienceModule: interaction.audience.module,
    prizeModule: interaction.prize.module,
    audienceConfig: interaction.audience.config as Record<string, unknown> | undefined,
    prizeConfig,
    usedSlotIds: [],
    remainingSlots
  }))
  setCurrentStep(eventId, {
    id: step.id,
    type: 'interaction',
    name: step.name
  })
  setShowQr(eventId, true)
  broadcastState(io, eventId)
  launchFlowRound(io, eventId)
}

function startMusicStep(io: Server, eventId: string, step: MusicStep): void {
  setRuntimeStage(eventId, 'music-playing', {
    module: 'music',
    music: step.music
  })
  setCurrentStep(eventId, {
    id: step.id,
    type: 'music',
    name: step.name
  })
  setShowQr(eventId, false)
  broadcastState(io, eventId)
}

function startMediaStep(io: Server, eventId: string, step: MediaStep): void {
  setRuntimeStage(eventId, 'media-playing', {
    module: 'media',
    media: step.media
  })
  setCurrentStep(eventId, {
    id: step.id,
    type: 'media',
    name: step.name
  })
  setShowQr(eventId, false)
  broadcastState(io, eventId)
}

function startFlow(io: Server, eventId: string, flowId: string): void {
  const step = getFlowStep(eventId, flowId)
  const runtime = getRuntime(eventId)
  if (runtime.flow && runtime.flow.status !== 'completed') {
    throw createError(409, '已有玩法进行中，请先结束后再开始')
  }
  clearAllTimers(eventId)
  updateRaceState(eventId, () => undefined)
  if (step.type === 'interaction') {
    const interactionStep = ensureInteractionStep(step)
    startInteractionFlow(io, eventId, interactionStep)
    return
  }
  updateFlowState(eventId, () => undefined)
  switch (step.type) {
    case 'music':
      startMusicStep(io, eventId, step)
      return
    case 'media':
      startMediaStep(io, eventId, step)
      return
    default:
      throw createError(400, '不支持的环节类型')
  }
}

function launchFlowRound(io: Server, eventId: string): void {
  const runtime = getRuntime(eventId)
  const flow = runtime.flow
  if (!flow) {
    return
  }
  updateFlowState(eventId, (current) =>
    current
      ? {
          ...current,
          status: 'audience',
          currentWinnerId: undefined,
          currentWinnerName: undefined,
          currentPrize: undefined
        }
      : current
  )
  try {
    switch (flow.audienceModule) {
      case 'lightboard': {
        const overrides = (flow.audienceConfig as Partial<LightboardConfig> | undefined) ?? {}
        startLightboard(io, eventId, {
          overrides,
          flowContext: { flowId: flow.id }
        })
        break
      }
      case 'race': {
        const overrides = (flow.audienceConfig as Partial<RaceConfig> | undefined) ?? {}
        startRace(io, eventId, {
          overrides,
          flowContext: { flowId: flow.id }
        })
        break
      }
      default:
        throw createError(400, '不支持的观众玩法')
    }
  } catch (error) {
    updateFlowState(eventId, () => undefined)
    throw error
  }
}

function handleFlowWinner(
  io: Server,
  eventId: string,
  winner: ParticipantRecord,
  context: FlowContext
): void {
  updateFlowState(eventId, (current) => {
    if (!current || current.id !== context.flowId) {
      return current
    }
    return {
      ...current,
      status: 'awaiting-prize',
      currentWinnerId: winner.id,
      currentWinnerName: winner.displayName
    }
  })
  broadcastState(io, eventId)
  launchFlowPrize(io, eventId, context)
}

function launchFlowPrize(io: Server, eventId: string, context: FlowContext): void {
  const runtime = getRuntime(eventId)
  const flow = runtime.flow
  if (!flow || flow.id !== context.flowId) {
    return
  }
  if (!flow.currentWinnerId) {
    return
  }
  switch (flow.prizeModule) {
    case 'grid': {
      const slots = flow.remainingSlots ?? flow.prizeConfig?.gridSlots ?? []
      if (!slots.length) {
        completeFlowRound(io, eventId, context)
        return
      }
      startPrizeGrid(io, eventId, {
        slots,
        flowContext: context,
        winnerId: flow.currentWinnerId,
        winnerName: flow.currentWinnerName
      })
      break
    }
    case 'fixed': {
      const sequence = flow.prizeConfig?.fixedSequence ?? []
      const prize = sequence[flow.currentRound - 1]
      if (!prize) {
        throw createError(400, '指定奖品配置不足，无法继续玩法')
      }
      revealDirectPrize(io, eventId, flow.currentWinnerId, flow.currentWinnerName, prize, context, 'prize-fixed')
      break
    }
    case 'random': {
      const pool = flow.remainingSlots ?? flow.prizeConfig?.randomPool ?? []
      if (!pool.length) {
        completeFlowRound(io, eventId, context)
        return
      }
      const prize = pool[Math.floor(Math.random() * pool.length)]
      revealDirectPrize(io, eventId, flow.currentWinnerId, flow.currentWinnerName, prize, context, 'prize-random')
      break
    }
    default:
      throw createError(400, '不支持的奖品玩法')
  }
}

function revealDirectPrize(
  io: Server,
  eventId: string,
  winnerId: string,
  winnerName: string | undefined,
  prize: PrizeGridSlot,
  context: FlowContext,
  logModule: string
): void {
  const runtime = getRuntime(eventId)
  const flow = runtime.flow && runtime.flow.id === context.flowId ? runtime.flow : undefined
  setRuntimeStage(eventId, 'prize-reveal', {
    module: 'prize-direct',
    prize,
    winnerId,
    winnerName,
    selectedSlotId: prize.id,
    flowId: context.flowId,
    flowRound: flow
      ? { current: flow.currentRound, total: flow.totalRounds, name: flow.name }
      : undefined
  })
  broadcast(io, eventId, 'prize:grid:reveal', {
    slot: prize,
    winnerId,
    flowId: context.flowId
  })
  broadcastState(io, eventId)
  createDrawLog({
    eventId,
    module: logModule,
    payload: {
      winnerId,
      winnerName,
      prize,
      flowId: context.flowId
    }
  })
  completeFlowRound(io, eventId, context, prize)
}

function completeFlowRound(
  io: Server,
  eventId: string,
  context: FlowContext,
  revealedSlot?: PrizeGridSlot
): void {
  const runtime = getRuntime(eventId)
  const flow = runtime.flow
  if (!flow || flow.id !== context.flowId) {
    return
  }
  let remainingSlots = flow.remainingSlots
  if (flow.prizeModule === 'grid' || flow.prizeModule === 'random') {
    const source = flow.remainingSlots ?? (flow.prizeModule === 'grid'
      ? flow.prizeConfig?.gridSlots
      : flow.prizeConfig?.randomPool) ?? []
    remainingSlots = source.filter((slot) => slot.id !== revealedSlot?.id)
  }
  updateFlowState(eventId, (current) => {
    if (!current || current.id !== context.flowId) {
      return current
    }
    return {
      ...current,
      status: 'revealing',
      usedSlotIds:
        revealedSlot && revealedSlot.id
          ? Array.from(new Set([...current.usedSlotIds, revealedSlot.id]))
          : current.usedSlotIds,
      remainingSlots,
      currentPrize: revealedSlot ?? current.currentPrize
    }
  })
  broadcastState(io, eventId)
  const updated = getRuntime(eventId).flow
  if (!updated || updated.id !== context.flowId) {
    return
  }
  let hasMoreRounds = updated.currentRound < updated.totalRounds
  if (updated.prizeModule === 'grid' || updated.prizeModule === 'random') {
    hasMoreRounds = hasMoreRounds && (updated.remainingSlots?.length ?? 0) > 0
  }
  if (hasMoreRounds) {
    updateFlowState(eventId, (current) =>
      current && current.id === context.flowId
        ? {
            ...current,
            currentRound: current.currentRound + 1
          }
        : current
    )
    setTimer(eventId, 'flowNextRound', () => launchFlowRound(io, eventId), 3500)
  } else {
    updateFlowState(eventId, (current) =>
      current && current.id === context.flowId
        ? {
            ...current,
            status: 'completed'
          }
        : current
    )
    setTimer(eventId, 'flowNextRound', () => {
      setRuntimeStage(eventId, 'idle')
      updateFlowState(eventId, () => undefined)
      setShowQr(eventId, false)
      setCurrentStep(eventId, undefined)
      broadcast(io, eventId, 'flow:complete', { flowId: context.flowId })
      broadcastState(io, eventId)
    }, 2500)
  }
}

function stopFlow(io: Server, eventId: string): void {
  clearTimer(eventId, 'flowNextRound')
  clearTimer(eventId, 'lightboard')
  clearTimer(eventId, 'raceCountdown')
  clearTimer(eventId, 'raceTicker')
  clearTimer(eventId, 'raceTimeout')
  updateFlowState(eventId, () => undefined)
  updateRaceState(eventId, () => undefined)
  setRuntimeStage(eventId, 'idle')
  setShowQr(eventId, false)
  setCurrentStep(eventId, undefined)
  broadcastState(io, eventId)
}

// ============ 新的 Session 管理函数 ============

function updateSessionPrizeGridData(
  eventId: string,
  slots: PrizeGridSlotState[],
  selection: {
    participantId: string
    slotId: string
    prize: PrizeGridSlotState
    timestamp: number
  }
): void {
  const runtime = getRuntime(eventId)
  const session = runtime.session
  if (!session) return

  updateSessionState(eventId, (current) => {
    if (!current) return current

    const currentData = current.data.prizeGrid || { slots: [], selections: [] }

    return {
      ...current,
      data: {
        ...current.data,
        prizeGrid: {
          slots: slots.map(s => ({ ...s })),
          selections: [...currentData.selections, selection]
        }
      }
    }
  })

  // 同时保存到数据库（更新 event config 中的 session data）
  const config = getEventConfig(eventId)
  if (config.sessions) {
    const sessionIndex = config.sessions.findIndex(s => s.id === session.id)
    if (sessionIndex >= 0) {
      const updatedSessions = [...config.sessions]
      updatedSessions[sessionIndex] = {
        ...updatedSessions[sessionIndex],
        data: {
          ...updatedSessions[sessionIndex].data,
          prizeGrid: {
            slots: slots.map(s => ({ ...s })),
            selections: [...(updatedSessions[sessionIndex].data?.prizeGrid?.selections || []), selection]
          }
        }
      }

      upsertConfig(eventId, (cfg) => ({
        ...cfg,
        sessions: updatedSessions
      }))
    }
  }
}

function startSession(io: Server, eventId: string, sessionId: string): void {
  const config = getEventConfig(eventId)
  const session = config.sessions?.find(s => s.id === sessionId)
  if (!session) {
    throw createError(404, '环节不存在')
  }

  const runtime = getRuntime(eventId)
  if (runtime.session) {
    throw createError(409, '已有环节运行中，请先停止')
  }

  // 初始化 session 运行时状态
  updateSessionState(eventId, () => ({
    id: session.id,
    name: session.name,
    data: session.data ?? {}
  }))

  setShowQr(eventId, true)
  broadcastState(io, eventId)
}

function stopSession(io: Server, eventId: string): void {
  clearAllTimers(eventId)
  updateSessionState(eventId, () => undefined)
  updateRaceState(eventId, () => undefined)
  setRuntimeStage(eventId, 'idle')
  setShowQr(eventId, false)
  broadcastState(io, eventId)
}

function startModule(io: Server, eventId: string, moduleId: string): void {
  const runtime = getRuntime(eventId)
  const session = runtime.session
  if (!session) {
    throw createError(400, '请先启动环节')
  }

  const config = getEventConfig(eventId)
  const sessionConfig = config.sessions?.find(s => s.id === session.id)
  if (!sessionConfig) {
    throw createError(404, '环节配置不存在')
  }

  const module = sessionConfig.modules.find(m => m.id === moduleId)
  if (!module) {
    throw createError(404, '模块不存在')
  }

  if (!module.enabled) {
    throw createError(400, '模块已禁用')
  }

  // 更新 session 的 activeModule
  updateSessionState(eventId, (current) =>
    current
      ? {
          ...current,
          activeModuleId: moduleId,
          activeModuleType: module.type
        }
      : current
  )

  // 根据模块类型启动相应的模块
  switch (module.type) {
    case 'lightboard':
      startLightboard(io, eventId, {
        overrides: module.config
      })
      break
    case 'race':
      startRace(io, eventId, {
        overrides: module.config
      })
      break
    case 'prize-grid':
      // 使用 session 的 prizeGrid 数据中的 slots，如果没有则使用配置初始化
      const prizeGridConfig = module.config as any
      const configSlots = prizeGridConfig?.gridSlots || []

      if (configSlots.length === 0) {
        throw createError(400, '九宫格奖品未配置')
      }

      // 如果 session.data.prizeGrid.slots 已存在（已有保存的状态），使用它
      const existingSessionSlots = session.data.prizeGrid?.slots
      let slotsToUse: any[]

      // 验证已有数据是否匹配当前配置
      const configSlotIds = new Set(configSlots.map((s: any) => s.id))
      const existingSlotIds = existingSessionSlots?.map((s: any) => s.id) || []
      const dataMatchesConfig = existingSessionSlots &&
        existingSessionSlots.length === configSlots.length &&
        existingSlotIds.every((id: string) => configSlotIds.has(id))

      if (existingSessionSlots && existingSessionSlots.length > 0 && dataMatchesConfig) {
        // 已有状态且数据匹配，直接使用（保持 revealed 状态）
        console.log('[startModule] Using existing session slots with states')
        slotsToUse = existingSessionSlots.map(s => ({
          id: s.id,
          title: s.title,
          subtitle: s.subtitle,
          imageUri: s.imageUri,
          weight: s.weight,
          prizeId: s.prizeId,
          revealed: s.revealed
        }))
      } else {
        // 数据不匹配或首次启动，重新初始化
        if (existingSessionSlots && existingSessionSlots.length > 0) {
          console.log('[startModule] Existing data does not match config, reinitializing')
        } else {
          console.log('[startModule] Initializing prize-grid with config, all covered')
        }
        slotsToUse = configSlots.map((slot: any) => ({
          id: slot.id,
          title: slot.title,
          subtitle: slot.subtitle || '',
          imageUri: slot.imageUri,
          weight: slot.weight || 1,
          prizeId: slot.prizeId,
          revealed: false // 默认全部盖上
        }))

        // 保存初始状态到 session.data
        updateSessionState(eventId, (current) =>
          current
            ? {
                ...current,
                data: {
                  ...current.data,
                  prizeGrid: {
                    slots: slotsToUse,
                    selections: []
                  }
                }
              }
            : current
        )

        // 同时保存到数据库
        upsertConfig(eventId, (cfg) => {
          const sessions = cfg.sessions || []
          const sessionIndex = sessions.findIndex(s => s.id === session.id)
          if (sessionIndex >= 0) {
            const updatedSessions = [...sessions]
            updatedSessions[sessionIndex] = {
              ...updatedSessions[sessionIndex],
              data: {
                ...updatedSessions[sessionIndex].data,
                prizeGrid: {
                  slots: slotsToUse,
                  selections: []
                }
              }
            }
            return { ...cfg, sessions: updatedSessions }
          }
          return cfg
        })
      }

      // 启动九宫格，传入带状态的 slots
      console.log('[startModule] Starting prize-grid with', slotsToUse.length, 'slots')
      startPrizeGrid(io, eventId, { slots: slotsToUse, replaceSlots: true })
      break
    case 'music':
      setRuntimeStage(eventId, 'music-playing', {
        module: 'music',
        music: module.config
      })
      broadcastState(io, eventId)
      break
    case 'media':
      setRuntimeStage(eventId, 'media-playing', {
        module: 'media',
        media: module.config
      })
      broadcastState(io, eventId)
      break
    default:
      throw createError(400, '不支持的模块类型')
  }
}

function stopModule(io: Server, eventId: string): void {
  const runtime = getRuntime(eventId)
  if (runtime.session) {
    updateSessionState(eventId, (current) =>
      current
        ? {
            ...current,
            activeModuleId: undefined,
            activeModuleType: undefined
          }
        : current
    )
  }

  clearAllTimers(eventId)
  updateRaceState(eventId, () => undefined)
  setRuntimeStage(eventId, 'idle')
  broadcastState(io, eventId)
}

export function setupSocket(io: Server): void {
  io.on('connection', (socket: Socket) => {
    try {
      const eventId = ensureEvent(socket.handshake.query.eventId as string | undefined)
      const role = parseRole(socket.handshake.query.role)
      socket.data = { eventId, role } satisfies SocketData
      socket.join(roomName(eventId))
      if (role !== 'mobile') {
        broadcastState(io, eventId)
      }
    } catch (error) {
      console.error('Socket connection rejected', error)
      socket.emit('toast', { type: 'error', message: '无法加入活动' })
      socket.disconnect(true)
      return
    }

    socket.on('participant:join', (payload, ack) => {
      const { eventId } = socket.data as SocketData
      try {
        // 强制要求微信授权信息
        if (!payload.avatarUri || !payload.avatarUri.trim()) {
          console.warn('[participant:join] Rejected: missing WeChat avatar')
          ack?.({ error: 'wechat_auth_required' })
          return
        }

        // 检查是否已存在相同微信用户（相同 avatarUri）
        const existing = findByAvatarUri(eventId, payload.avatarUri)

        let participant: ParticipantRecord
        if (existing) {
          // 已存在，更新信息并设为在线
          console.log('[participant:join] Reusing existing participant:', existing.id)
          participant = updateParticipant(existing.id, {
            displayName: payload.displayName,
            blessing: payload.blessing,
            lightColor: payload.lightColor,
            avatarUri: payload.avatarUri,
            metadata: payload.metadata
          })
          setOnline(existing.id, true)
        } else {
          // 新用户，创建记录
          participant = createParticipant({
            eventId,
            displayName: payload.displayName,
            blessing: payload.blessing,
            lightColor: payload.lightColor,
            avatarUri: payload.avatarUri,
            metadata: payload.metadata
          })
        }

        socket.data.participantId = participant.id
        socket.join(participantRoomName(eventId, participant.id))
        broadcastState(io, eventId)
        ack?.({ participant })
      } catch (error) {
        console.error(error)
        ack?.({ error: 'unable_to_join' })
      }
    })

    socket.on('participant:update', (payload, ack) => {
      const data = socket.data as SocketData
      if (!data.participantId) {
        ack?.({ error: 'not_joined' })
        return
      }
      try {
        const participant = updateParticipant(data.participantId, payload)
        broadcastState(io, data.eventId)
        ack?.({ participant })
      } catch (error) {
        ack?.({ error: 'update_failed' })
      }
    })

    socket.on('module:trigger', (payload, ack) => {
      const data = socket.data as SocketData
      if (data.role !== 'admin') {
        ack?.({ error: 'not_allowed' })
        return
      }
      try {
        switch (payload.module) {
          case 'lightboard':
            if (payload.action === 'start') {
              startLightboard(io, data.eventId)
            } else {
              stopLightboard(io, data.eventId)
            }
            break
          case 'race':
            if (payload.action === 'start') {
              startRace(io, data.eventId)
            } else {
              stopRace(io, data.eventId)
            }
            break
          case 'prize-grid':
            if (payload.action === 'start') {
              startPrizeGrid(io, data.eventId)
            } else {
              stopPrize(io, data.eventId)
            }
            break
          default:
            throw createError(400, '未知的互动模块')
        }
        ack?.({ ok: true })
      } catch (error) {
        console.error(error)
        const message = error instanceof Error ? error.message : '操作失败'
        socket.emit('toast', { type: 'error', message })
        ack?.({ error: message })
      }
    })

    socket.on('prize:grid:board:update', (payload, ack) => {
      const data = socket.data as SocketData
      if (data.role !== 'admin') {
        ack?.({ error: 'not_allowed' })
        return
      }
      try {
        const body = (payload ?? {}) as { action?: string; slotId?: string }
        const { action, slotId } = body
        if (!action) {
          throw createError(400, '缺少操作类型')
        }

        // Get slots from session data (if in session mode) or global config (backwards compatibility)
        const runtime = getRuntime(data.eventId)
        const activeSession = runtime.session
        let configSlots: any[] = []

        if (activeSession && activeSession.data.prizeGrid?.slots) {
          // Session mode: use session's slots
          configSlots = activeSession.data.prizeGrid.slots
        } else {
          // Global config mode (backwards compatibility)
          const prizeConfig = getEventConfig(data.eventId).prize
          configSlots = prizeConfig.gridSlots ?? []
        }

        switch (action) {
          case 'reset': {
            resetPrizeBoard(data.eventId, configSlots)
            break
          }
          case 'cover':
          case 'reveal': {
            if (!slotId || typeof slotId !== 'string') {
              throw createError(400, '缺少奖品格 ID')
            }
            const board = getPrizeBoard(data.eventId)
            const slotDetails =
              board?.slots.find((slot) => slot.id === slotId) ??
              configSlots.find((slot) => slot.id === slotId)
            if (!slotDetails) {
              throw createError(404, '奖品格不存在')
            }
            const revealed = action === 'reveal'
            setPrizeSlotRevealState(data.eventId, slotId, revealed, slotDetails)

            // Save updated state to session.data in database
            if (activeSession) {
              const updatedBoard = getPrizeBoard(data.eventId)
              if (updatedBoard) {
                // Update session state (runtime)
                updateSessionState(data.eventId, (current) =>
                  current ? {
                    ...current,
                    data: {
                      ...current.data,
                      prizeGrid: {
                        slots: updatedBoard.slots,
                        selections: current.data.prizeGrid?.selections || []
                      }
                    }
                  } : current
                )

                // Save to database
                upsertConfig(data.eventId, (cfg) => {
                  const sessions = cfg.sessions || []
                  const sessionIndex = sessions.findIndex(s => s.id === activeSession.id)
                  if (sessionIndex >= 0) {
                    const updatedSessions = [...sessions]
                    updatedSessions[sessionIndex] = {
                      ...updatedSessions[sessionIndex],
                      data: {
                        ...updatedSessions[sessionIndex].data,
                        prizeGrid: {
                          slots: updatedBoard.slots,
                          selections: updatedSessions[sessionIndex].data?.prizeGrid?.selections || []
                        }
                      }
                    }
                    return { ...cfg, sessions: updatedSessions }
                  }
                  return cfg
                })
              }
            }
            break
          }
          default:
            throw createError(400, '未知的九宫格操作')
        }

        refreshPrizeStage(io, data.eventId)
        ack?.({ ok: true })
      } catch (error) {
        console.error(error)
        const message = error instanceof Error ? error.message : '操作失败'
        ack?.({ error: message })
      }
    })

    socket.on('flow:start', (payload, ack) => {
      const data = socket.data as SocketData
      if (data.role !== 'admin') {
        ack?.({ error: 'not_allowed' })
        return
      }
      try {
        startFlow(io, data.eventId, payload.flowId)
        ack?.({ ok: true })
      } catch (error) {
        console.error(error)
        const message = error instanceof Error ? error.message : '玩法启动失败'
        socket.emit('toast', { type: 'error', message })
        ack?.({ error: message })
      }
    })

    socket.on('flow:stop', (_payload, ack) => {
      const data = socket.data as SocketData
      if (data.role !== 'admin') {
        ack?.({ error: 'not_allowed' })
        return
      }
      stopFlow(io, data.eventId)
      ack?.({ ok: true })
    })

    socket.on('screen:qr:set', (payload: { show: boolean } | undefined, ack) => {
      const data = socket.data as SocketData
      if (data.role !== 'admin') {
        ack?.({ error: 'not_allowed' })
        return
      }
      const show = Boolean(payload?.show)
      setShowQr(data.eventId, show)
      broadcastState(io, data.eventId)
      ack?.({ ok: true, show })
    })

    socket.on('race:shake', () => {
      const data = socket.data as SocketData
      if (!data.participantId) return
      registerRaceShake(io, data.eventId, data.participantId)
    })

    socket.on('prize:grid:pick', (payload, ack) => {
      const data = socket.data as SocketData
      if (!data.participantId) {
        ack?.({ error: 'not_joined' })
        return
      }
      const runtime = getRuntime(data.eventId)
      const flow = runtime.flow
      if (flow && flow.currentWinnerId && data.participantId !== flow.currentWinnerId) {
        ack?.({ error: 'not_flow_winner' })
        return
      }
      try {
        revealPrize(io, data.eventId, data.participantId, payload.slotId, {
          flowContext: flow ? { flowId: flow.id } : undefined
        })
        ack?.({ ok: true })
      } catch (error) {
        const message = error instanceof Error ? error.message : '选择失败'
        ack?.({ error: message })
      }
    })

    socket.on('prize:list', (ack) => {
      const data = socket.data as SocketData
      try {
        const prizes = listPrizes(data.eventId)
        ack?.({ prizes })
      } catch (error) {
        ack?.({ error: 'unable_to_fetch_prizes' })
      }
    })

    socket.on('session:start', (payload, ack) => {
      const data = socket.data as SocketData
      if (data.role !== 'admin') {
        ack?.({ error: 'not_allowed' })
        return
      }
      try {
        const { sessionId } = payload
        if (!sessionId) {
          throw createError(400, '缺少环节 ID')
        }
        startSession(io, data.eventId, sessionId)
        ack?.({ ok: true })
      } catch (error) {
        console.error(error)
        const message = error instanceof Error ? error.message : '启动环节失败'
        socket.emit('toast', { type: 'error', message })
        ack?.({ error: message })
      }
    })

    socket.on('session:stop', (_payload, ack) => {
      const data = socket.data as SocketData
      if (data.role !== 'admin') {
        ack?.({ error: 'not_allowed' })
        return
      }
      stopSession(io, data.eventId)
      ack?.({ ok: true })
    })

    socket.on('module:start', (payload, ack) => {
      const data = socket.data as SocketData
      if (data.role !== 'admin') {
        ack?.({ error: 'not_allowed' })
        return
      }
      try {
        const { moduleId } = payload
        if (!moduleId) {
          throw createError(400, '缺少模块 ID')
        }
        startModule(io, data.eventId, moduleId)
        ack?.({ ok: true })
      } catch (error) {
        console.error(error)
        const message = error instanceof Error ? error.message : '启动模块失败'
        socket.emit('toast', { type: 'error', message })
        ack?.({ error: message })
      }
    })

    socket.on('module:stop', (_payload, ack) => {
      const data = socket.data as SocketData
      if (data.role !== 'admin') {
        ack?.({ error: 'not_allowed' })
        return
      }
      stopModule(io, data.eventId)
      ack?.({ ok: true })
    })

    // 灯牌抽奖控制：显示二维码和宾客加入
    socket.on('lightboard:show-qr', (_payload, ack) => {
      const data = socket.data as SocketData
      if (data.role !== 'admin') {
        ack?.({ error: 'not_allowed' })
        return
      }
      try {
        setRuntimeStage(data.eventId, 'lightboard-joining', {
          module: 'lightboard'
        })
        setShowQr(data.eventId, true)
        broadcastState(io, data.eventId)
        ack?.({ ok: true })
      } catch (error) {
        console.error(error)
        const message = error instanceof Error ? error.message : '操作失败'
        ack?.({ error: message })
      }
    })

    // 灯牌抽奖控制：手动开始抽奖（闪烁）
    socket.on('lightboard:manual-start', (_payload, ack) => {
      const data = socket.data as SocketData
      if (data.role !== 'admin') {
        ack?.({ error: 'not_allowed' })
        return
      }
      try {
        const participants = toOnlineParticipants(data.eventId)
        if (!participants.length) {
          throw createError(400, '当前没有在线宾客，无法抽奖')
        }
        const config = getEventConfig(data.eventId).lightboard
        setRuntimeStage(data.eventId, 'lightboard-running', {
          module: 'lightboard',
          palette: config.shimmerPalette,
          manualMode: true // 标记为手动模式，不自动倒计时
        })
        broadcast(io, data.eventId, 'lightboard:start', {
          palette: config.shimmerPalette,
          shimmerDurationMs: config.shimmerDurationMs,
          manualMode: true
        })
        broadcastState(io, data.eventId)
        ack?.({ ok: true })
      } catch (error) {
        console.error(error)
        const message = error instanceof Error ? error.message : '启动失败'
        ack?.({ error: message })
      }
    })

    // 灯牌抽奖控制：手动停止抽奖（选出获奖人）
    socket.on('lightboard:manual-stop', (_payload, ack) => {
      const data = socket.data as SocketData
      if (data.role !== 'admin') {
        ack?.({ error: 'not_allowed' })
        return
      }
      try {
        const runtime = getRuntime(data.eventId)
        if (runtime.stage !== 'lightboard-running') {
          throw createError(400, '当前不在抽奖中')
        }
        const participants = toOnlineParticipants(data.eventId)
        if (!participants.length) {
          throw createError(400, '没有可选的宾客')
        }
        const winner = chooseRandomParticipant(participants)
        const config = getEventConfig(data.eventId).lightboard
        setLastWinner(data.eventId, {
          participantId: winner.id,
          displayName: winner.displayName,
          source: 'lightboard'
        })
        setRuntimeStage(data.eventId, 'lightboard-winner', {
          module: 'lightboard',
          winnerId: winner.id,
          winnerName: winner.displayName,
          blessing: winner.blessing,
          lightColor: winner.lightColor
        })
        broadcast(io, data.eventId, 'lightboard:winner', {
          winnerId: winner.id,
          winnerName: winner.displayName
        })
        io
          .to(participantRoomName(data.eventId, winner.id))
          .emit('lightboard:win', { winnerId: winner.id })
        broadcastState(io, data.eventId)
        createDrawLog({
          eventId: data.eventId,
          module: 'lightboard',
          payload: {
            winnerId: winner.id,
            winnerName: winner.displayName
          }
        })
        ack?.({ ok: true })
      } catch (error) {
        console.error(error)
        const message = error instanceof Error ? error.message : '停止失败'
        ack?.({ error: message })
      }
    })

    // 灯牌抽奖控制：倒计时开始抽奖
    socket.on('lightboard:countdown-start', (payload, ack) => {
      const data = socket.data as SocketData
      if (data.role !== 'admin') {
        ack?.({ error: 'not_allowed' })
        return
      }
      try {
        const { countdownSeconds } = payload || {}
        startLightboardCountdown(io, data.eventId, {
          overrides: countdownSeconds ? { countdownSeconds } : undefined
        })
        ack?.({ ok: true })
      } catch (error) {
        console.error(error)
        const message = error instanceof Error ? error.message : '启动失败'
        ack?.({ error: message })
      }
    })

    socket.on('disconnect', () => {
      const data = socket.data as SocketData
      if (data?.participantId) {
        try {
          setOnline(data.participantId, false)
        } catch (error) {
          console.error('Failed to mark offline', error)
        }
        broadcastState(io, data.eventId)
      }
    })
  })
}
