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
import type {
  FlowRuntime,
  ParticipantState,
  PrizeGridSlotState
} from '../../types.ts'
import {
  getWeChatCode,
  getWeChatUserInfo,
  cleanWeChatParams
} from '../../utils/wechat.ts'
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
    lightColor: COLORS[0],
    avatarUrl: '' // 微信头像
  })
  const [joinStatus, setJoinStatus] = useState<JoinStatus>('idle')
  const [selfParticipant, setSelfParticipant] = useState<ParticipantState | null>(null)
  const [celebrate, setCelebrate] = useState(false)
  const [now, setNow] = useState(Date.now())
  const [isEditingName, setIsEditingName] = useState(false)
  const [editedName, setEditedName] = useState('')
  const autoJoinRef = useRef(false)
  const wechatProcessedRef = useRef(false)
  const stage = state?.stage ?? 'idle'
  const isLightboardRunning = stage === 'lightboard-running'
  const isLightboardWinnerStage = stage === 'lightboard-winner'
  const moduleData = (state?.moduleData ?? {}) as Record<string, unknown>
  const countdownEndsAt = moduleData.countdownEndsAt as number | undefined
  const countdownSeconds = countdownEndsAt
    ? Math.max(0, Math.ceil((countdownEndsAt - now) / 1000))
    : undefined
  const slotStates = moduleData.slots as PrizeGridSlotState[] | undefined
  const selectableSlotIds = moduleData.selectableSlotIds as string[] | undefined
  const selectedSlotId = moduleData.selectedSlotId as string | undefined
  const prize = moduleData.prize as PrizeGridSlotState | undefined
  const orderedSlots = useMemo(
    () =>
      slotStates
        ? [...slotStates].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
        : [],
    [slotStates]
  )
  const selectableSlotSet = useMemo(
    () => new Set(selectableSlotIds ?? []),
    [selectableSlotIds]
  )
  const activeFlow = moduleData.flow as FlowRuntime | undefined
  const winnerId = moduleData.winnerId as string | undefined
  const isWinner = useMemo(() => {
    if (!selfParticipant) return false
    if (winnerId) {
      return winnerId === selfParticipant.id
    }
    return Boolean(selfParticipant.isWinner)
  }, [selfParticipant, winnerId])

  const stageClass = useMemo(() => {
    if (isLightboardRunning) return 'is-lightboard-running'
    if (isLightboardWinnerStage) {
      return isWinner ? 'is-lightboard-winner-self' : 'is-lightboard-winner-other'
    }
    return ''
  }, [isLightboardRunning, isLightboardWinnerStage, isWinner])

  const toneColor = useMemo(() => {
    if (isLightboardWinnerStage) {
      return isWinner ? '#ff1744' : '#ffd54f'
    }
    return form.lightColor
  }, [form.lightColor, isLightboardWinnerStage, isWinner])

  const stageGlow = useMemo(() => {
    if (isLightboardRunning) {
      return form.lightColor
    }
    if (isLightboardWinnerStage) {
      return isWinner ? '#ff5f6d' : '#ffe066'
    }
    return form.lightColor
  }, [form.lightColor, isLightboardRunning, isLightboardWinnerStage, isWinner])

  const rootStyles = useMemo(
    () =>
      ({
        '--tone': toneColor,
        '--stage-glow': stageGlow
      }) as CSSProperties,
    [stageGlow, toneColor]
  )

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(interval)
  }, [])

  // 处理微信 OAuth 回调
  useEffect(() => {
    if (wechatProcessedRef.current) return

    const code = getWeChatCode()
    if (code) {
      wechatProcessedRef.current = true
      console.log('[WeChat] Processing OAuth code:', code)

      getWeChatUserInfo(code)
        .then((userInfo) => {
          console.log('[WeChat] User info received:', userInfo)
          setForm((prev) => ({
            ...prev,
            displayName: userInfo.nickname,
            avatarUrl: userInfo.avatarUrl
          }))
          // 清除 URL 参数
          cleanWeChatParams()
          // 标记需要自动加入
          autoJoinRef.current = false // 允许自动加入
        })
        .catch((error) => {
          console.error('[WeChat] Failed to get user info:', error)
          // 清除 URL 参数，避免无限重试
          cleanWeChatParams()
        })
    }
  }, [])

  const handleWeChatAuth = useCallback(() => {
    const appId = 'wxe0f2ae5cd8fe858f'
    const currentUrl = window.location.href.split('?')[0]
    const proxyUrl = 'http://wx-world.z33.fun/wx_oauth_gateway.php'

    // state 需要是 base64 编码的回调 URL
    const state = btoa(currentUrl)
    const encodedProxyUrl = encodeURIComponent(proxyUrl)

    const authUrl = `https://open.weixin.qq.com/connect/oauth2/authorize?appid=${appId}&redirect_uri=${encodedProxyUrl}&response_type=code&scope=snsapi_userinfo&state=${state}#wechat_redirect`

    console.log('[WeChat] Redirecting to OAuth via proxy')
    console.log('[WeChat] Target URL:', currentUrl)
    window.location.href = authUrl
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

    // 必须有微信头像才能加入
    if (!connected || joinStatus === 'submitting' || !displayNameValue || !form.avatarUrl) {
      console.warn('[Join] Cannot join: missing required data', {
        connected,
        joinStatus,
        displayNameValue,
        hasAvatar: !!form.avatarUrl
      })
      return
    }

    setJoinStatus('submitting')
    emit(
      'participant:join',
      {
        displayName: displayNameValue,
        blessing: blessingValue,
        lightColor: form.lightColor,
        avatarUri: form.avatarUrl,
        metadata: { lastSeen: Date.now() }
      },
      (response: { participant?: ParticipantState; error?: string }) => {
        const participant = response?.participant
        if (participant) {
          setSelfParticipant(participant)
          setJoinStatus('joined')
          setForm((prev) => ({
            ...prev,
            displayName: participant.displayName || displayNameValue,
            blessing: participant.blessing ?? prev.blessing ?? '',
            lightColor: participant.lightColor || prev.lightColor
          }))
        } else {
          setJoinStatus('idle')
          autoJoinRef.current = false
          console.error(response?.error)
        }
      }
    )
  }, [connected, defaultName, emit, form.blessing, form.displayName, form.lightColor, form.avatarUrl, joinStatus])

  const handleStartEditName = useCallback(() => {
    setEditedName(selfParticipant?.displayName || '')
    setIsEditingName(true)
  }, [selfParticipant?.displayName])

  const handleSaveEditName = useCallback(() => {
    if (!connected || !selfParticipant || !editedName.trim()) {
      return
    }

    emit(
      'participant:update',
      {
        displayName: editedName.trim(),
        blessing: selfParticipant.blessing,
        lightColor: selfParticipant.lightColor,
        avatarUri: selfParticipant.avatarUri,
        metadata: { lastSeen: Date.now() }
      },
      (response: { participant?: ParticipantState; error?: string }) => {
        if (response?.participant) {
          setSelfParticipant(response.participant)
          setIsEditingName(false)
        } else if (response?.error) {
          console.error('[Update Name] Error:', response.error)
          alert('更新失败，请重试')
        }
      }
    )
  }, [connected, selfParticipant, editedName, emit])

  const handleCancelEditName = useCallback(() => {
    setIsEditingName(false)
    setEditedName('')
  }, [])

  useEffect(() => {
    if (!connected) {
      autoJoinRef.current = false
    }
  }, [connected])

  // 自动加入逻辑：获取到微信信息后自动加入
  useEffect(() => {
    if (
      connected &&
      socket &&
      joinStatus === 'idle' &&
      !autoJoinRef.current &&
      form.avatarUrl // 必须有微信授权信息
    ) {
      autoJoinRef.current = true
      console.log('[Auto Join] Attempting to join with WeChat info')
      handleJoin()
    }
  }, [connected, handleJoin, joinStatus, socket, form.avatarUrl])

  // 首次打开页面自动跳转微信授权
  useEffect(() => {
    if (wechatProcessedRef.current) return
    if (getWeChatCode()) return // 如果有 code 参数，说明是授权回调，不再跳转

    // 没有微信信息且没有处理过授权，自动跳转
    if (!form.avatarUrl) {
      const timer = setTimeout(() => {
        console.log('[Auto Auth] Redirecting to WeChat OAuth')
        handleWeChatAuth()
      }, 800) // 延迟 800ms，让页面先显示一下

      return () => clearTimeout(timer)
    }
  }, [form.avatarUrl, handleWeChatAuth])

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
    if (
      stage !== 'prize-selection' ||
      !isJoinedWinner ||
      selectedSlotId ||
      !selectableSlotSet.has(slotId)
    ) {
      return
    }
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
    <div className={`mobile-root ${stageClass}`} style={rootStyles}>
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

        {!isJoined ? (
          <div className="join-card">
            {form.avatarUrl ? (
              // 已获取微信信息，显示预览卡片（自动加入中）
              <>
                <div className="wechat-preview-card">
                  <div className="participant-avatar-wrapper">
                    <img
                      src={form.avatarUrl}
                      alt={form.displayName}
                      className="participant-avatar"
                    />
                  </div>
                  <strong>{form.displayName}</strong>
                  <p className="wechat-tip">
                    {joinStatus === 'submitting' ? '正在加入互动...' : '正在连接...'}
                  </p>
                </div>
              </>
            ) : (
              // 未获取微信信息，显示提示（会自动跳转授权）
              <div className="wechat-auth-prompt">
                <p>🎉 正在跳转微信授权...</p>
                <p className="tip">首次访问需要授权获取您的微信头像和昵称</p>
              </div>
            )}
            <p className="connection-info">
              {connected ? '正在连接大屏...' : '正在连接活动...'}
            </p>
          </div>
        ) : null}

        {joinStatus === 'joined' ? (
          <div className="joined-card">
            <motion.div className="light-card" layout>
              <span className="light-glow" />
              {selfParticipant?.avatarUri ? (
                <div className="participant-avatar-wrapper">
                  <img
                    src={selfParticipant.avatarUri}
                    alt={selfParticipant.displayName}
                    className="participant-avatar"
                  />
                </div>
              ) : null}
              {isEditingName ? (
                <div className="name-edit-container">
                  <input
                    type="text"
                    className="name-edit-input"
                    value={editedName}
                    onChange={(e) => setEditedName(e.target.value)}
                    placeholder="输入备注名"
                    maxLength={20}
                  />
                  <div className="name-edit-buttons">
                    <button
                      type="button"
                      className="name-edit-save"
                      onClick={handleSaveEditName}
                    >
                      保存
                    </button>
                    <button
                      type="button"
                      className="name-edit-cancel"
                      onClick={handleCancelEditName}
                    >
                      取消
                    </button>
                  </div>
                </div>
              ) : (
                <div className="name-display-container">
                  <strong>{selfParticipant?.displayName}</strong>
                  <button
                    type="button"
                    className="name-edit-icon"
                    onClick={handleStartEditName}
                    aria-label="编辑昵称"
                  >
                    ✏️
                  </button>
                </div>
              )}
              <p>{selfParticipant?.blessing}</p>
            </motion.div>
            {stage === 'race-running' ? (
              <button className="shake-button" onClick={handleShake}>
                疯狂点击加速
              </button>
            ) : null}
            {(stage === 'prize-selection' || stage === 'prize-reveal') && orderedSlots.length ? (
              <div className="mobile-grid">
                {orderedSlots.map((slot, index) => {
                  const slotNumber = slot.position ?? index + 1
                  const isSelectable =
                    stage === 'prize-selection' &&
                    isJoinedWinner &&
                    !selectedSlotId &&
                    selectableSlotSet.has(slot.id)
                  const isOpening = stage === 'prize-reveal' && selectedSlotId === slot.id
                  const isRevealed = slot.revealed || isOpening
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      className="mobile-grid-cell"
                      data-revealed={isRevealed ? 'true' : undefined}
                      data-opening={isOpening ? 'true' : undefined}
                      data-selectable={isSelectable ? 'true' : undefined}
                      disabled={!isSelectable}
                      onClick={() => handlePrizePick(slot.id)}
                      aria-label={
                        isRevealed ? `礼物 ${slot.title}` : `选择编号 ${slotNumber}`
                      }
                    >
                      <div className="cell-inner">
                        <div className="cell-face cell-cover">
                          <span className="cell-number">{slotNumber}</span>
                        </div>
                        <div className="cell-face cell-prize">
                          <span className="cell-prize-title">{slot.title}</span>
                          {slot.subtitle ? (
                            <p className="cell-prize-subtitle">{slot.subtitle}</p>
                          ) : null}
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            ) : null}
            {stage === 'prize-reveal' && prize ? (
              <div className="mobile-prize-reveal">
                <span className="reveal-number">幸运编号 {prize.position}</span>
                <h3>{prize.title}</h3>
                {prize.subtitle ? <p>{prize.subtitle}</p> : null}
              </div>
            ) : null}
            <p className="tip">
              {stage === 'race-running'
                ? '极速点击屏幕，带动你的灯牌冲线！'
                : stage === 'prize-selection'
                ? isJoinedWinner
                  ? '点击编号开箱，揭晓属于你的礼物！'
                  : '请等待主持人公布幸运编号，准备迎接惊喜。'
                : stage === 'prize-reveal'
                ? '礼盒已打开，跟随主持人一起庆祝赢家吧！'
                : '保持屏幕常亮，等待主持人指令，精彩马上开始！'}
            </p>
          </div>
        ) : null}
      </main>
    </div>
  )
}

export default MobileView
