import { useEffect, useMemo, useState, type CSSProperties, type JSX } from 'react'
import { useParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import QRCode from 'react-qr-code'
import { useEventSocket } from '../../hooks/useEventSocket.ts'
import type {
  FlowRuntime,
  ParticipantState,
  PrizeGridSlotState,
  MusicStepConfig,
  MediaStepConfig,
  FlowStep,
  DisplayConfig,
  DisplayContentScale
} from '../../types.ts'
import './screen.css'

const EMPTY_PARTICIPANTS: ParticipantState[] = []

const STAGE_SCALE_MAP: Record<DisplayContentScale, number> = {
  compact: 0.92,
  standard: 1,
  roomy: 1.08
}

function parseAspectRatioString(aspectRatio?: string): { width: number; height: number } {
  if (typeof aspectRatio !== 'string') {
    return { width: 16, height: 9 }
  }
  const match = aspectRatio.trim().match(/^([0-9]+(?:\.[0-9]+)?)\s*:\s*([0-9]+(?:\.[0-9]+)?)$/)
  if (!match) {
    return { width: 16, height: 9 }
  }
  const width = Number.parseFloat(match[1])
  const height = Number.parseFloat(match[2])
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: 16, height: 9 }
  }
  return { width, height }
}

function ParticipantCard({ participant }: { participant: ParticipantState }) {
  return (
    <motion.div
      className="screen-participant"
      data-winner={participant.isWinner ? 'yes' : undefined}
      style={{ '--color-accent': participant.lightColor } as CSSProperties}
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.4 }}
    >
      {participant.avatarUri ? (
        <div className="participant-avatar-wrapper">
          <img
            src={participant.avatarUri}
            alt={participant.displayName}
            className="participant-avatar"
          />
        </div>
      ) : null}
      <strong>{participant.displayName}</strong>
      {participant.blessing ? <span>{participant.blessing}</span> : null}
      {participant.isWinner ? <em>幸运嘉宾</em> : null}
    </motion.div>
  )
}

