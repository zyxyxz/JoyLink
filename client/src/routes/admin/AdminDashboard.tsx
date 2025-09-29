import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { format } from 'date-fns'
import { useAdminEvents } from '../../state/useAdminEvents.ts'
import '../../styles/theme.css'
import './admin.css'

const THEMES = [
  { value: 'romance', label: '浪漫玫瑰' },
  { value: 'golden', label: '金色典雅' },
  { value: 'classic', label: '经典红绸' }
]

export function AdminDashboard() {
  const navigate = useNavigate()
  const events = useAdminEvents((state) => state.events)
  const isLoading = useAdminEvents((state) => state.isLoading)
  const error = useAdminEvents((state) => state.error)
  const loadEvents = useAdminEvents((state) => state.loadEvents)
  const createEvent = useAdminEvents((state) => state.createEvent)
  const [form, setForm] = useState({ name: '', theme: THEMES[0].value })

  useEffect(() => {
    loadEvents().catch(console.error)
  }, [loadEvents])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim()) return
    await createEvent(form)
    setForm({ name: '', theme: form.theme })
  }

  return (
    <div className="admin-dashboard">
      <section className="admin-panel">
        <header>
          <h1>活动管理</h1>
          <p>创建婚礼互动活动，生成大屏与 H5 参会链接。</p>
        </header>
        <form className="admin-form" onSubmit={handleSubmit}>
          <label>
            活动名称
            <input
              value={form.name}
              placeholder="例如：浩然 & 怡宁 婚礼"
              onChange={(event) =>
                setForm((prev) => ({ ...prev, name: event.target.value }))
              }
            />
          </label>
          <label>
            主题风格
            <select
              value={form.theme}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, theme: event.target.value }))
              }
            >
              {THEMES.map((theme) => (
                <option key={theme.value} value={theme.value}>
                  {theme.label}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={isLoading}>
            {isLoading ? '创建中…' : '创建新活动'}
          </button>
          {error ? <p className="admin-error">{error}</p> : null}
        </form>
      </section>

      <section className="admin-list">
        <h2>已创建活动</h2>
        <div className="cards">
          {events.length === 0 && !isLoading ? (
            <p className="placeholder">暂无活动，快来创建一场浪漫互动吧。</p>
          ) : null}
          {events.map((event) => (
            <article
              key={event.id}
              className="event-card"
              onClick={() => navigate(`/admin/event/${event.id}`)}
            >
              <div className="event-label">{event.theme}</div>
              <h3>{event.name}</h3>
              <p>{format(event.createdAt ? new Date(event.createdAt) : new Date(), 'yyyy-MM-dd HH:mm')}</p>
              <button type="button">进入控制台</button>
            </article>
          ))}
        </div>
      </section>
    </div>
  )
}

export default AdminDashboard
