import { useCallback, useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import QRCode from 'react-qr-code'
import { motion } from 'framer-motion'
import { useEventSocket } from '../../hooks/useEventSocket.ts'
import { api } from '../../utils/api.ts'
import { SessionForm } from '../../components/SessionForm.tsx'
import type {
  AudienceModuleType,
  EventState,
  FlowRuntime,
  FlowStep,
  FlowAudienceConfig,
  FlowPrizeConfig,
  ParticipantState,
  PrizeGridSlot,
  PrizeGridSlotState,
  PrizeModuleType,
  DisplayConfig,
  DisplayContentScale,
  GameSession,
  SessionRuntime
} from '../../types.ts'
import './admin-event.css'

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}-${crypto.randomUUID()}`
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 11)}`
}

const AUDIENCE_OPTIONS: Array<{ value: AudienceModuleType; label: string }> = [
  { value: 'lightboard', label: '灯牌抽奖' },
  { value: 'race', label: '摇一摇赛跑' }
]

const PRIZE_OPTIONS: Array<{ value: PrizeModuleType; label: string }> = [
  { value: 'grid', label: '九宫格抽礼' },
  { value: 'fixed', label: '指定奖品' },
  { value: 'random', label: '随机礼物池' }
]

function createDefaultGridSlots(): PrizeGridSlot[] {
  return Array.from({ length: 9 }).map((_, index) => ({
    id: generateId(`slot${index + 1}`),
    title: `礼物 ${index + 1}`,
    subtitle: '',
    weight: 1
  }))
}

function createDefaultSequence(rounds: number): PrizeGridSlot[] {
  return Array.from({ length: rounds }).map((_, index) => ({
    id: generateId(`fixed${index + 1}`),
    title: `指定礼物 ${index + 1}`,
    subtitle: '',
    weight: 1
  }))
}

function createDefaultPool(): PrizeGridSlot[] {
  return Array.from({ length: 9 }).map((_, index) => ({
    id: generateId(`pool${index + 1}`),
    title: `候选礼物 ${index + 1}`,
    subtitle: '',
    weight: 1
  }))
}

function ensureSequenceLength(sequence: PrizeGridSlot[], length: number, prefix: string, label: string): PrizeGridSlot[] {
  const next = [...sequence]
  while (next.length < length) {
    const index = next.length + 1
    next.push({
      id: generateId(`${prefix}${index}`),
      title: `${label} ${index}`,
      subtitle: '',
      weight: 1
    })
  }
  return next
}

function normalizeGridSlotsForForm(
  slots: PrizeGridSlot[] | undefined,
  targetLength = 9,
  label = '礼物'
): PrizeGridSlot[] {
  const base = (slots ?? []).map((slot, index) => ({
    id: slot.id || generateId(`grid${index + 1}`),
    title: slot.title || `${label} ${index + 1}`,
    subtitle: slot.subtitle ?? '',
    weight: slot.weight ?? 1
  }))
  const next = [...base]
  while (next.length < targetLength) {
    const index = next.length + 1
    next.push({
      id: generateId(`grid${index}`),
      title: `${label} ${index}`,
      subtitle: '',
      weight: 1
    })
  }
  return next
}

type ModalType = 'interaction' | 'music' | 'media'

const DISPLAY_RATIO_PRESETS = ['16:9', '21:9', '4:3', '3:1'] as const
const CONTENT_SCALE_OPTIONS: DisplayContentScale[] = ['compact', 'standard', 'roomy']
const CONTENT_SCALE_LABELS: Record<DisplayContentScale, string> = {
  compact: '紧凑',
  standard: '标准',
  roomy: '宽松'
}

interface DisplayFormState {
  presetRatio: string
  customRatio: string
  contentScale: DisplayContentScale
  hideHeader: boolean
  hideParticipants: boolean
  hideFooter: boolean
  hideQr: boolean
  fullscreenTiling: boolean
}

interface FlowFormState {
  name: string
  rounds: number
  audienceModule: AudienceModuleType
  lightboard: {
    paletteInput: string
    blessingTemplate: string
    countdownSeconds: number
    shimmerDurationMs: number
  }
  race: {
    targetShakes: number
    countdownSeconds: number
    maxDurationSeconds: number
  }
  prizeModule: PrizeModuleType
  gridSlots: PrizeGridSlot[]
  fixedSequence: PrizeGridSlot[]
  randomPool: PrizeGridSlot[]
  music: {
    audioUrl: string
    loop: boolean
    durationSeconds?: number
  }
  media: {
    mode: 'image' | 'video'
    imageUrl: string
    videoUrl: string
    audioUrl: string
    backgroundColor: string
    description: string
    fullScreen: boolean
  }
}

function sanitizeAspectRatio(input: string | undefined, fallback = '16:9'): string | null {
  if (!input) {
    return fallback
  }
  const trimmed = input.trim()
  const ratioMatch = trimmed.match(/^([0-9]+(?:\.[0-9]+)?)\s*:\s*([0-9]+(?:\.[0-9]+)?)$/)
  if (!ratioMatch) {
    return null
  }
  const width = Number.parseFloat(ratioMatch[1])
  const height = Number.parseFloat(ratioMatch[2])
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null
  }
  return `${width}:${height}`
}

function createInitialFlowForm(): FlowFormState {
  return {
    name: '',
    rounds: 3,
    audienceModule: 'lightboard',
    lightboard: {
      paletteInput: '#FDE68A,#FEE2E2,#FBCFE8,#FDF2F8',
      blessingTemplate: '甜甜蜜蜜，永结同心',
      countdownSeconds: 5,
      shimmerDurationMs: 3200
    },
    race: {
      targetShakes: 80,
      countdownSeconds: 3,
      maxDurationSeconds: 20
    },
    prizeModule: 'grid',
    gridSlots: createDefaultGridSlots(),
    fixedSequence: createDefaultSequence(3),
    randomPool: createDefaultPool(),
    music: {
      audioUrl: '',
      loop: false,
      durationSeconds: undefined
    },
    media: {
      mode: 'image',
      imageUrl: '',
      videoUrl: '',
      audioUrl: '',
      backgroundColor: '#000000',
      description: '',
      fullScreen: false
    }
  }
}

function ShareCard({ title, link }: { title: string; link: string }) {
  return (
    <div className="share-card">
      <h3>{title}</h3>
      <div className="qr-wrapper">
        <QRCode value={link} size={140} fgColor="#2f1741" bgColor="#fffaf5" />
      </div>
      <p className="share-link">{link}</p>
    </div>
  )
}

function ParticipantsPanel({ state, participants }: { state?: EventState; participants: ParticipantState[] }) {
  const raceTarget = (state?.moduleData?.race as { targetShakes?: number } | undefined)?.targetShakes
  const isRaceRunning = state?.stage === 'race-running' || state?.stage === 'race-finished'
  return (
    <div className="panel">
      <header>
        <h2>实时宾客</h2>
        <span>{participants.length} 人加入</span>
      </header>
      <div className="participants-grid">
        {participants.length === 0 ? (
          <p className="panel-empty">等待宾客扫码加入…</p>
        ) : (
          participants.map((participant) => (
            <motion.div
              key={participant.id}
              className="participant-chip"
              data-winner={participant.isWinner ? 'yes' : undefined}
              style={{ '--chip-color': participant.lightColor } as CSSProperties}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
            >
              <strong>{participant.displayName}</strong>
              {participant.blessing ? <span>{participant.blessing}</span> : null}
              {isRaceRunning && typeof participant.progress === 'number' && raceTarget ? (
                <>
                  <div className="race-progress">
                    <div
                      className="race-progress-bar"
                      style={{ width: `${Math.min(100, (participant.progress / raceTarget) * 100)}%` }}
                    />
                  </div>
                  <span className="race-progress-value">
                    {participant.progress} / {raceTarget}
                  </span>
                </>
              ) : null}
              {participant.isWinner ? (
                <span className="winner-tag">本轮赢家</span>
              ) : null}
            </motion.div>
          ))
        )}
      </div>
    </div>
  )
}