function renderPrizeGrid(
  slots: PrizeGridSlotState[] = [],
  selectedSlotId?: string,
  selectableSlotIds: string[] = []
): JSX.Element {
  const selectableSet = new Set(selectableSlotIds)
  const orderedSlots = [...slots].sort(
    (a, b) => a.position - b.position || a.id.localeCompare(b.id)
  )
  return (
    <div className="screen-grid-9">
      {orderedSlots.map((slot, index) => {
        const slotNumber = slot.position ?? index + 1
        const isSelected = selectedSlotId === slot.id
        const isRevealed = slot.revealed || isSelected
        return (
          <div
            key={slot.id}
            className="grid-cell"
            data-revealed={isRevealed ? 'true' : undefined}
            data-selected={isSelected ? 'true' : undefined}
            data-selectable={selectableSet.has(slot.id) ? 'true' : undefined}
          >
            <div className="grid-cell-inner">
              <div className="grid-face grid-cover">
                <span className="grid-number">{slotNumber}</span>
              </div>
              <div className="grid-face grid-prize">
                <span className="grid-prize-title">{slot.title}</span>
                {slot.subtitle ? <p className="grid-prize-subtitle">{slot.subtitle}</p> : null}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function ScreenView() {
  const { eventId } = useParams<{ eventId: string }>()
  const { state } = useEventSocket({ eventId, role: 'screen' })
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(interval)
  }, [])

  const participants = state?.participants ?? EMPTY_PARTICIPANTS
  const onlineParticipants = useMemo(
    () => participants.filter((participant) => participant.isOnline !== false),
    [participants]
  )
  const moduleData = (state?.moduleData ?? {}) as Record<string, unknown> & {
    flow?: FlowRuntime
    currentStep?: { id: string; type: FlowStep['type']; name: string }
    showQr?: boolean
    music?: MusicStepConfig
    media?: MediaStepConfig
  }
  const activeFlow = moduleData.flow
  const currentStep = moduleData.currentStep
  const displayConfig = state?.event.config.display as DisplayConfig | undefined
  const { width: aspectWidth, height: aspectHeight } = useMemo(
    () => parseAspectRatioString(displayConfig?.aspectRatio),
    [displayConfig?.aspectRatio]
  )
  const ratioNumeric = aspectHeight === 0 ? 16 / 9 : aspectWidth / aspectHeight
  const fullscreenTiling = displayConfig?.fullscreenTiling === true
  const stageWrapperStyle = useMemo(
    () => {
      if (fullscreenTiling) {
        // 平铺模式：100% 填充浏览器窗口
        return {
          '--stage-aspect': 'auto',
          '--stage-ratio': 'auto',
          width: '100vw',
          height: '100vh',
          aspectRatio: 'auto'
        } as CSSProperties
      }
      // 正常模式：按比例缩放
      return {
        '--stage-aspect': `${aspectWidth} / ${aspectHeight}`,
        '--stage-ratio': `${ratioNumeric}`,
        aspectRatio: `${aspectWidth} / ${aspectHeight}`
      } as CSSProperties
    },
    [aspectWidth, aspectHeight, ratioNumeric, fullscreenTiling]
  )
  const contentScale: DisplayContentScale = displayConfig?.contentScale && STAGE_SCALE_MAP[displayConfig.contentScale]
    ? displayConfig.contentScale
    : 'standard'
  const hideHeader = displayConfig?.hiddenSections?.header === true
  const hideParticipants = displayConfig?.hiddenSections?.participants === true
  const hideFooter = displayConfig?.hiddenSections?.footer === true
  const hideQr = displayConfig?.hiddenSections?.qr === true
  const showHeader = !hideHeader
  const showParticipants = !hideParticipants
  const showFooter = !hideFooter
  const showQr = moduleData.showQr === true && !hideQr
  const stageClassName = `screen-stage scale-${contentScale}`
  const musicConfig = moduleData.music as MusicStepConfig | undefined
  const mediaConfig = moduleData.media as MediaStepConfig | undefined
  const countdownEndsAt = moduleData.countdownEndsAt as number | undefined
  const countdownSeconds = countdownEndsAt
    ? Math.max(0, Math.ceil((countdownEndsAt - now) / 1000))
    : undefined
  const winnerName = moduleData.winnerName as string | undefined
  const slotStates = moduleData.slots as PrizeGridSlotState[] | undefined
  const selectableSlotIds = moduleData.selectableSlotIds as string[] | undefined
  const prizeSlot = moduleData.prize as PrizeGridSlotState | undefined
  const selectedSlotId = moduleData.selectedSlotId as string | undefined
  const raceProgressTarget =
    (moduleData.race as { targetShakes?: number } | undefined)?.targetShakes ?? 100
  const mediaFullScreen = mediaConfig?.fullScreen === true

  const raceParticipants = useMemo(() => {
    if (!onlineParticipants.length) return []
    return onlineParticipants
      .filter((participant) => participant.progress !== undefined)
      .map((participant) => ({
        ...participant,
        progressPercent: Math.min(
          100,
          ((participant.progress ?? 0) / raceProgressTarget) * 100
        )
      }))
      .sort((a, b) => (b.progress ?? 0) - (a.progress ?? 0))
  }, [onlineParticipants, raceProgressTarget])

  const joinUrl = useMemo(() => {
    if (!eventId) return ''
    return `${window.location.origin}/mobile/${eventId}`
  }, [eventId])

  const headline = useMemo(() => {
    switch (state?.stage) {
      case 'lightboard-joining':
        return '灯牌抽奖 · 扫码加入'
      case 'lightboard-running':
        return '灯牌抽奖 · 倒计时'
      case 'lightboard-winner':
        return '恭喜幸运嘉宾'
      case 'race-countdown':
        return '摇一摇赛跑 · 准备'
      case 'race-running':
        return '摇一摇赛跑'
      case 'race-finished':
        return '赛跑结果'
      case 'prize-selection':
        return '九宫格互动 · 等待选择'
      case 'prize-reveal':
        return '礼物揭晓'
      case 'music-playing':
        return '音乐时刻'
      case 'media-playing':
        return '精彩瞬间'
      default:
        return state?.event.name ?? 'JoyLink 互动大屏'
    }
  }, [state?.stage, state?.event.name])

  return (
    <div className={`screen-root ${fullscreenTiling ? 'fullscreen-tiling' : ''}`}>
      <div className="screen-overlay" />
      <div className="screen-stage-wrapper" style={stageWrapperStyle}>
        <div className="screen-stage-sizer">
          <div className={stageClassName}>
            {showHeader ? (
              <header className="screen-header">
                <motion.h1 layout>{headline}</motion.h1>
                <p>
                  活动 ID：{eventId} · 在线宾客 {onlineParticipants.length}
                </p>
                {activeFlow ? (
                  <p className="screen-flow">玩法：{activeFlow.name} · 第 {activeFlow.currentRound}/{activeFlow.totalRounds} 轮</p>
                ) : currentStep ? (
                  <p className="screen-flow">当前环节：{currentStep.name}</p>
                ) : null}
              </header>
            ) : null}
            <main className="screen-main">
              <AnimatePresence mode="wait">
          {state?.stage === 'lightboard-joining' ? (
            <motion.div
              key="lightboard-joining"
              className="lightboard-joining"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
            >
              <h2 style={{fontSize: 'clamp(2rem, 4vw, 3rem)', marginBottom: '2rem'}}>扫码加入灯牌抽奖</h2>
              {showQr && eventId ? (
                <div style={{
                  backgroundColor: 'white',
                  padding: '2rem',
                  borderRadius: '24px',
                  display: 'inline-block',
                  boxShadow: '0 8px 32px rgba(0,0,0,0.15)'
                }}>
                  <QRCode
                    value={`${window.location.origin}/mobile/${eventId}`}
                    size={Math.min(window.innerWidth * 0.35, 400)}
                    level="M"
                  />
                </div>
              ) : null}
              <p style={{marginTop: '2rem', fontSize: '1.5rem', opacity: 0.9}}>
                已加入：{onlineParticipants.length} 人
              </p>
            </motion.div>
          ) : null}

          {state?.stage === 'lightboard-running' ? (
            <motion.div
              key="lightboard-running"
              className="lightboard-stage"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
            >
              <div className="lightboard-countdown">
                <span>{countdownSeconds ?? '…'}</span>
                <p>幸福闪耀倒计时</p>
              </div>
              {participants.length > 0 ? (
                <div className="participant-avatar-wall">
                  {participants.map((participant) => (
                    <motion.div
                      key={participant.id}
                      className="avatar-wall-item"
                      initial={{ opacity: 0, scale: 0.5 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.3 }}
                    >
                      {participant.avatarUri ? (
                        <img
                          src={participant.avatarUri}
                          alt={participant.displayName}
                          className="avatar-wall-img"
                        />
                      ) : (
                        <div className="avatar-wall-placeholder">
                          {participant.displayName.slice(0, 2)}
                        </div>
                      )}
                    </motion.div>
                  ))}
                </div>
              ) : null}
            </motion.div>
          ) : null}

          {state?.stage === 'lightboard-winner' ? (
            <motion.div
              key="lightboard-winner"
              className="lightboard-winner"
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
            >
              <h2>{winnerName ?? '幸运嘉宾'}</h2>
              <p>请上前领奖，幸福加倍！</p>
            </motion.div>
          ) : null}

          {state?.stage === 'race-running' || state?.stage === 'race-finished' ? (
            <motion.div
              key="race"
              className="race-stage"
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -30 }}
            >
              <div className="race-scoreboard">
                {raceParticipants.length === 0 ? (
                  <p>摇动手机，加入赛跑！</p>
                ) : (
                  raceParticipants.map((participant, index) => (
                    <div key={participant.id} className="race-lane">
                      <span className="race-rank">{index + 1}</span>
                      <div className="race-info">
                        <strong>{participant.displayName}</strong>
                        <div className="race-bar">
                          <div
                            className="race-bar-fill"
                            style={{ width: `${participant.progressPercent}%` }}
                          />
                        </div>
                      </div>
                      <span className="race-progress-label">
                        {participant.progress ?? 0}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          ) : null}

          {state?.stage === 'prize-selection' || state?.stage === 'prize-reveal' ? (
            <motion.div
              key="prize"
              className="prize-stage"
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
            >
              <div className="prize-header">
                <h2>{winnerName ?? '获奖嘉宾'}</h2>
                <p>请选择你心仪的礼物</p>
              </div>
              {renderPrizeGrid(slotStates ?? [], selectedSlotId, selectableSlotIds ?? [])}
              {state?.stage === 'prize-reveal' && prizeSlot ? (
                <div className="prize-reveal-card">
                  <span className="prize-reveal-number">幸运编号 {prizeSlot.position ?? '-'}</span>
                  <h3>{prizeSlot.title}</h3>
                  {prizeSlot.subtitle ? <p>{prizeSlot.subtitle}</p> : null}
                </div>
              ) : null}
            </motion.div>
          ) : null}

          {state?.stage === 'music-playing' ? (
            <motion.div
              key="music"
              className="music-stage"
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -30 }}
            >
              <h2>{currentStep?.name ?? '音乐播放'}</h2>
              <p className="music-detail">
                {musicConfig?.audioUrl ? '正在播放婚礼音乐' : '尚未配置音乐链接'}
              </p>
              <div className="music-meta">
                <span>{musicConfig?.loop ? '循环播放' : '单曲播放'}</span>
                {musicConfig?.durationSeconds ? (
                  <span>预计 {musicConfig.durationSeconds} 秒</span>
                ) : null}
              </div>
              {musicConfig?.audioUrl ? (
                <audio
                  key={musicConfig.audioUrl}
                  className="music-audio"
                  src={musicConfig.audioUrl}
                  controls
                  autoPlay
                  loop={musicConfig.loop ?? false}
                />
              ) : null}
            </motion.div>
          ) : null}

          {state?.stage === 'media-playing' ? (
            <motion.div
              key="media"
              className={mediaFullScreen ? 'media-stage media-stage-fullscreen' : 'media-stage'}
              style={mediaConfig?.backgroundColor ? { background: mediaConfig.backgroundColor } : undefined}
              initial={{ opacity: 0, y: 35 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -25 }}
            >
              <h2>{currentStep?.name ?? '精彩瞬间'}</h2>
              <div className={mediaFullScreen ? 'media-viewer media-viewer-fullscreen' : 'media-viewer'}>
                {mediaConfig?.mode === 'video' ? (
                  mediaConfig?.videoUrl ? (
                    <video
                      key={mediaConfig.videoUrl}
                      src={mediaConfig.videoUrl}
                      controls
                      autoPlay
                      loop
                      playsInline
                    />
                  ) : (
                    <p className="media-placeholder">暂无视频链接</p>
                  )
                ) : mediaConfig?.imageUrl ? (
                  <img src={mediaConfig.imageUrl} alt={mediaConfig.description ?? '婚礼图片'} />
                ) : (
                  <p className="media-placeholder">暂无图片链接</p>
                )}
              </div>
              {mediaConfig?.description ? (
                <p className="media-description">{mediaConfig.description}</p>
              ) : null}
              {mediaConfig?.audioUrl ? (
                <audio
                  key={`${mediaConfig.audioUrl}-bg`}
                  className="media-audio"
                  src={mediaConfig.audioUrl}
                  controls
                  autoPlay
                  loop
                />
              ) : null}
            </motion.div>
          ) : null}

          {!state?.stage || state.stage === 'idle' ? (
            <motion.div
              key="idle"
              className="idle-stage"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <p>等待下一轮互动开启，幸福累积中…</p>
            </motion.div>
          ) : null}
              </AnimatePresence>

              {showParticipants &&
              state?.stage !== 'race-running' &&
              state?.stage !== 'race-finished' &&
              state?.stage !== 'music-playing' &&
              state?.stage !== 'media-playing' ? (
                <div className="screen-grid">
                  {onlineParticipants.length === 0 ? (
                    <p className="screen-empty">请宾客扫码加入互动</p>
                  ) : (
                    onlineParticipants.map((participant) => (
                      <ParticipantCard key={participant.id} participant={participant} />
                    ))
                  )}
                </div>
              ) : null}
            </main>
            {showFooter ? <footer className="screen-footer">JoyLink · 婚礼互动时刻</footer> : null}
          </div>
          <AnimatePresence>
            {showQr && joinUrl ? (
              <motion.div
                key="screen-qr"
                className="screen-qr"
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
              >
                <h3>扫码加入互动</h3>
                <div className="screen-qr-code">
                  <QRCode value={joinUrl} size={160} bgColor="#ffffff" fgColor="#2f1741" />
                </div>
                <p>{joinUrl}</p>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}

export default ScreenView
