import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties
} from 'react'
import { useParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useEventSocket } from '../../hooks/useEventSocket.ts'
import type { FlowRuntime, ParticipantState, PrizeGridSlot } from '../../types.ts'
import './mobile.css'

const COLORS = ['#ff9ebd', '#ffe07c', '#b0f4d2', '#c4b5fd', '#ffbb88']

type JoinStatus = 'idle' | 'submitting' | 'joined'

export function MobileView() {
  const { eventId } = useParams<{ eventId: string }>()
  const { connected, state, emit, socket } = useEventSocket({ eventId, role: 'mobile' })
  const defaultName = useMemo(
    () => `幸福宾客${Math.floor(1000 + Math.random() * 9000)}`,
    []
  )
  const [form, setForm] = useState({
    displayName: defaultName,
    blessing: '百年好合',
    lightColor: COLORS[0]
  })
  const [joinStatus, setJoinStatus] = useState<JoinStatus>('idle')
  const [selfParticipant, setSelfParticipant] = useState<ParticipantState | null>(null)
  const [celebrate, setCelebrate] = useState(false)
  const [now, setNow] = useState(Date.now())
  const autoJoinRef = useRef(false)
  const stage = state?.stage ?? 'idle'
  const moduleData = (state?.moduleData ?? {}) as Record<string, unknown>
  const countdownEndsAt = moduleData.countdownEndsAt as number | undefined
  const countdownSeconds = countdownEndsAt
    ? Math.max(0, Math.ceil((countdownEndsAt - now) / 1000))
    : undefined
  const slots = moduleData.slots as PrizeGridSlot[] | undefined
  const selectedSlotId = moduleData.selectedSlotId as string | undefined
  const prize = moduleData.prize as PrizeGridSlot | undefined
  const winnerId = moduleData.winnerId as string | undefined
  const activeFlow = moduleData.flow as FlowRuntime | undefined

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(interval)
  }, [])

  const heroTitle = useMemo(() => {
    switch (stage) {
      case 'lightboard-running':
        return '灯牌抽奖进行中'
      case 'lightboard-winner':
        return selfParticipant?.isWinner ? '恭喜你中奖了！' : '幸运嘉宾诞生'
      case 'race-countdown':
        return '摇动手机 准备出发'
      case 'race-running':
        return '不停点击奔跑吧！'
      case 'race-finished':
        return '赛跑结束'
      case 'prize-selection':
        return winnerId === selfParticipant?.id ? '请选择礼物' : '等待礼物揭晓'
      case 'prize-reveal':
        return prize ? `礼物：${prize.title}` : '礼物揭晓'
      case 'music-playing':
        return '婚礼音乐时刻'
      case 'media-playing':
        return '精彩瞬间展示'
      default:
        return state?.event.name ?? 'JoyLink 婚礼互动'
    }
  }, [stage, state?.event.name, selfParticipant?.id, selfParticipant?.isWinner, winnerId, prize])

  const handleJoin = useCallback(() => {
    const displayNameValue = (form.displayName || defaultName).trim()
    const blessingValue = form.blessing?.trim() ?? ''
    if (!connected || joinStatus === 'submitting' || !displayNameValue) {
      return
    }
    setJoinStatus('submitting')
    emit(
      'participant:join',
      {
        displayName: displayNameValue,
        blessing: blessingValue,
        lightColor: form.lightColor,
        metadata: { lastSeen: Date.now() }
      },
      (response: { participant?: ParticipantState; error?: string }) => {
        if (response?.participant) {
          setSelfParticipant(response.participant)
          setJoinStatus('joined')
          setForm((prev) => ({
            ...prev,
            displayName: response.participant.displayName || displayNameValue,
            blessing: response.participant.blessing ?? prev.blessing ?? '',
            lightColor: response.participant.lightColor || prev.lightColor
          }))
        } else {
          setJoinStatus('idle')
          autoJoinRef.current = false
          console.error(response?.error)
        }
      }
    )
  }, [connected, defaultName, emit, form.blessing, form.displayName, form.lightColor, joinStatus])

  const handleUpdateProfile = useCallback(() => {
    const displayNameValue = (form.displayName || defaultName).trim()
    const blessingValue = form.blessing?.trim() ?? ''
    if (!connected || !selfParticipant || joinStatus === 'submitting' || !displayNameValue) {
      return
    }
    setJoinStatus('submitting')
    emit(
      'participant:update',
      {
        displayName: displayNameValue,
        blessing: blessingValue,
        lightColor: form.lightColor,
        metadata: { lastSeen: Date.now() }
      },
      (response: { participant?: ParticipantState; error?: string }) => {
        if (response?.participant) {
          setSelfParticipant(response.participant)
          setForm((prev) => ({
            ...prev,
            displayName: response.participant.displayName || displayNameValue,
            blessing: response.participant.blessing ?? prev.blessing ?? '',
            lightColor: response.participant.lightColor || prev.lightColor
          }))
        } else if (response?.error) {
          console.error(response.error)
        }
        setJoinStatus('joined')
      }
    )
  }, [connected, defaultName, emit, form.blessing, form.displayName, form.lightColor, joinStatus, selfParticipant])

  useEffect(() => {
    if (!connected) {
      autoJoinRef.current = false
    }
  }, [connected])

  useEffect(() => {
    if (connected && socket && joinStatus === 'idle' && !autoJoinRef.current) {
      autoJoinRef.current = true
      handleJoin()
    }
  }, [connected, handleJoin, joinStatus, socket])

  useEffect(() => {
    if (!selfParticipant || !state) return
    const refreshed = state.participants.find((p) => p.id === selfParticipant.id)
    if (refreshed) {
      setSelfParticipant(refreshed)
    }
  }, [state, selfParticipant])

  useEffect(() => {
    if (!selfParticipant?.isWinner) return
    setCelebrate(true)
    const timer = window.setTimeout(() => setCelebrate(false), 4000)
    return () => window.clearTimeout(timer)
  }, [selfParticipant?.isWinner])

  useEffect(() => {
    if (!socket) return
    const handleWin = (payload: { winnerId: string }) => {
      if (payload.winnerId === selfParticipant?.id) {
        setCelebrate(true)
        window.setTimeout(() => setCelebrate(false), 4000)
      }
    }
    socket.on('lightboard:win', handleWin)
    return () => {
      socket.off('lightboard:win', handleWin)
    }
  }, [socket, selfParticipant?.id])

  const handleShake = () => {
    if (stage !== 'race-running') return
    emit('race:shake')
    if (navigator.vibrate) {
      navigator.vibrate(15)
    }
  }

  const handlePrizePick = (slotId: string) => {
    emit(
      'prize:grid:pick',
      { slotId },
      (response: { ok?: boolean; error?: string }) => {
        if (!response?.ok && response?.error) {
          alert(response.error)
        }
      }
    )
  }

  const isJoinedWinner = selfParticipant?.id && winnerId === selfParticipant.id
  const isJoined = joinStatus === 'joined'

  return (
    <div className="mobile-root" style={{ '--tone': form.lightColor } as CSSProperties}>
      <div className="mobile-bg" />
      <main className={`mobile-main ${celebrate ? 'celebrate' : ''}`}>
        <motion.h1 layout>{heroTitle}</motion.h1>
        <p className="mobile-subtitle">一起见证幸福时刻 · 即刻参与互动抽奖</p>
        {activeFlow ? (
          <p className="flow-hint">
            当前玩法：{activeFlow.name}（第 {activeFlow.currentRound}/{activeFlow.totalRounds} 轮）
          </p>
        ) : null}

        {stage === 'lightboard-running' && countdownSeconds !== undefined ? (
          <div className="mobile-countdown">{countdownSeconds}s</div>
        ) : null}

        <div className="join-card" data-joined={isJoined ? 'yes' : undefined}>
          <label>
            我的姓名 / 昵称
            <input
              value={form.displayName ?? ''}
              maxLength={16}
              placeholder="填写一个称呼"
              onChange={(event) =>
                setForm((prev) => ({ ...prev, displayName: event.target.value }))
              }
            />
          </label>
          <label>
            祝福语
            <input
              value={form.blessing ?? ''}
              maxLength={24}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, blessing: event.target.value }))
              }
            />
          </label>
          <div className="color-picker">
            <span>灯牌颜色</span>
            <div className="color-options">
              {COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  style={{ backgroundColor: color }}
                  className={color === form.lightColor ? 'active' : ''}
                  onClick={() => setForm((prev) => ({ ...prev, lightColor: color }))}
                />
              ))}
            </div>
          </div>
          <button
            type="button"
            className="join-button"
            disabled={!connected || joinStatus === 'submitting'}
            onClick={isJoined ? handleUpdateProfile : handleJoin}
          >
            {joinStatus === 'submitting'
              ? '提交中…'
              : isJoined
              ? '更新资料'
              : connected
              ? '加入互动'
              : '等待连接...'}
          </button>
          <p className="connection-info">
            {connected
              ? isJoined
                ? '已加入互动，可随时更新信息'
                : '已连接婚礼大屏'
              : '正在连接活动...'}
          </p>
        </div>

        {joinStatus === 'joined' ? (
          <div className="joined-card">
            <motion.div className="light-card" layout>
              <span className="light-glow" />
              <strong>{selfParticipant?.displayName}</strong>
              <p>{selfParticipant?.blessing}</p>
            </motion.div>
            {stage === 'race-running' ? (
              <button className="shake-button" onClick={handleShake}>
                疯狂点击加速
              </button>
            ) : null}
            {stage === 'prize-selection' && slots ? (
              <div className="mobile-grid">
                {slots.map((slot) => (
                  <button
                    key={slot.id}
                    className={`mobile-grid-cell ${selectedSlotId === slot.id ? 'selected' : ''}`}
                    disabled={!isJoinedWinner || selectedSlotId !== undefined}
                    onClick={() => handlePrizePick(slot.id)}
                  >
                    <span>{slot.title}</span>
                    {slot.subtitle ? <p>{slot.subtitle}</p> : null}
                  </button>
                ))}
              </div>
            ) : null}
            {stage === 'prize-reveal' && prize ? (
              <div className="mobile-prize-reveal">
                <h3>{prize.title}</h3>
                {prize.subtitle ? <p>{prize.subtitle}</p> : null}
              </div>
            ) : null}
            <p className="tip">
              {stage === 'race-running'
                ? '极速点击屏幕，带动你的灯牌冲线！'
                : '保持屏幕常亮，等待主持人指令，精彩马上开始！'}
            </p>
          </div>
        ) : null}
      </main>
    </div>
  )
}

export default MobileView