export function AdminEvent() {
  const { eventId } = useParams<{ eventId: string }>()
  const { connected, connecting, error, state, socket } = useEventSocket({
    eventId,
    role: 'admin'
  })
  const [toast, setToast] = useState<{ message: string; type?: string } | null>(null)
  const [now, setNow] = useState(Date.now())
  const [localFlows, setLocalFlows] = useState<FlowStep[]>([])
  const [localSessions, setLocalSessions] = useState<GameSession[]>([])
  const [flowError, setFlowError] = useState<string | null>(null)
  const [isSavingFlow, setIsSavingFlow] = useState(false)
  const [flowForm, setFlowForm] = useState<FlowFormState>(createInitialFlowForm())
  const [editingFlowIndex, setEditingFlowIndex] = useState<number | null>(null)
  const [isModalOpen, setModalOpen] = useState(false)
  const [modalType, setModalType] = useState<ModalType>('interaction')
  const [isSessionFormOpen, setSessionFormOpen] = useState(false)
  const [editingSession, setEditingSession] = useState<GameSession | undefined>(undefined)
  const [displayForm, setDisplayForm] = useState<DisplayFormState>({
    presetRatio: DISPLAY_RATIO_PRESETS[0],
    customRatio: '',
    contentScale: 'standard',
    hideHeader: false,
    hideParticipants: false,
    hideFooter: false,
    hideQr: false,
    fullscreenTiling: false
  })
  const [displayError, setDisplayError] = useState<string | null>(null)
  const [isSavingDisplay, setIsSavingDisplay] = useState(false)

  const shareLinks = useMemo(() => {
    if (!eventId) return null
    const origin = window.location.origin
    return {
      screen: `${origin}/screen/${eventId}`,
      mobile: `${origin}/mobile/${eventId}`
    }
  }, [eventId])

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    const display = (state?.event.config.display as DisplayConfig | undefined) ?? {}
    const rawAspect = typeof display.aspectRatio === 'string' ? display.aspectRatio.trim() : ''
    const sanitizedAspect = sanitizeAspectRatio(rawAspect || undefined) ?? DISPLAY_RATIO_PRESETS[0]
    const presetRatio = DISPLAY_RATIO_PRESETS.includes(
      sanitizedAspect as (typeof DISPLAY_RATIO_PRESETS)[number]
    )
      ? sanitizedAspect
      : 'custom'
    const contentScale = display.contentScale && CONTENT_SCALE_OPTIONS.includes(display.contentScale)
      ? display.contentScale
      : 'standard'
    setDisplayForm({
      presetRatio,
      customRatio: presetRatio === 'custom' ? rawAspect || sanitizedAspect : '',
      contentScale,
      hideHeader: display.hiddenSections?.header ?? false,
      hideParticipants: display.hiddenSections?.participants ?? false,
      hideFooter: display.hiddenSections?.footer ?? false,
      hideQr: display.hiddenSections?.qr ?? false,
      fullscreenTiling: display.fullscreenTiling ?? false
    })
    setDisplayError(null)
    setIsSavingDisplay(false)
  }, [state?.event.config.display])

  useEffect(() => {
    if (state && 'flows' in state.event.config) {
      setLocalFlows(state.event.config.flows ?? [])
    }
    if (state && 'sessions' in state.event.config) {
      setLocalSessions((state.event.config as any).sessions ?? [])
    }
  }, [state])

  useEffect(() => {
    if (!eventId) return
    let cancelled = false
    api
      .fetchEventState(eventId)
      .then((payload) => {
        if (cancelled) return
        const flows = (payload.state as { event: { config: { flows?: FlowStep[] } } }).event.config.flows ?? []
        setLocalFlows(flows)
      })
      .catch((err) => {
        console.error('加载玩法失败', err)
      })
    return () => {
      cancelled = true
    }
  }, [eventId])

  useEffect(() => {
    if (!socket) return
    const handleToast = (payload: { message: string; type?: string }) => {
      setToast(payload)
      window.setTimeout(() => setToast(null), 2500)
    }
    socket.on('toast', handleToast)
    return () => {
      socket.off('toast', handleToast)
    }
  }, [socket])

  const moduleData = (state?.moduleData ?? {}) as Record<string, unknown> & {
    flow?: FlowRuntime
    session?: SessionRuntime
    currentStep?: { id: string; type: FlowStep['type']; name: string }
    showQr?: boolean
    prizeBoard?: { slots: PrizeGridSlotState[] }
    slots?: PrizeGridSlotState[]
    selectableSlotIds?: string[]
    selectedSlotId?: string
  }
  const countdownEndsAt = moduleData.countdownEndsAt as number | undefined
  const countdownSeconds = countdownEndsAt
    ? Math.max(0, Math.ceil((countdownEndsAt - now) / 1000))
    : undefined
  const lastWinner = moduleData.lastWinner as
    | { participantId: string; displayName: string; source: string }
    | undefined
  const activeFlow = moduleData.flow
  const currentStep = moduleData.currentStep
  // const currentStepId = currentStep?.id
  const flows = localFlows
  const showQr = moduleData.showQr === true
  // const hasBlockingFlow = Boolean(activeFlow && activeFlow.status !== 'completed')
  const onlineParticipants = useMemo(
    () => (state?.participants ?? []).filter((participant) => participant.isOnline !== false),
    [state?.participants]
  )
  const participantCount = onlineParticipants.length
  const interactiveStages = new Set([
    'lightboard-running',
    'lightboard-winner',
    'race-countdown',
    'race-running',
    'race-finished',
    'prize-selection',
    'prize-reveal'
  ])
  const isInteractiveStage = state?.stage ? interactiveStages.has(state.stage) : false
  const defaultGridSlots = useMemo(() => {
    const configSlots = normalizeGridSlotsForForm(state?.event.config.prize?.gridSlots, 9)
    return configSlots.map((slot, index) => ({
      ...slot,
      position: index + 1,
      revealed: false
    })) as PrizeGridSlotState[]
  }, [state?.event.config])

  const prizeBoardSlots = useMemo(() => {
    const boardSlots = moduleData.prizeBoard?.slots as PrizeGridSlotState[] | undefined
    const activeSession = moduleData.session as any
    const activeModuleId = activeSession?.activeModuleId

    // 优先级1: runtime prizeBoard (实时状态) - 但必须确认是当前 session 的模块
    if (boardSlots && boardSlots.length && activeSession && activeModuleId) {
      // 检查 activeModuleId 是否属于当前 session
      const currentSession = localSessions.find((s: any) => s.id === activeSession.id)
      const belongsToSession = currentSession?.modules.some((m: any) => m.id === activeModuleId)

      if (belongsToSession) {
        return boardSlots
          .map((slot, index) => ({
            ...slot,
            position: slot.position ?? index + 1
          }))
          .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
          .slice(0, 9)
      }
    }

    // 优先级2: session 的 prizeGrid 数据 (已保存的状态) - 仅用于恢复未运行的状态
    // 如果当前没有活动模块，才使用保存的数据
    if (activeSession && activeSession.data?.prizeGrid?.slots && !activeModuleId) {
      return activeSession.data.prizeGrid.slots
        .map((slot: any, index: number) => ({
          ...slot,
          position: slot.position ?? index + 1
        }))
        .sort((a: any, b: any) => a.position - b.position || a.id.localeCompare(b.id))
        .slice(0, 9)
    }

    // 优先级3: session 的活动模块配置（从 session.modules 中查找 prize-grid 模块的配置）
    if (activeSession) {
      // 从 localSessions 中找到当前 session
      const currentSession = localSessions.find((s: any) => s.id === activeSession.id)
      if (currentSession) {
        // 如果有活动模块，找到对应的模块
        let prizeGridModule
        if (activeModuleId) {
          prizeGridModule = currentSession.modules.find((m: any) => m.id === activeModuleId && m.type === 'prize-grid')
        }
        // 如果没有活动模块，找第一个 prize-grid 模块
        if (!prizeGridModule) {
          prizeGridModule = currentSession.modules.find((m: any) => m.type === 'prize-grid')
        }

        if (prizeGridModule && prizeGridModule.type === 'prize-grid') {
          const gridSlots = (prizeGridModule.config as any)?.gridSlots
          if (gridSlots && Array.isArray(gridSlots)) {
            return gridSlots
              .map((slot: any, index: number) => ({
                ...slot,
                position: index + 1,
                revealed: false
              }))
              .sort((a: any, b: any) => a.position - b.position || a.id.localeCompare(b.id))
              .slice(0, 9)
          }
        }
      }
    }

    // 优先级4: 如果有 active flow 且是九宫格模式，使用 flow 的配置
    if (activeFlow && activeFlow.prizeModule === 'grid' && activeFlow.prizeConfig?.gridSlots) {
      return activeFlow.prizeConfig.gridSlots
        .map((slot, index) => ({
          ...slot,
          position: index + 1,
          revealed: false
        }))
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
        .slice(0, 9)
    }

    // 优先级5: 全局配置 (兜底)
    return defaultGridSlots
      .map((slot, index) => ({
        ...slot,
        position: slot.position ?? index + 1
      }))
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
      .slice(0, 9)
  }, [defaultGridSlots, moduleData.prizeBoard, moduleData.session, activeFlow, localSessions])

  const prizeCoveredCount = useMemo(() => {
    return prizeBoardSlots.filter((slot: any) => !slot.revealed).length
  }, [prizeBoardSlots])

  const prizeSelectableIds = moduleData.selectableSlotIds as string[] | undefined
  const prizeSelectableSet = useMemo(() => new Set(prizeSelectableIds ?? []), [prizeSelectableIds])
  const activeFlowLabel = useMemo(() => {
    if (!activeFlow) return ''
    const audienceLabel = AUDIENCE_OPTIONS.find((opt) => opt.value === activeFlow.audienceModule)?.label ?? activeFlow.audienceModule
    const prizeLabel = PRIZE_OPTIONS.find((opt) => opt.value === activeFlow.prizeModule)?.label ?? activeFlow.prizeModule
    return `${audienceLabel} + ${prizeLabel}`
  }, [activeFlow])

  const stageLabel = useMemo(() => {
    switch (state?.stage) {
      case 'lightboard-joining':
        return '灯牌抽奖 - 扫码加入中'
      case 'lightboard-running':
        return '灯牌抽奖进行中'
      case 'lightboard-winner':
        return '灯牌抽奖已出结果'
      case 'race-countdown':
        return '赛跑准备中'
      case 'race-running':
        return '赛跑进行中'
      case 'race-finished':
        return '赛跑结束'
      case 'prize-selection':
        return '九宫格等待选择'
      case 'prize-reveal':
        return '九宫格结果揭晓'
      case 'music-playing':
        return '音乐播放中'
      case 'media-playing':
        return '多媒体播放中'
      default:
        return '待命中'
    }
  }, [state?.stage])

  const handleCloseModal = () => {
    setModalOpen(false)
    setFlowError(null)
    setEditingFlowIndex(null)
    setFlowForm(createInitialFlowForm())
  }

  const handleCreateFlow = async (event: FormEvent) => {
    event.preventDefault()
    if (!eventId) return
    setFlowError(null)
    setIsSavingFlow(true)
    try {
      const rounds = Math.min(9, Math.max(1, flowForm.rounds))
      const editingStep = editingFlowIndex !== null ? flows[editingFlowIndex] : undefined
      let newStep: FlowStep

      if (modalType === 'interaction') {
        let audience: FlowAudienceConfig
        if (flowForm.audienceModule === 'lightboard') {
          const palette = flowForm.lightboard.paletteInput
            .split(',')
            .map((color) => color.trim())
            .filter(Boolean)
          if (!palette.length) {
            throw new Error('请至少配置一个灯牌颜色')
          }
          audience = {
            module: 'lightboard',
            config: {
              shimmerPalette: palette,
              blessingTemplate: flowForm.lightboard.blessingTemplate,
              countdownSeconds: flowForm.lightboard.countdownSeconds,
              shimmerDurationMs: flowForm.lightboard.shimmerDurationMs
            }
          }
        } else {
          audience = {
            module: 'race',
            config: {
              targetShakes: flowForm.race.targetShakes,
              countdownSeconds: flowForm.race.countdownSeconds,
              maxDurationSeconds: flowForm.race.maxDurationSeconds
            }
          }
        }

        let prize: FlowPrizeConfig
        switch (flowForm.prizeModule) {
          case 'grid': {
            const gridSlots = flowForm.gridSlots.slice(0, 9).map((slot, index) => ({
              id: slot.id || generateId(`grid${index + 1}`),
              title: slot.title.trim() || `礼物 ${index + 1}`,
              subtitle: slot.subtitle?.trim() || '',
              weight: slot.weight ?? 1
            }))
            if (gridSlots.length < rounds) {
              throw new Error('九宫格奖品数量需不少于玩法轮次')
            }
            prize = {
              module: 'grid',
              config: {
                gridSlots
              }
            }
            break
          }
          case 'fixed': {
            const sequenceBase = ensureSequenceLength(
              flowForm.fixedSequence,
              rounds,
              'fixed',
              '指定礼物'
            )
            const sequence = sequenceBase.slice(0, rounds).map((slot, index) => ({
              id: slot.id || generateId(`fixed${index + 1}`),
              title: slot.title.trim() || `指定礼物 ${index + 1}`,
              subtitle: slot.subtitle?.trim() || '',
              weight: slot.weight ?? 1
            }))
            prize = {
              module: 'fixed',
              config: {
                sequence
              }
            }
            break
          }
          case 'random': {
            const pool = flowForm.randomPool
              .map((slot, index) => ({
                id: slot.id || generateId(`pool${index + 1}`),
                title: slot.title.trim() || `候选礼物 ${index + 1}`,
                subtitle: slot.subtitle?.trim() || '',
                weight: slot.weight ?? 1
              }))
              .filter((slot) => slot.title.trim().length > 0)
            if (pool.length < rounds) {
              throw new Error('随机礼物池数量需不少于玩法轮次')
            }
            prize = {
              module: 'random',
              config: {
                pool
              }
            }
            break
          }
          default:
            throw new Error('不支持的奖品玩法')
        }

        const existingId = editingStep?.type === 'interaction' ? editingStep.id : undefined
        newStep = {
          id: existingId ?? generateId('flow'),
          type: 'interaction',
          name:
            flowForm.name ||
            `${AUDIENCE_OPTIONS.find((opt) => opt.value === flowForm.audienceModule)?.label ?? ''} + ${PRIZE_OPTIONS.find((opt) => opt.value === flowForm.prizeModule)?.label ?? ''}`,
          interaction: {
            rounds,
            audience,
            prize
          }
        }
      } else if (modalType === 'music') {
        const audioUrl = flowForm.music.audioUrl.trim()
        if (!audioUrl) {
          throw new Error('请填写音乐音频链接')
        }
        newStep = {
          id: editingStep?.type === 'music' ? editingStep.id : generateId('music'),
          type: 'music',
          name: flowForm.name || '播放音乐',
          music: {
            audioUrl,
            loop: flowForm.music.loop,
            durationSeconds: flowForm.music.durationSeconds
              ? Math.max(0, flowForm.music.durationSeconds)
              : undefined
          }
        }
      } else {
        const { mode, imageUrl, videoUrl, audioUrl, backgroundColor, description, fullScreen } =
          flowForm.media
        if (mode === 'image' && !imageUrl.trim()) {
          throw new Error('请填写图片链接')
        }
        if (mode === 'video' && !videoUrl.trim()) {
          throw new Error('请填写视频链接')
        }
        newStep = {
          id: editingStep?.type === 'media' ? editingStep.id : generateId('media'),
          type: 'media',
          name: flowForm.name || (mode === 'video' ? '播放视频' : '播放图片'),
          media: {
            mode,
            imageUrl: imageUrl.trim() || undefined,
            videoUrl: videoUrl.trim() || undefined,
            audioUrl: audioUrl.trim() || undefined,
            backgroundColor: backgroundColor.trim() || undefined,
            description: description.trim() || undefined,
            fullScreen: fullScreen || undefined
          }
        }
      }

      const nextFlows = editingFlowIndex !== null
        ? flows.map((existing, index) => (index === editingFlowIndex ? newStep : existing))
        : [...flows, newStep]
      await api.updateEvent(eventId, { config: { flows: nextFlows } })
      setLocalFlows(nextFlows)
      const latestState = await api.fetchEventState(eventId)
      const latestConfig = (latestState.state as {
        event: { config: { flows?: FlowStep[] } }
      }).event.config
      setLocalFlows(latestConfig.flows ?? [])
      setFlowForm(createInitialFlowForm())
      setEditingFlowIndex(null)
      handleCloseModal()
    } catch (err) {
      setFlowError(err instanceof Error ? err.message : '玩法保存失败')
    } finally {
      setIsSavingFlow(false)
    }
  }

  // @ts-expect-error - Keeping for backwards compatibility
  const _handleEditFlow = (flow: FlowStep, index: number) => {
    const baseForm = createInitialFlowForm()
    setEditingFlowIndex(index)
    setFlowError(null)

    if (flow.type === 'interaction') {
      setModalType('interaction')
      const audience = flow.interaction.audience
      const prize = flow.interaction.prize
      const lightboardConfig = audience.module === 'lightboard' ? audience.config ?? {} : {}
      const raceConfig = audience.module === 'race' ? audience.config ?? {} : {}

      const gridSlots = prize.module === 'grid'
        ? normalizeGridSlotsForForm(prize.config.gridSlots)
        : baseForm.gridSlots
      const fixedSequence = prize.module === 'fixed'
        ? ensureSequenceLength(
            prize.config.sequence.map((slot, idx) => ({
              id: slot.id || generateId(`fixed${idx + 1}`),
              title: slot.title || `指定礼物 ${idx + 1}`,
              subtitle: slot.subtitle ?? '',
              weight: slot.weight ?? 1
            })),
            flow.interaction.rounds,
            'fixed',
            '指定礼物'
          )
        : baseForm.fixedSequence
      const randomPool = prize.module === 'random'
        ? prize.config.pool.map((slot, idx) => ({
            id: slot.id || generateId(`pool${idx + 1}`),
            title: slot.title || `候选礼物 ${idx + 1}`,
            subtitle: slot.subtitle ?? '',
            weight: slot.weight ?? 1
          }))
        : baseForm.randomPool

      setFlowForm({
        ...baseForm,
        name: flow.name,
        rounds: flow.interaction.rounds,
        audienceModule: audience.module,
        lightboard: {
          paletteInput: (lightboardConfig.shimmerPalette ?? baseForm.lightboard.paletteInput.split(',')).join(','),
          blessingTemplate: lightboardConfig.blessingTemplate ?? baseForm.lightboard.blessingTemplate,
          countdownSeconds: lightboardConfig.countdownSeconds ?? baseForm.lightboard.countdownSeconds,
          shimmerDurationMs: lightboardConfig.shimmerDurationMs ?? baseForm.lightboard.shimmerDurationMs
        },
        race: {
          targetShakes: raceConfig.targetShakes ?? baseForm.race.targetShakes,
          countdownSeconds: raceConfig.countdownSeconds ?? baseForm.race.countdownSeconds,
          maxDurationSeconds: raceConfig.maxDurationSeconds ?? baseForm.race.maxDurationSeconds
        },
        prizeModule: prize.module,
        gridSlots,
        fixedSequence,
        randomPool,
        music: baseForm.music,
        media: baseForm.media
      })
    } else if (flow.type === 'music') {
      setModalType('music')
      setFlowForm({
        ...baseForm,
        name: flow.name,
        music: {
          audioUrl: flow.music.audioUrl,
          loop: Boolean(flow.music.loop),
          durationSeconds: flow.music.durationSeconds
        }
      })
    } else {
      setModalType('media')
      setFlowForm({
        ...baseForm,
        name: flow.name,
        media: {
          mode: flow.media.mode,
          imageUrl: flow.media.imageUrl ?? '',
          videoUrl: flow.media.videoUrl ?? '',
          audioUrl: flow.media.audioUrl ?? '',
          backgroundColor: flow.media.backgroundColor ?? '#000000',
          description: flow.media.description ?? '',
          fullScreen: Boolean(flow.media.fullScreen)
        }
      })
    }

    setModalOpen(true)
  }

  // @ts-expect-error - Keeping for backwards compatibility
  const _handleDeleteFlow = (flow: FlowStep, index: number) => {
    if (!eventId) return
    if (!window.confirm(`确定要删除「${flow.name || '未命名环节'}」吗？`)) {
      return
    }
    if (editingFlowIndex === index) {
      handleCloseModal()
    }
    const next = flows.filter((_, idx) => idx !== index)
    setLocalFlows(next)
    api
      .updateEvent(eventId, { config: { flows: next } })
      .then(() => {
        setToast({ message: '已删除玩法环节', type: 'success' })
        window.setTimeout(() => setToast(null), 2000)
      })
      .catch((error) => {
        console.error('删除玩法失败', error)
        setToast({ message: '删除玩法失败', type: 'error' })
        api
          .fetchEventState(eventId)
          .then((payload) => {
            const latestFlows = (payload.state as { event: { config: { flows?: FlowStep[] } } }).event.config.flows ?? []
            setLocalFlows(latestFlows)
          })
          .catch((refetchError) => {
            console.error('刷新玩法失败', refetchError)
          })
      })
  }

  // @ts-expect-error - Keeping for backwards compatibility
  const _handleStartFlow = (step: FlowStep) => {
    if (!socket) return
    socket.emit('flow:start', { flowId: step.id }, (response?: { ok?: boolean; error?: string }) => {
      if (response?.error) {
        setToast({ message: response.error, type: 'error' })
      }
    })
  }

  // @ts-expect-error - Keeping for backwards compatibility
  const _handleMoveFlow = (index: number, direction: -1 | 1) => {
    if (!eventId) return
    setLocalFlows((prev) => {
      const targetIndex = index + direction
      if (targetIndex < 0 || targetIndex >= prev.length) {
        return prev
      }
      const next = [...prev]
      ;[next[index], next[targetIndex]] = [next[targetIndex], next[index]]
      api.updateEvent(eventId, { config: { flows: next } }).catch((error) => {
        console.error('调整玩法顺序失败', error)
      })
      return next
    })
  }

  const handleStopFlow = () => {
    if (!socket) return
    socket.emit('flow:stop', undefined, (response?: { ok?: boolean; error?: string }) => {
      if (response?.error) {
        setToast({ message: response.error, type: 'error' })
      }
    })
  }

  const handleToggleQr = (next: boolean) => {
    if (!socket) return
    socket.emit('screen:qr:set', { show: next }, (response?: { ok?: boolean; error?: string }) => {
      if (response?.error) {
        setToast({ message: response.error, type: 'error' })
      }
    })
  }

  const handleTogglePrizeSlot = useCallback(
    (slotId: string, revealed: boolean) => {
      if (!socket) return
      socket.emit(
        'prize:grid:board:update',
        { action: revealed ? 'cover' : 'reveal', slotId },
        (response?: { ok?: boolean; error?: string }) => {
          if (response?.error) {
            setToast({ message: response.error, type: 'error' })
          }
        }
      )
    },
    [socket]
  )

  const handleResetPrizeBoard = useCallback(() => {
    if (!socket) return
    socket.emit('prize:grid:board:update', { action: 'reset' }, (response?: { ok?: boolean; error?: string }) => {
      if (response?.error) {
        setToast({ message: response.error, type: 'error' })
      }
    })
  }, [socket])

  const handleStartSession = useCallback((sessionId: string) => {
    if (!socket) return
    socket.emit('session:start', { sessionId }, (response?: { ok?: boolean; error?: string }) => {
      if (response?.error) {
        setToast({ message: response.error, type: 'error' })
      }
    })
  }, [socket])

  const handleStopSession = useCallback(() => {
    if (!socket) return
    socket.emit('session:stop', {}, (response?: { ok?: boolean; error?: string }) => {
      if (response?.error) {
        setToast({ message: response.error, type: 'error' })
      }
    })
  }, [socket])

  const handleStartModule = useCallback((moduleId: string) => {
    if (!socket) return
    socket.emit('module:start', { moduleId }, (response?: { ok?: boolean; error?: string }) => {
      if (response?.error) {
        setToast({ message: response.error, type: 'error' })
      }
    })
  }, [socket])

  const handleClearAllData = useCallback(async () => {
    if (!eventId) return

    const confirmed = window.confirm(
      '⚠️ 危险操作！\n\n这将删除所有数据：\n- 所有 Sessions 及其配置\n- 所有游戏进度和状态\n- 所有抽奖记录\n\n此操作不可恢复！确定要继续吗？'
    )
    if (!confirmed) return

    const doubleConfirmed = window.prompt('请输入 "DELETE" 确认删除全部数据：')
    if (doubleConfirmed !== 'DELETE') {
      setToast({ message: '已取消操作', type: 'info' })
      return
    }

    try {
      const apiBase = import.meta.env.VITE_API_BASE || ''
      const response = await fetch(`${apiBase}/api/events/${eventId}/clear-all-data`, {
        method: 'POST'
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || '清空数据失败')
      }

      setToast({ message: '✅ 所有数据已清空，页面将刷新...', type: 'success' })
      setTimeout(() => {
        window.location.reload()
      }, 1500)
    } catch (error) {
      setToast({
        message: error instanceof Error ? error.message : '清空数据失败',
        type: 'error'
      })
    }
  }, [eventId])

  const handleStopModule = useCallback(() => {
    if (!socket) return
    socket.emit('module:stop', {}, (response?: { ok?: boolean; error?: string }) => {
      if (response?.error) {
        setToast({ message: response.error, type: 'error' })
      }
    })
  }, [socket])

  const handleRatioPresetChange = (value: string) => {
    setDisplayForm((prev) => ({
      ...prev,
      presetRatio: value,
      customRatio: value === 'custom' ? prev.customRatio : ''
    }))
    setDisplayError(null)
  }

  const handleCustomRatioChange = (value: string) => {
    setDisplayForm((prev) => ({
      ...prev,
      customRatio: value
    }))
  }

  const handleContentScaleChange = (value: DisplayContentScale) => {
    setDisplayForm((prev) => ({
      ...prev,
      contentScale: value
    }))
  }

  const handleDisplayToggle = (key: keyof Pick<DisplayFormState, 'hideHeader' | 'hideParticipants' | 'hideFooter' | 'hideQr'>, checked: boolean) => {
    setDisplayForm((prev) => ({
      ...prev,
      [key]: checked
    }))
  }

  const handleOpenSessionForm = () => {
    setEditingSession(undefined)
    setSessionFormOpen(true)
  }

  const handleEditSession = (session: GameSession) => {
    setEditingSession(session)
    setSessionFormOpen(true)
  }

  const handleDeleteSession = async (sessionId: string) => {
    if (!eventId) return
    if (!window.confirm('确定删除此环节？所有模块和数据都将被删除。')) {
      return
    }

    try {
      const response = await fetch(`/api/events/${eventId}/sessions/${sessionId}`, {
        method: 'DELETE'
      })
      if (!response.ok) {
        throw new Error('删除失败')
      }
      // 重新加载 sessions
      const updatedEvent = await api.fetchEventState(eventId)
      setLocalSessions((updatedEvent.state as any).event.config.sessions ?? [])
      setToast({ message: '环节已删除', type: 'success' })
      setTimeout(() => setToast(null), 2000)
    } catch (error) {
      console.error('删除环节失败', error)
      setToast({ message: '删除环节失败', type: 'error' })
      setTimeout(() => setToast(null), 2000)
    }
  }

  const handleSaveSession = async (session: GameSession) => {
    if (!eventId) return

    try {
      const isNew = !editingSession
      const url = isNew
        ? `/api/events/${eventId}/sessions`
        : `/api/events/${eventId}/sessions/${session.id}`
      const method = isNew ? 'POST' : 'PATCH'

      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isNew ? { name: session.name } : { name: session.name })
      })

      if (!response.ok) {
        throw new Error('保存失败')
      }

      const { session: savedSession } = await response.json()

      // 如果是新建，保存模块
      if (isNew) {
        for (const module of session.modules) {
          await fetch(`/api/events/${eventId}/sessions/${savedSession.id}/modules`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: module.type,
              name: module.name,
              enabled: module.enabled,
              config: module.config
            })
          })
        }
      } else {
        // 如果是编辑，更新模块（简化处理：先删除所有模块，再重新添加）
        // 实际应用中应该做差异比较，这里为了简化
        const currentSession = localSessions.find(s => s.id === session.id)
        if (currentSession) {
          // 删除旧模块
          for (const oldModule of currentSession.modules) {
            await fetch(`/api/events/${eventId}/sessions/${session.id}/modules/${oldModule.id}`, {
              method: 'DELETE'
            })
          }
          // 添加新模块
          for (const module of session.modules) {
            await fetch(`/api/events/${eventId}/sessions/${session.id}/modules`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                type: module.type,
                name: module.name,
                enabled: module.enabled,
                config: module.config
              })
            })
          }
        }
      }

      // 重新加载 sessions
      const updatedEvent = await api.fetchEventState(eventId)
      setLocalSessions((updatedEvent.state as any).event.config.sessions ?? [])
      setSessionFormOpen(false)
      setEditingSession(undefined)
      setToast({ message: isNew ? '环节创建成功' : '环节更新成功', type: 'success' })
      setTimeout(() => setToast(null), 2000)
    } catch (error) {
      console.error('保存环节失败', error)
      throw error
    }
  }

  const handleSaveDisplay = () => {
    if (!eventId) return
    const ratioInput = displayForm.presetRatio === 'custom' ? displayForm.customRatio : displayForm.presetRatio
    const sanitized = sanitizeAspectRatio(ratioInput || undefined)
    if (!sanitized) {
      setDisplayError('请输入合法的比例（例如 16:9）')
      return
    }
    const payloadDisplay: DisplayConfig = {
      aspectRatio: sanitized,
      contentScale: displayForm.contentScale,
      hiddenSections: {
        header: displayForm.hideHeader,
        participants: displayForm.hideParticipants,
        footer: displayForm.hideFooter,
        qr: displayForm.hideQr
      },
      fullscreenTiling: displayForm.fullscreenTiling
    }
    setDisplayError(null)
    setIsSavingDisplay(true)
    api
      .updateEvent(eventId, { config: { display: payloadDisplay } })
      .then(() => api.fetchEventState(eventId))
      .then((payload) => {
        const latestDisplay = (payload.state as { event: { config: { display?: DisplayConfig } } }).event.config.display
        if (latestDisplay) {
          // state update will sync via useEffect
        }
        setIsSavingDisplay(false)
        setToast({ message: '已更新大屏布局', type: 'success' })
        window.setTimeout(() => setToast(null), 2000)
      })
      .catch((error) => {
        console.error('更新大屏布局失败', error)
        setIsSavingDisplay(false)
        setToast({ message: '更新大屏布局失败', type: 'error' })
      })
  }

  return (
    <div className="admin-event">
      <aside className="sidebar">
        <Link to="/admin" className="back-link">
          ← 返回活动列表
        </Link>
        <div className="status-card">
          <h1>{state?.event.name ?? '加载中…'}</h1>
          <p>活动 ID：{eventId}</p>
          <p>在线宾客：{participantCount} 人</p>
          <p>
            连接状态：
            <span className={connected ? 'status success' : connecting ? 'status pending' : 'status idle'}>
              {connected ? '已连接' : connecting ? '连接中…' : '未连接'}
            </span>
          </p>
          {error ? <p className="status-error">{error}</p> : null}
        </div>
        {shareLinks ? (
          <div className="share-grid">
            <ShareCard title="大屏展示" link={shareLinks.screen} />
            <ShareCard title="宾客扫码" link={shareLinks.mobile} />
          </div>
        ) : null}
      </aside>

      <main className="workspace">
        <section className="panel display-panel">
          <header>
            <h2>大屏布局</h2>
            <p>设置舞台比例与可见区域</p>
          </header>
          <div className="display-form">
            <div className="display-row">
              <span className="display-label">屏幕比例</span>
              <div className="display-ratio">
                <select
                  value={displayForm.presetRatio}
                  onChange={(event) => handleRatioPresetChange(event.target.value)}
                >
                  {DISPLAY_RATIO_PRESETS.map((ratio) => (
                    <option key={ratio} value={ratio}>
                      {ratio}
                    </option>
                  ))}
                  <option value="custom">自定义</option>
                </select>
                {displayForm.presetRatio === 'custom' ? (
                  <input
                    value={displayForm.customRatio}
                    placeholder="例如 3:1"
                    onChange={(event) => handleCustomRatioChange(event.target.value)}
                  />
                ) : null}
              </div>
            </div>
            <div className="display-row">
              <span className="display-label">内容密度</span>
              <div className="display-scale-options">
                {CONTENT_SCALE_OPTIONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={displayForm.contentScale === option ? 'active' : ''}
                    onClick={() => handleContentScaleChange(option)}
                  >
                    {CONTENT_SCALE_LABELS[option]}
                  </button>
                ))}
              </div>
            </div>
            <div className="display-row display-toggle-list">
              <span className="display-label">隐藏元素</span>
              <div className="display-toggles">
                <label className="form-checkbox">
                  <input
                    type="checkbox"
                    checked={displayForm.hideHeader}
                    onChange={(event) => handleDisplayToggle('hideHeader', event.target.checked)}
                  />
                  头部标题
                </label>
                <label className="form-checkbox">
                  <input
                    type="checkbox"
                    checked={displayForm.hideParticipants}
                    onChange={(event) => handleDisplayToggle('hideParticipants', event.target.checked)}
                  />
                  宾客列表
                </label>
                <label className="form-checkbox">
                  <input
                    type="checkbox"
                    checked={displayForm.hideFooter}
                    onChange={(event) => handleDisplayToggle('hideFooter', event.target.checked)}
                  />
                  底部标识
                </label>
                <label className="form-checkbox">
                  <input
                    type="checkbox"
                    checked={displayForm.hideQr}
                    onChange={(event) => handleDisplayToggle('hideQr', event.target.checked)}
                  />
                  右下角二维码
                </label>
              </div>
            </div>
            <div className="display-row">
              <span className="display-label">平铺布局</span>
              <label className="form-checkbox" style={{ marginLeft: '1rem' }}>
                <input
                  type="checkbox"
                  checked={displayForm.fullscreenTiling}
                  onChange={(event) => setDisplayForm({ ...displayForm, fullscreenTiling: event.target.checked })}
                />
                启用全屏平铺（忽略比例，完全填充浏览器窗口）
              </label>
            </div>
            {displayError ? <p className="form-error">{displayError}</p> : null}
            <div className="display-actions">
              <button type="button" onClick={handleSaveDisplay} disabled={isSavingDisplay}>
                {isSavingDisplay ? '保存中…' : '保存布局'}
              </button>
            </div>
          </div>
        </section>

        <section className="panel">
          <header>
            <h2>系统状态</h2>
            <div className="panel-head-actions">
              <span>
                当前进度：{stageLabel}
                {countdownSeconds !== undefined && countdownSeconds >= 0 ? (
                  <em className="countdown"> · 倒计时 {countdownSeconds} s</em>
                ) : null}
                {activeFlow ? (
                  <em className="flow-indicator">
                    · 玩法 {activeFlow.name}（{activeFlowLabel}）第 {activeFlow.currentRound}/{activeFlow.totalRounds} 轮
                  </em>
                ) : null}
                {!activeFlow && currentStep ? (
                  <em className="flow-indicator"> · 当前环节：{currentStep.name}</em>
                ) : null}
                {moduleData.session ? (
                  <em className="flow-indicator">
                    · Session: {moduleData.session.name}
                    {moduleData.session.activeModuleId ? ` (${moduleData.session.activeModuleType})` : ''}
                  </em>
                ) : null}
              </span>
              {isInteractiveStage ? (
                <button
                  type="button"
                  className="qr-toggle"
                  data-active={showQr ? 'true' : undefined}
                  disabled={!connected}
                  onClick={() => handleToggleQr(!showQr)}
                >
                  {showQr ? '隐藏大屏二维码' : '显示大屏二维码'}
                </button>
              ) : null}
            </div>
          </header>
          {lastWinner ? (
            <div className="last-winner">
              <span>最近赢家：</span>
              <strong>{lastWinner.displayName}</strong>
              <span className="winner-source">（来自 {lastWinner.source}）</span>
            </div>
          ) : null}
        </section>
        {isModalOpen && (
          <div className="flow-modal-backdrop" role="dialog" aria-modal="true">
            <div className="flow-modal">
              <header className="flow-modal-header">
                <h3>{editingFlowIndex !== null ? '编辑环节' : '添加新环节'}</h3>
                <button type="button" onClick={handleCloseModal} className="flow-modal-close">
                  关闭
                </button>
              </header>
              <div className="flow-type-tabs">
                {[
                  { value: 'interaction', label: '互动游戏' },
                  { value: 'music', label: '播放音乐' },
                  { value: 'media', label: '图/视频展示' }
                ].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={modalType === option.value ? 'active' : ''}
                    disabled={editingFlowIndex !== null && modalType !== option.value}
                    onClick={() => {
                      if (editingFlowIndex !== null && modalType !== option.value) {
                        return
                      }
                      setModalType(option.value as ModalType)
                    }}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <form className="flow-form" onSubmit={handleCreateFlow}>
                <label>
                  环节标题
                  <input
                    value={flowForm.name}
                    placeholder="例如：新人互动抽奖"
                    onChange={(event) => setFlowForm((prev) => ({ ...prev, name: event.target.value }))}
                  />
                </label>

                {modalType === 'interaction' ? (
                  <>
                    <label>
                      轮次（1-9）
                      <input
                        type="number"
                        min={1}
                        max={9}
                        value={flowForm.rounds}
                        onChange={(event) => {
                          const inputValue = Number.parseInt(event.target.value, 10) || 1
                          const normalized = Math.max(1, Math.min(9, inputValue))
                          setFlowForm((prev) => ({
                            ...prev,
                            rounds: normalized,
                            fixedSequence: ensureSequenceLength(
                              prev.fixedSequence,
                              normalized,
                              'fixed',
                              '指定礼物'
                            )
                          }))
                        }}
                      />
                    </label>
                    <label>
                      选观众方式
                      <select
                        value={flowForm.audienceModule}
                        onChange={(event) =>
                          setFlowForm((prev) => ({
                            ...prev,
                            audienceModule: event.target.value as AudienceModuleType
                          }))
                        }
                      >
                        {AUDIENCE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    {flowForm.audienceModule === 'lightboard' ? (
                      <>
                        <label>
                          灯牌颜色（逗号分隔）
                          <input
                            value={flowForm.lightboard.paletteInput}
                            onChange={(event) =>
                              setFlowForm((prev) => ({
                                ...prev,
                                lightboard: {
                                  ...prev.lightboard,
                                  paletteInput: event.target.value
                                }
                              }))
                            }
                          />
                        </label>
                        <label>
                          灯牌祝福语模板
                          <input
                            value={flowForm.lightboard.blessingTemplate}
                            onChange={(event) =>
                              setFlowForm((prev) => ({
                                ...prev,
                                lightboard: {
                                  ...prev.lightboard,
                                  blessingTemplate: event.target.value
                                }
                              }))
                            }
                          />
                        </label>
                        <div className="flow-form-grid">
                          <label>
                            抽奖倒计时（秒）
                            <input
                              type="number"
                              min={1}
                              max={30}
                              value={flowForm.lightboard.countdownSeconds}
                              onChange={(event) =>
                                setFlowForm((prev) => ({
                                  ...prev,
                                  lightboard: {
                                    ...prev.lightboard,
                                    countdownSeconds: Number.parseInt(event.target.value, 10) || 5
                                  }
                                }))
                              }
                            />
                          </label>
                          <label>
                            灯牌闪烁时长（毫秒）
                            <input
                              type="number"
                              min={1000}
                              max={10000}
                              step={100}
                              value={flowForm.lightboard.shimmerDurationMs}
                              onChange={(event) =>
                                setFlowForm((prev) => ({
                                  ...prev,
                                  lightboard: {
                                    ...prev.lightboard,
                                    shimmerDurationMs:
                                      Number.parseInt(event.target.value, 10) || 3200
                                  }
                                }))
                              }
                            />
                          </label>
                        </div>
                      </>
                    ) : (
                      <div className="flow-form-grid">
                        <label>
                          目标摇动次数
                          <input
                            type="number"
                            min={10}
                            max={500}
                            value={flowForm.race.targetShakes}
                            onChange={(event) =>
                              setFlowForm((prev) => ({
                                ...prev,
                                race: {
                                  ...prev.race,
                                  targetShakes: Number.parseInt(event.target.value, 10) || 80
                                }
                              }))
                            }
                          />
                        </label>
                        <label>
                          起跑倒计时（秒）
                          <input
                            type="number"
                            min={1}
                            max={10}
                            value={flowForm.race.countdownSeconds}
                            onChange={(event) =>
                              setFlowForm((prev) => ({
                                ...prev,
                                race: {
                                  ...prev.race,
                                  countdownSeconds: Number.parseInt(event.target.value, 10) || 3
                                }
                              }))
                            }
                          />
                        </label>
                        <label>
                          最长比赛时长（秒）
                          <input
                            type="number"
                            min={5}
                            max={180}
                            value={flowForm.race.maxDurationSeconds}
                            onChange={(event) =>
                              setFlowForm((prev) => ({
                                ...prev,
                                race: {
                                  ...prev.race,
                                  maxDurationSeconds: Number.parseInt(event.target.value, 10) || 20
                                }
                              }))
                            }
                          />
                        </label>
                      </div>
                    )}
                    <label>
                      选奖品方式
                      <select
                        value={flowForm.prizeModule}
                        onChange={(event) =>
                          setFlowForm((prev) => ({
                            ...prev,
                            prizeModule: event.target.value as PrizeModuleType
                          }))
                        }
                      >
                        {PRIZE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    {flowForm.prizeModule === 'grid' ? (
                      <div className="flow-slots">
                        {flowForm.gridSlots.map((slot, index) => (
                          <div key={slot.id} className="flow-slot-item">
                            <span>九宫格 {index + 1}</span>
                            <input
                              value={slot.title}
                              placeholder={`礼物 ${index + 1}`}
                              onChange={(event) =>
                                setFlowForm((prev) => {
                                  const next = [...prev.gridSlots]
                                  next[index] = {
                                    ...next[index],
                                    title: event.target.value
                                  }
                                  return { ...prev, gridSlots: next }
                                })
                              }
                            />
                            <input
                              value={slot.subtitle}
                              placeholder="礼物描述（可选）"
                              onChange={(event) =>
                                setFlowForm((prev) => {
                                  const next = [...prev.gridSlots]
                                  next[index] = {
                                    ...next[index],
                                    subtitle: event.target.value
                                  }
                                  return { ...prev, gridSlots: next }
                                })
                              }
                            />
                          </div>
                        ))}
                      </div>
                    ) : null}
                    {flowForm.prizeModule === 'fixed' ? (
                      <div className="flow-slots">
                        {ensureSequenceLength(
                          flowForm.fixedSequence,
                          flowForm.rounds,
                          'fixed',
                          '指定礼物'
                        )
                          .slice(0, flowForm.rounds)
                          .map((slot, index) => (
                            <div key={slot.id} className="flow-slot-item">
                              <span>第 {index + 1} 轮奖品</span>
                              <input
                                value={slot.title}
                                placeholder={`指定礼物 ${index + 1}`}
                                onChange={(event) =>
                                  setFlowForm((prev) => {
                                    const next = ensureSequenceLength(
                                      prev.fixedSequence,
                                      prev.rounds,
                                      'fixed',
                                      '指定礼物'
                                    )
                                    next[index] = {
                                      ...next[index],
                                      title: event.target.value
                                    }
                                    return { ...prev, fixedSequence: next }
                                  })
                                }
                              />
                              <input
                                value={slot.subtitle}
                                placeholder="礼物说明（可选）"
                                onChange={(event) =>
                                  setFlowForm((prev) => {
                                    const next = ensureSequenceLength(
                                      prev.fixedSequence,
                                      prev.rounds,
                                      'fixed',
                                      '指定礼物'
                                    )
                                    next[index] = {
                                      ...next[index],
                                      subtitle: event.target.value
                                    }
                                    return { ...prev, fixedSequence: next }
                                  })
                                }
                              />
                            </div>
                          ))}
                      </div>
                    ) : null}
                    {flowForm.prizeModule === 'random' ? (
                      <div className="flow-slots">
                        {flowForm.randomPool.map((slot, index) => (
                          <div key={slot.id} className="flow-slot-item">
                            <span>礼物池 {index + 1}</span>
                            <input
                              value={slot.title}
                              placeholder={`候选礼物 ${index + 1}`}
                              onChange={(event) =>
                                setFlowForm((prev) => {
                                  const next = [...prev.randomPool]
                                  next[index] = {
                                    ...next[index],
                                    title: event.target.value
                                  }
                                  return { ...prev, randomPool: next }
                                })
                              }
                            />
                            <input
                              value={slot.subtitle}
                              placeholder="礼物说明（可选）"
                              onChange={(event) =>
                                setFlowForm((prev) => {
                                  const next = [...prev.randomPool]
                                  next[index] = {
                                    ...next[index],
                                    subtitle: event.target.value
                                  }
                                  return { ...prev, randomPool: next }
                                })
                              }
                            />
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </>
                ) : null}

                {modalType === 'music' ? (
                  <>
                    <label>
                      音频链接
                      <input
                        value={flowForm.music.audioUrl}
                        placeholder="https://..."
                        onChange={(event) =>
                          setFlowForm((prev) => ({
                            ...prev,
                            music: {
                              ...prev.music,
                              audioUrl: event.target.value
                            }
                          }))
                        }
                      />
                    </label>
                    <div className="flow-form-grid">
                      <label className="flow-checkbox">
                        <input
                          type="checkbox"
                          checked={flowForm.music.loop}
                          onChange={(event) =>
                            setFlowForm((prev) => ({
                              ...prev,
                              music: {
                                ...prev.music,
                                loop: event.target.checked
                              }
                            }))
                          }
                        />
                        循环播放
                      </label>
                      <label>
                        预计时长（秒，可选）
                        <input
                          type="number"
                          min={0}
                          value={flowForm.music.durationSeconds ?? ''}
                          onChange={(event) =>
                            setFlowForm((prev) => ({
                              ...prev,
                              music: {
                                ...prev.music,
                                durationSeconds: event.target.value
                                  ? Math.max(0, Number.parseInt(event.target.value, 10) || 0)
                                  : undefined
                              }
                            }))
                          }
                        />
                      </label>
                    </div>
                  </>
                ) : null}

                {modalType === 'media' ? (
                  <>
                    <label>
                      展示方式
                      <select
                        value={flowForm.media.mode}
                        onChange={(event) =>
                          setFlowForm((prev) => ({
                            ...prev,
                            media: {
                              ...prev.media,
                              mode: event.target.value as 'image' | 'video'
                            }
                          }))
                        }
                      >
                        <option value="image">图片</option>
                        <option value="video">视频</option>
                      </select>
                    </label>
                    {flowForm.media.mode === 'image' ? (
                      <label>
                        图片链接
                        <input
                          value={flowForm.media.imageUrl}
                          placeholder="https://..."
                          onChange={(event) =>
                            setFlowForm((prev) => ({
                              ...prev,
                              media: {
                                ...prev.media,
                                imageUrl: event.target.value
                              }
                            }))
                          }
                        />
                      </label>
                    ) : (
                      <label>
                        视频链接
                        <input
                          value={flowForm.media.videoUrl}
                          placeholder="https://..."
                          onChange={(event) =>
                            setFlowForm((prev) => ({
                              ...prev,
                              media: {
                                ...prev.media,
                                videoUrl: event.target.value
                              }
                            }))
                          }
                        />
                      </label>
                    )}
                    <label>
                      背景音乐（可选）
                      <input
                        value={flowForm.media.audioUrl}
                        placeholder="https://..."
                        onChange={(event) =>
                          setFlowForm((prev) => ({
                            ...prev,
                            media: {
                              ...prev.media,
                              audioUrl: event.target.value
                            }
                          }))
                        }
                      />
                    </label>
                    <label className="form-checkbox">
                      <input
                        type="checkbox"
                        checked={flowForm.media.fullScreen}
                        onChange={(event) =>
                          setFlowForm((prev) => ({
                            ...prev,
                            media: {
                              ...prev.media,
                              fullScreen: event.target.checked
                            }
                          }))
                        }
                      />
                      全屏展示模式（图片/视频铺满大屏）
                    </label>
                    <div className="flow-form-grid">
                      <label>
                        背景颜色（可选）
                        <input
                          value={flowForm.media.backgroundColor}
                          placeholder="#000000"
                          onChange={(event) =>
                            setFlowForm((prev) => ({
                              ...prev,
                              media: {
                                ...prev.media,
                                backgroundColor: event.target.value
                              }
                            }))
                          }
                        />
                      </label>
                      <label>
                        展示说明（可选）
                        <input
                          value={flowForm.media.description}
                          placeholder="例如：新人照片回顾"
                          onChange={(event) =>
                            setFlowForm((prev) => ({
                              ...prev,
                              media: {
                                ...prev.media,
                                description: event.target.value
                              }
                            }))
                          }
                        />
                      </label>
                    </div>
                  </>
                ) : null}

                {flowError ? <p className="form-error">{flowError}</p> : null}
                <div className="flow-modal-actions">
                  <button type="button" onClick={handleCloseModal}>
                    取消
                  </button>
                  <button type="submit" disabled={isSavingFlow}>
                    {isSavingFlow ? '保存中…' : '保存环节'}
                  </button>
                </div>
              </form>
            </div>
          </div>
      )}
        <section className="panel flow-panel">
          <header>
            <h2>环节管理 (Sessions)</h2>
            <div className="flow-header-actions">
              <button type="button" className="flow-add" onClick={handleOpenSessionForm}>
                + 创建环节
              </button>
              {localSessions.length > 0 && moduleData.session ? (
                <button type="button" className="flow-stop" onClick={handleStopSession}>
                  停止当前 Session
                </button>
              ) : null}
              {activeFlow ? (
                <button type="button" className="flow-stop" onClick={handleStopFlow}>
                  停止当前 Flow
                </button>
              ) : null}
            </div>
          </header>
          <div className="flow-content">
            <div className="flow-list">
              {localSessions.length === 0 ? (
                <p className="panel-empty">尚未创建环节，点击"创建环节"开始配置。</p>
              ) : (
                <>
                  {localSessions.map((session) => {
                    const isActive = moduleData.session?.id === session.id
                    const runtime = isActive ? moduleData.session : null

                    return (
                      <div key={session.id} className="flow-card" style={{backgroundColor: isActive ? '#fef3c7' : undefined}}>
                        <div className="flow-card-header">
                          <h3>{session.name}</h3>
                          <span>{session.modules.length} 个模块{isActive ? ' · 运行中' : ''}</span>
                        </div>
                        <ul>
                          <li>模块：{session.modules.map((m: any) => {
                            const typeLabels: Record<string, string> = {
                              lightboard: '灯牌抽奖',
                              race: '摇一摇赛跑',
                              'prize-grid': '九宫格选礼',
                              music: '音乐',
                              media: '媒体'
                            }
                            return typeLabels[m.type] || m.type
                          }).join('、')}</li>
                        </ul>
                        <div className="flow-card-actions">
                          <button
                            type="button"
                            className="flow-edit"
                            onClick={() => handleEditSession(session)}
                            disabled={isActive}
                          >
                            编辑
                          </button>
                          <button
                            type="button"
                            className="flow-delete"
                            onClick={() => handleDeleteSession(session.id)}
                            disabled={isActive}
                          >
                            删除
                          </button>
                          {!isActive ? (
                            <button
                              type="button"
                              onClick={() => handleStartSession(session.id)}
                              disabled={!connected || Boolean(moduleData.session)}
                            >
                              开始 Session
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="flow-stop"
                              onClick={handleStopSession}
                              disabled={!connected}
                            >
                              停止 Session
                            </button>
                          )}
                        </div>

                        {isActive && session.modules.length > 0 ? (
                          <div style={{marginTop: '1rem', padding: '1rem', backgroundColor: '#fff', borderRadius: '6px', border: '1px solid #e5e7eb'}}>
                            <h4 style={{margin: '0 0 0.5rem 0'}}>模块控制</h4>
                            {session.modules.map((module: any) => {
                              const isModuleActive = runtime?.activeModuleId === module.id

                              return (
                                <div key={module.id} style={{marginBottom: '1rem', padding: '0.75rem', backgroundColor: isModuleActive ? '#dbeafe' : '#f9fafb', borderRadius: '4px'}}>
                                  <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem'}}>
                                    <strong>{module.name}</strong>
                                    <span style={{fontSize: '0.875rem', color: '#6b7280'}}>
                                      {module.type}{isModuleActive ? ' · 运行中' : ''}
                                    </span>
                                  </div>

                                  <div style={{display: 'flex', gap: '0.5rem'}}>
                                    {!isModuleActive ? (
                                      <button
                                        type="button"
                                        onClick={() => handleStartModule(module.id)}
                                        disabled={!connected || Boolean(runtime?.activeModuleId) || !module.enabled}
                                      >
                                        启动模块
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        className="flow-stop"
                                        onClick={handleStopModule}
                                        disabled={!connected}
                                      >
                                        停止模块
                                      </button>
                                    )}
                                  </div>

                                  {module.type === 'lightboard' && isModuleActive ? (
                                    <div style={{marginTop: '1rem', padding: '1rem', border: '1px solid #e5e7eb', borderRadius: '8px'}}>
                                      <h4 style={{margin: '0 0 0.75rem 0', fontSize: '0.9rem'}}>灯牌抽奖控制</h4>
                                      <div style={{display: 'flex', flexDirection: 'column', gap: '0.5rem'}}>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (!socket) return
                                            socket.emit('lightboard:show-qr', {}, (response?: { ok?: boolean; error?: string }) => {
                                              if (response?.error) {
                                                setToast({ message: response.error, type: 'error' })
                                              } else {
                                                setToast({ message: '已切换到扫码加入模式', type: 'success' })
                                              }
                                            })
                                          }}
                                          disabled={!connected}
                                          style={{padding: '0.5rem', fontSize: '0.875rem'}}
                                        >
                                          📱 扫码加入
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (!socket) return
                                            socket.emit('lightboard:manual-start', {}, (response?: { ok?: boolean; error?: string }) => {
                                              if (response?.error) {
                                                setToast({ message: response.error, type: 'error' })
                                              } else {
                                                setToast({ message: '已开始抽奖', type: 'success' })
                                              }
                                            })
                                          }}
                                          disabled={!connected}
                                          style={{padding: '0.5rem', fontSize: '0.875rem', backgroundColor: '#10b981', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer'}}
                                        >
                                          ✨ 手动开始抽奖
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (!socket) return
                                            socket.emit('lightboard:manual-stop', {}, (response?: { ok?: boolean; error?: string }) => {
                                              if (response?.error) {
                                                setToast({ message: response.error, type: 'error' })
                                              } else {
                                                setToast({ message: '已停止抽奖并选出获奖人', type: 'success' })
                                              }
                                            })
                                          }}
                                          disabled={!connected}
                                          style={{padding: '0.5rem', fontSize: '0.875rem', backgroundColor: '#ef4444', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer'}}
                                        >
                                          🛑 手动停止抽奖
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (!socket) return
                                            const seconds = prompt('请输入倒计时秒数（默认使用配置的秒数）：')
                                            const countdownSeconds = seconds ? parseInt(seconds) : undefined
                                            socket.emit('lightboard:countdown-start', { countdownSeconds }, (response?: { ok?: boolean; error?: string }) => {
                                              if (response?.error) {
                                                setToast({ message: response.error, type: 'error' })
                                              } else {
                                                setToast({ message: '已开始倒计时抽奖', type: 'success' })
                                              }
                                            })
                                          }}
                                          disabled={!connected}
                                          style={{padding: '0.5rem', fontSize: '0.875rem', backgroundColor: '#f59e0b', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer'}}
                                        >
                                          ⏰ 倒计时抽奖
                                        </button>
                                      </div>
                                      <p style={{marginTop: '0.75rem', fontSize: '0.75rem', color: '#6b7280'}}>
                                        提示：点击"扫码加入"显示大二维码，让宾客加入后，可选择"手动开始"或"倒计时"开始抽奖
                                      </p>
                                    </div>
                                  ) : null}

                                  {module.type === 'prize-grid' && isModuleActive ? (
                                    <div style={{marginTop: '1rem'}}>
                                      <div className="prize-board">
                                        <div className="prize-board-header">
                                          <span>
                                            未开礼盒：
                                            {prizeBoardSlots.length ? `${prizeCoveredCount}/${prizeBoardSlots.length}` : '—'}
                                          </span>
                                          <button
                                            type="button"
                                            disabled={!connected || prizeBoardSlots.length === 0}
                                            onClick={handleResetPrizeBoard}
                                          >
                                            全部盖上
                                          </button>
                                        </div>
                                        {prizeBoardSlots.length ? (
                                          <div className="prize-board-grid">
                                            {prizeBoardSlots.map((slot: any) => {
                                              const isRevealed = slot.revealed
                                              const isAvailable = prizeSelectableSet.has(slot.id)
                                              return (
                                                <button
                                                  key={slot.id}
                                                  type="button"
                                                  className="prize-board-cell"
                                                  data-revealed={isRevealed ? 'true' : undefined}
                                                  data-available={isAvailable ? 'true' : undefined}
                                                  disabled={!connected || (!isRevealed && !isAvailable)}
                                                  onClick={() => handleTogglePrizeSlot(slot.id, isRevealed)}
                                                >
                                                  <span className="prize-board-number">{slot.position}</span>
                                                  <strong>{slot.title}</strong>
                                                  {slot.subtitle ? <em>{slot.subtitle}</em> : null}
                                                  <span className="prize-board-action">
                                                    {isRevealed ? '盖上' : isAvailable ? '打开' : '待触发'}
                                                  </span>
                                                </button>
                                              )
                                            })}
                                          </div>
                                        ) : (
                                          <p className="prize-board-empty">尚未配置九宫格奖品</p>
                                        )}
                                        <p className="prize-board-hint">提示：点击格子可手动控制开合，重置后全部恢复遮挡。</p>
                                      </div>
                                    </div>
                                  ) : null}
                                </div>
                              )
                            })}
                          </div>
                        ) : null}
                      </div>
                    )
                  })}
                </>
              )}
            </div>

            {/* 危险操作区域 */}
            <div style={{
              marginTop: '3rem',
              padding: '1.5rem',
              border: '2px solid #ef4444',
              borderRadius: '8px',
              backgroundColor: '#fef2f2'
            }}>
              <h3 style={{ color: '#dc2626', marginBottom: '0.5rem', fontSize: '1rem' }}>
                ⚠️ 危险操作
              </h3>
              <p style={{ fontSize: '0.875rem', color: '#991b1b', marginBottom: '1rem' }}>
                清空所有 Sessions、游戏进度和抽奖记录。此操作不可恢复！
              </p>
              <button
                type="button"
                onClick={handleClearAllData}
                style={{
                  padding: '0.5rem 1rem',
                  backgroundColor: '#dc2626',
                  color: 'white',
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontSize: '0.875rem',
                  fontWeight: 'bold'
                }}
                onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#b91c1c'}
                onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#dc2626'}
              >
                清空全部数据
              </button>
            </div>
          </div>
        </section>
        <ParticipantsPanel state={state} participants={onlineParticipants} />
      </main>
      {toast ? <div className={`admin-toast ${toast.type ?? 'info'}`}>{toast.message}</div> : null}
      {isSessionFormOpen && eventId ? (
        <SessionForm
          eventId={eventId}
          session={editingSession}
          onSave={handleSaveSession}
          onCancel={() => {
            setSessionFormOpen(false)
            setEditingSession(undefined)
          }}
        />
      ) : null}
    </div>
  )
}

export default AdminEvent
