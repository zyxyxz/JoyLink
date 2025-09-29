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
      transports: ['polling', 'websocket'],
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

    socket.on('connect', handleConnect)
    socket.on('disconnect', handleDisconnect)
    socket.on('connect_error', handleError)
    socket.on('event:state', handleState)

    if (autoConnect) {
      setConnecting(true)
      socket.connect()
    }

    return () => {
      socket.off('connect', handleConnect)
      socket.off('disconnect', handleDisconnect)
      socket.off('connect_error', handleError)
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
