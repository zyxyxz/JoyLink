import { useState, type FormEvent } from 'react'
import type { GameSession, ModuleConfig, ModuleType } from '../types'
import './SessionForm.css'

interface SessionFormProps {
  eventId?: string
  session?: GameSession // undefined = create new, otherwise edit
  onSave: (session: GameSession) => Promise<void>
  onCancel: () => void
}

interface ModuleFormState {
  type: ModuleType
  name: string
  enabled: boolean
  config: any
}

const MODULE_TYPE_LABELS: Record<ModuleType, string> = {
  lightboard: '灯牌抽奖',
  race: '摇一摇赛跑',
  'prize-grid': '九宫格选礼',
  music: '音乐播放',
  media: '媒体展示'
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}-${crypto.randomUUID()}`
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 11)}`
}

function createDefaultModuleConfig(type: ModuleType): any {
  switch (type) {
    case 'lightboard':
      return {
        shimmerDurationMs: 3200,
        shimmerPalette: ['#FDE68A', '#FEE2E2', '#FBCFE8'],
        blessingTemplate: '恭喜恭喜',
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
        gridSlots: Array.from({ length: 9 }).map((_, i) => ({
          id: generateId(`slot${i + 1}`),
          title: `礼物 ${i + 1}`,
          subtitle: '',
          weight: 1
        }))
      }
    case 'music':
      return {
        audioUrl: '',
        loop: false,
        durationSeconds: undefined
      }
    case 'media':
      return {
        mode: 'image',
        imageUrl: '',
        videoUrl: '',
        audioUrl: '',
        backgroundColor: '#000000',
        description: '',
        fullScreen: false
      }
    default:
      return {}
  }
}

