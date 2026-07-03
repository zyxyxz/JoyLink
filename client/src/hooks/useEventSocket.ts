import { useEffect, useMemo, useRef, useState } from 'react'
import { io, type Socket } from 'socket.io-client'
import type { EventState } from '../types.ts'

export type ClientRole = 'admin' | 'screen' | 'mobile'

interface UseEventSocketOptions {
  eventId?: string
  role: ClientRole
  autoConnect?: boolean
}

type EmitArgs = Parameters<Socket['emit']>

interface SocketStatus {
  connected: boolean
  connecting: boolean
  error?: string
  state?: EventState
  socket: Socket | null
  emit: (...args: EmitArgs) => void
}

const SOCKET_ENDPOINT = (() => {
  const explicit = import.meta.env.VITE_SOCKET_URL
  if (explicit) {
    return explicit
  }
  if (typeof window === 'undefined') {
    return undefined
  }
  if (import.meta.env.DEV) {
    const { protocol, hostname } = window.location
    const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1'
    const targetHost = isLocalhost ? 'localhost' : hostname
    return `${protocol}//${targetHost}:4000`
  }
  return undefined
})()

export function useEventSocket({
  eventId,
  role,
  autoConnect = true
}: UseEventSocketOptions): SocketStatus {
  const [connected, setConnected] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState<string>()
  const [state, setState] = useState<EventState>()
  const [socketInstance, setSocketInstance] = useState<Socket | null>(null)
  const socketRef = useRef<Socket | null>(null)

  const socket = useMemo(() => {
    if (!eventId) {
      return null
    }
    const instance = io(SOCKET_ENDPOINT ?? '', {
      autoConnect: false,
      // 由于 CDN 暂不支持 WebSocket，仅使用长轮询
      transports: ['polling'],
      // 增加超时和重试配置
      timeout: 30000,
      // 自动重连配置（应对CDN 900秒超时）
      reconnection: true, // 启用自动重连
      reconnectionAttempts: Infinity, // 无限次重试
      reconnectionDelay: 1000, // 首次重连延迟1秒
      reconnectionDelayMax: 5000, // 最大延迟5秒
      randomizationFactor: 0.5, // 随机化因子，避免同时重连
      query: {
        eventId,
        role
      }
    })
    return instance
  }, [eventId, role])

  useEffect(() => {
    if (!socket) {
      return
    }
    socketRef.current?.disconnect()
    socketRef.current = socket
    setSocketInstance(socket)

    function handleConnect() {
      setConnected(true)
      setConnecting(false)
      setError(undefined)
    }

    function handleDisconnect() {
      setConnected(false)
    }

    function handleError(err: unknown) {
      setError(err instanceof Error ? err.message : '连接失败')
      setConnecting(false)
    }

    function handleState(nextState: EventState) {
      setState(nextState)
    }

    function handleReconnecting(attemptNumber: number) {
      console.log('[Socket.IO] Reconnecting...', attemptNumber)
      setConnecting(true)
      setError(undefined)
    }

    function handleReconnectFailed() {
      console.error('[Socket.IO] Reconnection failed')
      setError('重连失败，请刷新页面')
      setConnecting(false)
    }

    socket.on('connect', handleConnect)
    socket.on('disconnect', handleDisconnect)
    socket.on('connect_error', handleError)
    socket.on('reconnect_attempt', handleReconnecting)
    socket.on('reconnect_failed', handleReconnectFailed)
    socket.on('event:state', handleState)

    if (autoConnect) {
      setConnecting(true)
      socket.connect()
    }

    return () => {
      socket.off('connect', handleConnect)
      socket.off('disconnect', handleDisconnect)
      socket.off('connect_error', handleError)
      socket.off('reconnect_attempt', handleReconnecting)
      socket.off('reconnect_failed', handleReconnectFailed)
      socket.off('event:state', handleState)
      socket.disconnect()
      setSocketInstance(null)
    }
  }, [autoConnect, socket])

  return {
    connected,
    connecting,
    error,
    state,
    socket: socketInstance,
    emit: (...args: EmitArgs) => {
      if (!socketRef.current) {
        throw new Error('Socket not ready')
      }
      socketRef.current.emit(...args)
    }
  }
}
