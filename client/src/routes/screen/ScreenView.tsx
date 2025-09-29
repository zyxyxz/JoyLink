import { useEffect, useMemo, useState, type CSSProperties, type JSX } from 'react'
import { useParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import QRCode from 'react-qr-code'
import { useEventSocket } from '../../hooks/useEventSocket.ts'
import type {
  FlowRuntime,
  ParticipantState,
  PrizeGridSlot,
  MusicStepConfig,
  MediaStepConfig,
  FlowStep
} from '../../types.ts'
import './screen.css'

const EMPTY_PARTICIPANTS: ParticipantState[] = []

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
      <strong>{participant.displayName}</strong>
      {participant.blessing ? <span>{participant.blessing}</span> : null}
      {participant.isWinner ? <em>幸运嘉宾</em> : null}
    </motion.div>
  )
}

function renderPrizeGrid(
  slots: PrizeGridSlot[] = [],
  selectedSlotId?: string
): JSX.Element {
  return (
    <div className="screen-grid-9">
      {slots.map((slot) => (
        <div
          key={slot.id}
          className={`grid-cell ${selectedSlotId === slot.id ? 'selected' : ''}`}
        >
          <span>{slot.title}</span>
          {slot.subtitle ? <p>{slot.subtitle}</p> : null}
        </div>
      ))}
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
  const showQr = moduleData.showQr === true
  const musicConfig = moduleData.music as MusicStepConfig | undefined
  const mediaConfig = moduleData.media as MediaStepConfig | undefined
  const countdownEndsAt = moduleData.countdownEndsAt as number | undefined
  const countdownSeconds = countdownEndsAt
    ? Math.max(0, Math.ceil((countdownEndsAt - now) / 1000))
    : undefined
  const winnerName = moduleData.winnerName as string | undefined
  const prizeSlot = moduleData.prize as PrizeGridSlot | undefined
  const slots = moduleData.slots as PrizeGridSlot[] | undefined
  const selectedSlotId = moduleData.selectedSlotId as string | undefined
  const raceProgressTarget =
    (moduleData.race as { targetShakes?: number } | undefined)?.targetShakes ?? 100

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
    <div className="screen-root">
      <div className="screen-overlay" />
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
      <main className="screen-main">
        <AnimatePresence mode="wait">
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
              {renderPrizeGrid(slots, selectedSlotId)}
              {state?.stage === 'prize-reveal' && prizeSlot ? (
                <div className="prize-reveal-card">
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
              className="media-stage"
              style={mediaConfig?.backgroundColor ? { background: mediaConfig.backgroundColor } : undefined}
              initial={{ opacity: 0, y: 35 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -25 }}
            >
              <h2>{currentStep?.name ?? '精彩瞬间'}</h2>
              <div className="media-viewer">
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

        {state?.stage === 'race-running' ||
        state?.stage === 'race-finished' ||
        state?.stage === 'music-playing' ||
        state?.stage === 'media-playing'
          ? null
          : (
            <div className="screen-grid">
              {onlineParticipants.length === 0 ? (
                <p className="screen-empty">请宾客扫码加入互动</p>
              ) : (
                onlineParticipants.map((participant) => (
                  <ParticipantCard key={participant.id} participant={participant} />
                ))
              )}
            </div>
          )}
      </main>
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
      <footer className="screen-footer">JoyLink · 婚礼互动时刻</footer>
    </div>
  )
}

export default ScreenView
