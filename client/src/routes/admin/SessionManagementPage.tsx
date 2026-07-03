import { useCallback } from 'react'
import { Link, useParams } from 'react-router-dom'
import { SessionManager } from '../../components/SessionManager'
import { useEventSocket } from '../../hooks/useEventSocket'
import './SessionManagementPage.css'

export function SessionManagementPage() {
  const { eventId } = useParams<{ eventId: string }>()
  const { connected, state, emit } = useEventSocket({
    eventId,
    role: 'admin'
  })

  const handleRefresh = useCallback(async () => {
    if (!eventId) return
    try {
      // 触发重新连接以刷新状态
      window.location.reload()
    } catch (error) {
      console.error('Failed to refresh:', error)
    }
  }, [eventId])

  const handleStartSession = useCallback(
    (sessionId: string) => {
      emit('session:start', { sessionId }, (response: any) => {
        if (response.error) {
          alert(`启动环节失败: ${response.error}`)
        }
      })
    },
    [emit]
  )

  const handleStopSession = useCallback(() => {
    emit('session:stop', {}, (response: any) => {
      if (response.error) {
        alert(`停止环节失败: ${response.error}`)
      }
    })
  }, [emit])

  const handleStartModule = useCallback(
    (moduleId: string) => {
      emit('module:start', { moduleId }, (response: any) => {
        if (response.error) {
          alert(`启动模块失败: ${response.error}`)
        }
      })
    },
    [emit]
  )

  const handleStopModule = useCallback(() => {
    emit('module:stop', {}, (response: any) => {
      if (response.error) {
        alert(`停止模块失败: ${response.error}`)
      }
    })
  }, [emit])

  if (!eventId) {
    return <div className="error-page">缺少活动 ID</div>
  }

  return (
    <div className="session-management-page">
      <header className="page-header">
        <div className="header-left">
          <Link to={`/admin/event/${eventId}`} className="back-link">
            ← 返回管理后台
          </Link>
          <h1>环节管理 (Session)</h1>
        </div>
        <div className="header-right">
          <div className={`connection-status ${connected ? 'connected' : 'disconnected'}`}>
            <span className="status-dot"></span>
            {connected ? '已连接' : '未连接'}
          </div>
        </div>
      </header>

      <main className="page-content">
        <div className="info-card">
          <h3>📚 新的 Session 系统</h3>
          <p>
            Session 系统支持更灵活的环节管理。每个环节可以包含多个独立的模块（灯牌抽奖、摇一摇、九宫格等），
            模块之间可以独立启动和停止。
          </p>
          <ul>
            <li><strong>创建环节</strong>：点击"创建新环节"按钮</li>
            <li><strong>添加模块</strong>：展开环节后，点击"添加模块"</li>
            <li><strong>运行</strong>：先"开始环节"，然后启动环节中的模块</li>
            <li><strong>配置</strong>：模块创建后使用默认配置，之后可通过 API 或界面修改</li>
          </ul>
        </div>

        <SessionManager
          eventId={eventId}
          state={state || null}
          connected={connected}
          onRefresh={handleRefresh}
          onStartSession={handleStartSession}
          onStopSession={handleStopSession}
          onStartModule={handleStartModule}
          onStopModule={handleStopModule}
        />
      </main>
    </div>
  )
}