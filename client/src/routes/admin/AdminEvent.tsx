import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import QRCode from 'react-qr-code'
import { motion } from 'framer-motion'
import { useEventSocket } from '../../hooks/useEventSocket.ts'
import { api } from '../../utils/api.ts'
import type {
  AudienceModuleType,
  EventState,
  FlowRuntime,
  FlowStep,
  FlowAudienceConfig,
  FlowPrizeConfig,
  ParticipantState,
  PrizeGridSlot,
  PrizeModuleType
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

type ModalType = 'interaction' | 'music' | 'media'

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
  }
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
      description: ''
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
  const { connected, connecting, error, state, emit, socket } = useEventSocket({
    eventId,
    role: 'admin'
  })
  const [toast, setToast] = useState<{ message: string; type?: string } | null>(null)
  const [now, setNow] = useState(Date.now())
  const [localFlows, setLocalFlows] = useState<FlowStep[]>([])
  const [flowError, setFlowError] = useState<string | null>(null)
  const [isSavingFlow, setIsSavingFlow] = useState(false)
  const [flowForm, setFlowForm] = useState<FlowFormState>(createInitialFlowForm())
  const [isModalOpen, setModalOpen] = useState(false)
  const [modalType, setModalType] = useState<ModalType>('interaction')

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
    if (state && 'flows' in state.event.config) {
      setLocalFlows(state.event.config.flows ?? [])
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
    currentStep?: { id: string; type: FlowStep['type']; name: string }
    showQr?: boolean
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
  const currentStepId = currentStep?.id
  const flows = localFlows
  const showQr = moduleData.showQr === true
  const hasBlockingFlow = Boolean(activeFlow && activeFlow.status !== 'completed')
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
  const activeFlowLabel = useMemo(() => {
    if (!activeFlow) return ''
    const audienceLabel = AUDIENCE_OPTIONS.find((opt) => opt.value === activeFlow.audienceModule)?.label ?? activeFlow.audienceModule
    const prizeLabel = PRIZE_OPTIONS.find((opt) => opt.value === activeFlow.prizeModule)?.label ?? activeFlow.prizeModule
    return `${audienceLabel} + ${prizeLabel}`
  }, [activeFlow])

  const stageLabel = useMemo(() => {
    switch (state?.stage) {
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

  const disableLightboardStart = state?.stage === 'lightboard-running'
  const disableRaceStart =
    state?.stage === 'race-running' || state?.stage === 'race-countdown'
  const disablePrizeStart = state?.stage === 'prize-selection'

  const handleOpenModal = (type: ModalType = 'interaction') => {
    setModalType(type)
    setFlowForm(createInitialFlowForm())
    setFlowError(null)
    setModalOpen(true)
  }

  const handleCloseModal = () => {
    setModalOpen(false)
    setFlowError(null)
  }

  const handleCreateFlow = async (event: FormEvent) => {
    event.preventDefault()
    if (!eventId) return
    setFlowError(null)
    setIsSavingFlow(true)
    try {
      const rounds = Math.min(9, Math.max(1, flowForm.rounds))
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
            const gridSlots = flowForm.gridSlots.map((slot, index) => ({
              id: generateId(`grid${index + 1}`),
              title: slot.title.trim() || `礼物 ${index + 1}`,
              subtitle: slot.subtitle?.trim() || '',
              weight: 1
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
              id: generateId(`fixed${index + 1}`),
              title: slot.title.trim() || `指定礼物 ${index + 1}`,
              subtitle: slot.subtitle?.trim() || '',
              weight: 1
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
                id: generateId(`pool${index + 1}`),
                title: slot.title.trim() || `候选礼物 ${index + 1}`,
                subtitle: slot.subtitle?.trim() || '',
                weight: 1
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

        newStep = {
          id: generateId('flow'),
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
          id: generateId('music'),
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
        const { mode, imageUrl, videoUrl, audioUrl, backgroundColor, description } =
          flowForm.media
        if (mode === 'image' && !imageUrl.trim()) {
          throw new Error('请填写图片链接')
        }
        if (mode === 'video' && !videoUrl.trim()) {
          throw new Error('请填写视频链接')
        }
        newStep = {
          id: generateId('media'),
          type: 'media',
          name: flowForm.name || (mode === 'video' ? '播放视频' : '播放图片'),
          media: {
            mode,
            imageUrl: imageUrl.trim() || undefined,
            videoUrl: videoUrl.trim() || undefined,
            audioUrl: audioUrl.trim() || undefined,
            backgroundColor: backgroundColor.trim() || undefined,
            description: description.trim() || undefined
          }
        }
      }

      const nextFlows = [...flows, newStep]
      await api.updateEvent(eventId, { config: { flows: nextFlows } })
      setLocalFlows(nextFlows)
      const latestState = await api.fetchEventState(eventId)
      const latestConfig = (latestState.state as {
        event: { config: { flows?: FlowStep[] } }
      }).event.config
      setLocalFlows(latestConfig.flows ?? [])
      setFlowForm(createInitialFlowForm())
      handleCloseModal()
    } catch (err) {
      setFlowError(err instanceof Error ? err.message : '玩法保存失败')
    } finally {
      setIsSavingFlow(false)
    }
  }

  const handleStartFlow = (step: FlowStep) => {
    if (!socket) return
    socket.emit('flow:start', { flowId: step.id }, (response?: { ok?: boolean; error?: string }) => {
      if (response?.error) {
        setToast({ message: response.error, type: 'error' })
      }
    })
  }

  const handleMoveFlow = (index: number, direction: -1 | 1) => {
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
        <section className="panel">
          <header>
            <h2>互动环节控制</h2>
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
          <div className="module-controls">
            <div className="module-card">
              <h3>灯牌抽奖</h3>
              <p>随机从当前在线宾客中选出一名幸运儿。</p>
              <div className="actions">
                <button
                  disabled={!connected || disableLightboardStart}
                  onClick={() =>
                    connected &&
                    !disableLightboardStart &&
                    emit('module:trigger', { module: 'lightboard', action: 'start' })
                  }
                >
                  开始抽奖
                </button>
                <button
                  disabled={!connected}
                  onClick={() => connected && emit('module:trigger', { module: 'lightboard', action: 'stop' })}
                >
                  结束
                </button>
              </div>
            </div>
            <div className="module-card">
              <h3>摇一摇赛跑</h3>
              <p>宾客通过摇晃手机参与赛跑，先冲线者胜。</p>
              <div className="actions">
                <button
                  disabled={!connected || disableRaceStart}
                  onClick={() =>
                    connected &&
                    !disableRaceStart &&
                    emit('module:trigger', { module: 'race', action: 'start' })
                  }
                >
                  开始赛跑
                </button>
                <button
                  disabled={!connected}
                  onClick={() => connected && emit('module:trigger', { module: 'race', action: 'stop' })}
                >
                  强制结束
                </button>
              </div>
            </div>
            <div className="module-card">
              <h3>九宫格选礼</h3>
              <p>中奖者从九宫格中选择一份礼品。</p>
              <div className="actions">
                <button
                  disabled={!connected || disablePrizeStart}
                  onClick={() =>
                    connected &&
                    !disablePrizeStart &&
                    emit('module:trigger', { module: 'prize-grid', action: 'start' })
                  }
                >
                  开启九宫格
                </button>
              </div>
            </div>
          </div>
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
                <h3>添加新环节</h3>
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
                    onClick={() => setModalType(option.value as ModalType)}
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
            <h2>玩法编排</h2>
            <div className="flow-header-actions">
              <button
                type="button"
                className="flow-add"
                onClick={() => handleOpenModal('interaction')}
              >
                + 添加环节
              </button>
              {activeFlow ? (
                <button type="button" className="flow-stop" onClick={handleStopFlow}>
                  停止当前玩法
                </button>
              ) : null}
            </div>
          </header>
          <div className="flow-content">
            <div className="flow-list">
              {flows.length === 0 ? (
                <p className="panel-empty">尚未创建玩法环节，点击“添加环节”开始配置。</p>
              ) : (
                flows.map((flow, index) => {
                  const moveUpDisabled = index === 0
                  const moveDownDisabled = index === flows.length - 1

                  if (flow.type === 'interaction') {
                    const interaction = flow.interaction
                    const audienceLabel = AUDIENCE_OPTIONS.find((opt) => opt.value === interaction.audience.module)?.label ?? interaction.audience.module
                    const prizeLabel = PRIZE_OPTIONS.find((opt) => opt.value === interaction.prize.module)?.label ?? interaction.prize.module
                    const palette = interaction.audience.module === 'lightboard'
                      ? (interaction.audience.config?.shimmerPalette ?? [])
                      : undefined
                    const blessingTemplate = interaction.audience.module === 'lightboard'
                      ? interaction.audience.config?.blessingTemplate
                      : undefined
                    const raceConfig = interaction.audience.module === 'race' ? interaction.audience.config : undefined
                    let prizeSummary = ''
                    if (interaction.prize.module === 'grid') {
                      prizeSummary = (interaction.prize.config.gridSlots ?? [])
                        .slice(0, interaction.rounds)
                        .map((slot) => slot.title)
                        .join('，')
                    } else if (interaction.prize.module === 'fixed') {
                      prizeSummary = interaction.prize.config.sequence
                        .slice(0, interaction.rounds)
                        .map((slot) => slot.title)
                        .join(' → ')
                    } else {
                      prizeSummary = interaction.prize.config.pool.map((slot) => slot.title).join('，')
                    }
                    return (
                      <div key={flow.id} className="flow-card">
                        <div className="flow-card-header">
                          <h3>{flow.name}</h3>
                          <span>{interaction.rounds} 轮 · {audienceLabel} + {prizeLabel}</span>
                        </div>
                        <ul>
                          <li>选观众：{audienceLabel}</li>
                          {palette && palette.length ? (
                            <li>灯牌颜色：{palette.join('、')}</li>
                          ) : null}
                          {blessingTemplate ? <li>祝福语：{blessingTemplate}</li> : null}
                          {raceConfig ? (
                            <li>
                              赛跑设置：{raceConfig?.targetShakes ?? '默认'} 次 · 倒计时 {raceConfig?.countdownSeconds ?? '默认'} 秒
                            </li>
                          ) : null}
                          <li>选奖品：{prizeLabel}</li>
                          <li>奖品预设：{prizeSummary || '未配置'}</li>
                        </ul>
                        <div className="flow-card-actions">
                          <button
                            type="button"
                            className="flow-move"
                            onClick={() => handleMoveFlow(index, -1)}
                            disabled={moveUpDisabled}
                          >
                            ↑ 上移
                          </button>
                          <button
                            type="button"
                            className="flow-move"
                            onClick={() => handleMoveFlow(index, 1)}
                            disabled={moveDownDisabled}
                          >
                            ↓ 下移
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStartFlow(flow)}
                            disabled={
                              !connected ||
                              (activeFlow &&
                                activeFlow.type === 'interaction' &&
                                activeFlow.id !== flow.id &&
                                activeFlow.status !== 'completed') ||
                              currentStepId === flow.id
                            }
                          >
                            开始互动
                          </button>
                        </div>
                      </div>
                    )
                  }

                  if (flow.type === 'music') {
                    return (
                      <div key={flow.id} className="flow-card">
                        <div className="flow-card-header">
                          <h3>{flow.name}</h3>
                          <span>播放音乐</span>
                        </div>
                        <ul>
                          <li>音频链接：{flow.music.audioUrl}</li>
                          <li>循环播放：{flow.music.loop ? '是' : '否'}</li>
                          {flow.music.durationSeconds ? (
                            <li>预计时长：{flow.music.durationSeconds} 秒</li>
                          ) : null}
                        </ul>
                        <div className="flow-card-actions">
                          <button
                            type="button"
                            className="flow-move"
                            onClick={() => handleMoveFlow(index, -1)}
                            disabled={moveUpDisabled}
                          >
                            ↑ 上移
                          </button>
                          <button
                            type="button"
                            className="flow-move"
                            onClick={() => handleMoveFlow(index, 1)}
                            disabled={moveDownDisabled}
                          >
                            ↓ 下移
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStartFlow(flow)}
                            disabled={!connected || hasBlockingFlow || currentStepId === flow.id}
                          >
                            开始播放
                          </button>
                        </div>
                      </div>
                    )
                  }

                  return (
                    <div key={flow.id} className="flow-card">
                      <div className="flow-card-header">
                        <h3>{flow.name}</h3>
                        <span>{flow.media.mode === 'video' ? '播放视频' : '展示图片'}</span>
                      </div>
                      <ul>
                        {flow.media.mode === 'image' ? (
                          <li>图片链接：{flow.media.imageUrl || '未填写'}</li>
                        ) : (
                          <li>视频链接：{flow.media.videoUrl || '未填写'}</li>
                        )}
                        {flow.media.audioUrl ? <li>背景音乐：{flow.media.audioUrl}</li> : null}
                        {flow.media.description ? <li>说明：{flow.media.description}</li> : null}
                      </ul>
                      <div className="flow-card-actions">
                        <button
                          type="button"
                          className="flow-move"
                          onClick={() => handleMoveFlow(index, -1)}
                          disabled={moveUpDisabled}
                        >
                          ↑ 上移
                        </button>
                        <button
                          type="button"
                          className="flow-move"
                          onClick={() => handleMoveFlow(index, 1)}
                          disabled={moveDownDisabled}
                        >
                          ↓ 下移
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartFlow(flow)}
                          disabled={!connected || hasBlockingFlow || currentStepId === flow.id}
                        >
                          开始展示
                        </button>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </section>
        <ParticipantsPanel state={state} participants={onlineParticipants} />
      </main>
      {toast ? <div className={`admin-toast ${toast.type ?? 'info'}`}>{toast.message}</div> : null}
    </div>
  )
}

export default AdminEvent
