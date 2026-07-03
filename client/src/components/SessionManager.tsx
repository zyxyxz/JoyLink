import { useState } from 'react'
import type { EventState, ModuleConfig, ModuleType } from '../types'
import { sessionApi } from '../utils/sessionApi'
import './SessionManager.css'

interface SessionManagerProps {
  eventId: string
  state: EventState | null
  connected: boolean
  onRefresh: () => void
  onStartSession: (sessionId: string) => void
  onStopSession: () => void
  onStartModule: (moduleId: string) => void
  onStopModule: () => void
}

export function SessionManager({
  eventId,
  state,
  connected,
  onRefresh,
  onStartSession,
  onStopSession,
  onStartModule,
  onStopModule
}: SessionManagerProps) {
  const [isCreating, setIsCreating] = useState(false)
  const [newSessionName, setNewSessionName] = useState('')
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null)
  const [isAddingModule, setIsAddingModule] = useState(false)
  const [newModuleType, setNewModuleType] = useState<ModuleType>('lightboard')
  const [newModuleName, setNewModuleName] = useState('')

  const sessions = state?.event.config.sessions || []
  const activeSession = state?.moduleData?.session

  const handleCreateSession = async () => {
    if (!newSessionName.trim()) return
    try {
      await sessionApi.createSession(eventId, newSessionName.trim())
      setNewSessionName('')
      setIsCreating(false)
      onRefresh()
    } catch (error) {
      console.error('Failed to create session:', error)
      alert('创建环节失败')
    }
  }

  const handleDeleteSession = async (sessionId: string) => {
    if (!confirm('确定要删除这个环节吗？')) return
    try {
      await sessionApi.deleteSession(eventId, sessionId)
      onRefresh()
    } catch (error) {
      console.error('Failed to delete session:', error)
      alert('删除环节失败')
    }
  }

  const handleAddModule = async (sessionId: string) => {
    if (!newModuleName.trim()) return
    try {
      const config = getDefaultModuleConfig(newModuleType)
      await sessionApi.addModule(eventId, sessionId, {
        type: newModuleType,
        name: newModuleName.trim(),
        enabled: true,
        config
      } as Omit<ModuleConfig, 'id'>)
      setNewModuleName('')
      setIsAddingModule(false)
      onRefresh()
    } catch (error) {
      console.error('Failed to add module:', error)
      alert('添加模块失败')
    }
  }

  const handleDeleteModule = async (sessionId: string, moduleId: string) => {
    if (!confirm('确定要删除这个模块吗？')) return
    try {
      await sessionApi.deleteModule(eventId, sessionId, moduleId)
      onRefresh()
    } catch (error) {
      console.error('Failed to delete module:', error)
      alert('删除模块失败')
    }
  }

  const handleToggleModule = async (
    sessionId: string,
    moduleId: string,
    currentEnabled: boolean
  ) => {
    try {
      await sessionApi.updateModule(eventId, sessionId, moduleId, {
        enabled: !currentEnabled
      })
      onRefresh()
    } catch (error) {
      console.error('Failed to toggle module:', error)
      alert('更新模块失败')
    }
  }

  const getDefaultModuleConfig = (type: ModuleType): any => {
    switch (type) {
      case 'lightboard':
        return {
          shimmerDurationMs: 3200,
          shimmerPalette: ['#FDE68A', '#FEE2E2', '#FBCFE8'],
          blessingTemplate: '甜甜蜜蜜，永结同心',
          countdownSeconds: 5
        }
      case 'race':
        return {
          targetShakes: 80,
          countdownSeconds: 3,
          maxDurationSeconds: 20
        }
      case 'prize-grid':
        return {
          gridSlots: [
            { id: '1', title: '礼物 1', subtitle: '', weight: 1 },
            { id: '2', title: '礼物 2', subtitle: '', weight: 1 },
            { id: '3', title: '礼物 3', subtitle: '', weight: 1 }
          ]
        }
      case 'music':
        return {
          audioUrl: '',
          loop: true
        }
      case 'media':
        return {
          mode: 'image',
          imageUrl: ''
        }
      default:
        return {}
    }
  }

  const getModuleTypeLabel = (type: ModuleType): string => {
    const labels: Record<ModuleType, string> = {
      lightboard: '灯牌抽奖',
      race: '摇一摇赛跑',
      'prize-grid': '九宫格选礼',
      music: '播放音乐',
      media: '展示媒体'
    }
    return labels[type] || type
  }

  return (
    <div className="session-manager">
      <div className="session-manager-header">
        <h2>环节管理</h2>
        {activeSession && (
          <div className="active-session-indicator">
            <span className="indicator-dot"></span>
            运行中: {activeSession.name}
          </div>
        )}
      </div>

      <div className="sessions-list">
        {sessions.map((session) => {
          const isActive = activeSession?.id === session.id
          const isExpanded = expandedSessionId === session.id

          return (
            <div
              key={session.id}
              className={`session-card ${isActive ? 'active' : ''} ${isExpanded ? 'expanded' : ''}`}
            >
              <div className="session-card-header">
                <h3>{session.name}</h3>
                <div className="session-card-actions">
                  {isActive ? (
                    <button
                      type="button"
                      className="btn-danger"
                      onClick={onStopSession}
                      disabled={!connected}
                    >
                      停止环节
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => onStartSession(session.id)}
                      disabled={!connected || !!activeSession}
                    >
                      开始环节
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() => setExpandedSessionId(isExpanded ? null : session.id)}
                  >
                    {isExpanded ? '▼' : '▶'}
                  </button>
                  <button
                    type="button"
                    className="btn-icon btn-delete"
                    onClick={() => handleDeleteSession(session.id)}
                    disabled={isActive}
                  >
                    ✕
                  </button>
                </div>
              </div>

              {isExpanded && (
                <div className="session-card-content">
                  <div className="modules-section">
                    <div className="modules-header">
                      <h4>模块列表</h4>
                      <button
                        type="button"
                        className="btn-small"
                        onClick={() => {
                          setIsAddingModule(true)
                          setNewModuleName('')
                        }}
                      >
                        + 添加模块
                      </button>
                    </div>

                    {isAddingModule && (
                      <div className="module-form">
                        <select
                          value={newModuleType}
                          onChange={(e) => setNewModuleType(e.target.value as ModuleType)}
                        >
                          <option value="lightboard">灯牌抽奖</option>
                          <option value="race">摇一摇赛跑</option>
                          <option value="prize-grid">九宫格选礼</option>
                          <option value="music">播放音乐</option>
                          <option value="media">展示媒体</option>
                        </select>
                        <input
                          type="text"
                          placeholder="模块名称"
                          value={newModuleName}
                          onChange={(e) => setNewModuleName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleAddModule(session.id)
                            if (e.key === 'Escape') setIsAddingModule(false)
                          }}
                        />
                        <button
                          type="button"
                          className="btn-primary"
                          onClick={() => handleAddModule(session.id)}
                        >
                          添加
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => setIsAddingModule(false)}
                        >
                          取消
                        </button>
                      </div>
                    )}

                    <div className="modules-list">
                      {session.modules.map((module) => {
                        const isActiveModule =
                          isActive && activeSession?.activeModuleId === module.id

                        return (
                          <div
                            key={module.id}
                            className={`module-item ${isActiveModule ? 'active' : ''} ${!module.enabled ? 'disabled' : ''}`}
                          >
                            <div className="module-info">
                              <span className="module-type">{getModuleTypeLabel(module.type)}</span>
                              <span className="module-name">{module.name}</span>
                            </div>
                            <div className="module-actions">
                              {isActive && (
                                <>
                                  {isActiveModule ? (
                                    <button
                                      type="button"
                                      className="btn-small btn-danger"
                                      onClick={onStopModule}
                                      disabled={!connected}
                                    >
                                      停止
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      className="btn-small btn-primary"
                                      onClick={() => onStartModule(module.id)}
                                      disabled={!connected || !module.enabled}
                                    >
                                      启动
                                    </button>
                                  )}
                                </>
                              )}
                              <label className="toggle-switch">
                                <input
                                  type="checkbox"
                                  checked={module.enabled}
                                  onChange={() =>
                                    handleToggleModule(session.id, module.id, module.enabled)
                                  }
                                  disabled={isActiveModule}
                                />
                                <span className="toggle-slider"></span>
                              </label>
                              <button
                                type="button"
                                className="btn-icon btn-delete"
                                onClick={() => handleDeleteModule(session.id, module.id)}
                                disabled={isActiveModule}
                              >
                                ✕
                              </button>
                            </div>
                          </div>
                        )
                      })}
                      {session.modules.length === 0 && !isAddingModule && (
                        <p className="empty-message">暂无模块，点击"添加模块"开始</p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className="session-create-section">
        {isCreating ? (
          <div className="session-create-form">
            <input
              type="text"
              placeholder="环节名称"
              value={newSessionName}
              onChange={(e) => setNewSessionName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreateSession()
                if (e.key === 'Escape') setIsCreating(false)
              }}
              autoFocus
            />
            <button type="button" className="btn-primary" onClick={handleCreateSession}>
              创建
            </button>
            <button type="button" className="btn-secondary" onClick={() => setIsCreating(false)}>
              取消
            </button>
          </div>
        ) : (
          <button type="button" className="btn-primary btn-large" onClick={() => setIsCreating(true)}>
            + 创建新环节
          </button>
        )}
      </div>
    </div>
  )
}