export function SessionForm({ session, onSave, onCancel }: SessionFormProps) {
  const [name, setName] = useState(session?.name || '')
  const [modules, setModules] = useState<ModuleFormState[]>(
    session?.modules.map((m: any) => ({
      type: m.type,
      name: m.name,
      enabled: m.enabled ?? true,
      config: m.config
    })) || []
  )
  const [editingModuleIndex, setEditingModuleIndex] = useState<number | null>(null)
  const [moduleForm, setModuleForm] = useState<ModuleFormState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const handleAddModule = () => {
    const defaultType: ModuleType = 'lightboard'
    setModuleForm({
      type: defaultType,
      name: MODULE_TYPE_LABELS[defaultType],
      enabled: true,
      config: createDefaultModuleConfig(defaultType)
    })
    setEditingModuleIndex(null)
  }

  const handleEditModule = (index: number) => {
    setModuleForm(modules[index])
    setEditingModuleIndex(index)
  }

  const handleDeleteModule = (index: number) => {
    if (window.confirm('确定删除此模块？')) {
      setModules(modules.filter((_, i) => i !== index))
    }
  }

  const handleModuleTypeChange = (type: ModuleType) => {
    if (!moduleForm) return
    setModuleForm({
      type,
      name: MODULE_TYPE_LABELS[type],
      enabled: moduleForm.enabled,
      config: createDefaultModuleConfig(type)
    })
  }

  const handleSaveModule = () => {
    if (!moduleForm) return
    if (!moduleForm.name.trim()) {
      setError('模块名称不能为空')
      return
    }

    if (editingModuleIndex !== null) {
      setModules(modules.map((m, i) => (i === editingModuleIndex ? moduleForm : m)))
    } else {
      setModules([...modules, moduleForm])
    }
    setModuleForm(null)
    setEditingModuleIndex(null)
    setError(null)
  }

  const handleCancelModule = () => {
    setModuleForm(null)
    setEditingModuleIndex(null)
    setError(null)
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      setError('环节名称不能为空')
      return
    }
    if (modules.length === 0) {
      setError('至少添加一个模块')
      return
    }

    setSaving(true)
    setError(null)

    try {
      const sessionData: GameSession = {
        id: session?.id || generateId('session'),
        name: name.trim(),
        modules: modules.map((m) => ({
          id: generateId('module'),
          type: m.type,
          name: m.name,
          enabled: m.enabled,
          config: m.config
        })) as ModuleConfig[],
        data: session?.data || {}
      }
      await onSave(sessionData)
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="session-form-modal">
      <div className="session-form-content">
        <header className="session-form-header">
          <h2>{session ? '编辑环节' : '创建新环节'}</h2>
          <button type="button" onClick={onCancel} className="close-btn">
            ×
          </button>
        </header>

        <form onSubmit={handleSubmit} className="session-form">
          <label>
            环节名称
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：第一轮抽奖"
              required
            />
          </label>

          <div className="modules-section">
            <div className="modules-header">
              <h3>模块配置</h3>
              <button type="button" onClick={handleAddModule} className="add-module-btn">
                + 添加模块
              </button>
            </div>

            {modules.length === 0 ? (
              <p className="empty-hint">尚未添加模块，点击"添加模块"开始配置</p>
            ) : (
              <div className="modules-list">
                {modules.map((module, index) => (
                  <div key={index} className="module-item">
                    <div className="module-info">
                      <strong>{module.name}</strong>
                      <span className="module-type">{MODULE_TYPE_LABELS[module.type]}</span>
                      {!module.enabled && <span className="module-disabled">已禁用</span>}
                    </div>
                    <div className="module-actions">
                      <button type="button" onClick={() => handleEditModule(index)}>
                        编辑
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteModule(index)}
                        className="delete-btn"
                      >
                        删除
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && <p className="form-error">{error}</p>}

          <div className="form-actions">
            <button type="button" onClick={onCancel}>
              取消
            </button>
            <button type="submit" disabled={saving}>
              {saving ? '保存中...' : session ? '保存修改' : '创建环节'}
            </button>
          </div>
        </form>
      </div>

      {moduleForm && (
        <ModuleFormModal
          module={moduleForm}
          onUpdate={setModuleForm}
          onSave={handleSaveModule}
          onCancel={handleCancelModule}
          onTypeChange={handleModuleTypeChange}
        />
      )}
    </div>
  )
}

interface ModuleFormModalProps {
  module: ModuleFormState
  onUpdate: (module: ModuleFormState) => void
  onSave: () => void
  onCancel: () => void
  onTypeChange: (type: ModuleType) => void
}

function ModuleFormModal({
  module,
  onUpdate,
  onSave,
  onCancel,
  onTypeChange
}: ModuleFormModalProps) {
  const updateConfig = (key: string, value: any) => {
    onUpdate({
      ...module,
      config: { ...module.config, [key]: value }
    })
  }

  return (
    <div className="module-form-overlay">
      <div className="module-form-modal">
        <header>
          <h3>配置模块</h3>
          <button type="button" onClick={onCancel}>
            ×
          </button>
        </header>

        <div className="module-form-body">
          <label>
            模块类型
            <select value={module.type} onChange={(e) => onTypeChange(e.target.value as ModuleType)}>
              {(Object.keys(MODULE_TYPE_LABELS) as ModuleType[]).map((type) => (
                <option key={type} value={type}>
                  {MODULE_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </label>

          <label>
            模块名称
            <input
              type="text"
              value={module.name}
              onChange={(e) => onUpdate({ ...module, name: e.target.value })}
              placeholder="模块显示名称"
            />
          </label>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={module.enabled}
              onChange={(e) => onUpdate({ ...module, enabled: e.target.checked })}
            />
            启用此模块
          </label>

          {module.type === 'lightboard' && (
            <LightboardConfig config={module.config} onChange={updateConfig} />
          )}

          {module.type === 'race' && <RaceConfig config={module.config} onChange={updateConfig} />}

          {module.type === 'prize-grid' && (
            <PrizeGridConfig config={module.config} onChange={updateConfig} />
          )}

          {module.type === 'music' && <MusicConfig config={module.config} onChange={updateConfig} />}

          {module.type === 'media' && <MediaConfig config={module.config} onChange={updateConfig} />}
        </div>

        <div className="module-form-actions">
          <button type="button" onClick={onCancel}>
            取消
          </button>
          <button type="button" onClick={onSave} className="primary">
            确定
          </button>
        </div>
      </div>
    </div>
  )
}

function LightboardConfig({ config, onChange }: { config: any; onChange: (key: string, value: any) => void }) {
  return (
    <>
      <label>
        灯牌颜色（逗号分隔）
        <input
          type="text"
          value={config.shimmerPalette?.join(',') || ''}
          onChange={(e) =>
            onChange(
              'shimmerPalette',
              e.target.value.split(',').map((c) => c.trim()).filter(Boolean)
            )
          }
          placeholder="#FDE68A,#FEE2E2,#FBCFE8"
        />
      </label>
      <label>
        祝福语模板
        <input
          type="text"
          value={config.blessingTemplate || ''}
          onChange={(e) => onChange('blessingTemplate', e.target.value)}
          placeholder="甜甜蜜蜜，永结同心"
        />
      </label>
      <label>
        倒计时（秒）
        <input
          type="number"
          min={1}
          max={30}
          value={config.countdownSeconds || 5}
          onChange={(e) => onChange('countdownSeconds', parseInt(e.target.value) || 5)}
        />
      </label>
      <label>
        闪烁时长（毫秒）
        <input
          type="number"
          min={1000}
          max={10000}
          step={100}
          value={config.shimmerDurationMs || 3200}
          onChange={(e) => onChange('shimmerDurationMs', parseInt(e.target.value) || 3200)}
        />
      </label>
    </>
  )
}

function RaceConfig({ config, onChange }: { config: any; onChange: (key: string, value: any) => void }) {
  return (
    <>
      <label>
        目标摇动次数
        <input
          type="number"
          min={10}
          max={500}
          value={config.targetShakes || 80}
          onChange={(e) => onChange('targetShakes', parseInt(e.target.value) || 80)}
        />
      </label>
      <label>
        起跑倒计时（秒）
        <input
          type="number"
          min={1}
          max={10}
          value={config.countdownSeconds || 3}
          onChange={(e) => onChange('countdownSeconds', parseInt(e.target.value) || 3)}
        />
      </label>
      <label>
        最长比赛时长（秒）
        <input
          type="number"
          min={5}
          max={180}
          value={config.maxDurationSeconds || 20}
          onChange={(e) => onChange('maxDurationSeconds', parseInt(e.target.value) || 20)}
        />
      </label>
    </>
  )
}

function PrizeGridConfig({ config, onChange }: { config: any; onChange: (key: string, value: any) => void }) {
  const slots = config.gridSlots || []

  const updateSlot = (index: number, key: string, value: any) => {
    const updated = [...slots]
    updated[index] = { ...updated[index], [key]: value }
    onChange('gridSlots', updated)
  }

  return (
    <div className="prize-grid-config">
      <h4>九宫格配置（{slots.length} 个）</h4>
      {slots.map((slot: any, index: number) => (
        <div key={slot.id || index} className="prize-slot-config">
          <span className="slot-number">{index + 1}</span>
          <input
            type="text"
            value={slot.title || ''}
            onChange={(e) => updateSlot(index, 'title', e.target.value)}
            placeholder={`礼物 ${index + 1}`}
          />
          <input
            type="text"
            value={slot.subtitle || ''}
            onChange={(e) => updateSlot(index, 'subtitle', e.target.value)}
            placeholder="描述（可选）"
          />
        </div>
      ))}
    </div>
  )
}

function MusicConfig({ config, onChange }: { config: any; onChange: (key: string, value: any) => void }) {
  return (
    <>
      <label>
        音频链接
        <input
          type="url"
          value={config.audioUrl || ''}
          onChange={(e) => onChange('audioUrl', e.target.value)}
          placeholder="https://example.com/music.mp3"
        />
      </label>
      <label className="checkbox-label">
        <input
          type="checkbox"
          checked={config.loop || false}
          onChange={(e) => onChange('loop', e.target.checked)}
        />
        循环播放
      </label>
      <label>
        预计时长（秒，可选）
        <input
          type="number"
          min={0}
          value={config.durationSeconds || ''}
          onChange={(e) => onChange('durationSeconds', e.target.value ? parseInt(e.target.value) : undefined)}
          placeholder="留空则自动检测"
        />
      </label>
    </>
  )
}

function MediaConfig({ config, onChange }: { config: any; onChange: (key: string, value: any) => void }) {
  return (
    <>
      <label>
        展示方式
        <select value={config.mode || 'image'} onChange={(e) => onChange('mode', e.target.value)}>
          <option value="image">图片</option>
          <option value="video">视频</option>
        </select>
      </label>

      {config.mode === 'image' ? (
        <label>
          图片链接
          <input
            type="url"
            value={config.imageUrl || ''}
            onChange={(e) => onChange('imageUrl', e.target.value)}
            placeholder="https://example.com/image.jpg"
          />
        </label>
      ) : (
        <label>
          视频链接
          <input
            type="url"
            value={config.videoUrl || ''}
            onChange={(e) => onChange('videoUrl', e.target.value)}
            placeholder="https://example.com/video.mp4"
          />
        </label>
      )}

      <label>
        背景音乐（可选）
        <input
          type="url"
          value={config.audioUrl || ''}
          onChange={(e) => onChange('audioUrl', e.target.value)}
          placeholder="https://example.com/bg-music.mp3"
        />
      </label>

      <label className="checkbox-label">
        <input
          type="checkbox"
          checked={config.fullScreen || false}
          onChange={(e) => onChange('fullScreen', e.target.checked)}
        />
        全屏展示模式
      </label>

      <label>
        背景颜色
        <input
          type="color"
          value={config.backgroundColor || '#000000'}
          onChange={(e) => onChange('backgroundColor', e.target.value)}
        />
      </label>

      <label>
        展示说明
        <input
          type="text"
          value={config.description || ''}
          onChange={(e) => onChange('description', e.target.value)}
          placeholder="例如：新人照片回顾"
        />
      </label>
    </>
  )
}