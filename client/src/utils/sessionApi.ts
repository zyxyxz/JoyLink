import type { GameSession, ModuleConfig } from '../types'

const API_BASE = import.meta.env.VITE_API_BASE || ''

export const sessionApi = {
  async createSession(eventId: string, name: string): Promise<GameSession> {
    const response = await fetch(`${API_BASE}/api/events/${eventId}/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    })
    if (!response.ok) {
      throw new Error('创建环节失败')
    }
    const data = await response.json()
    return data.session
  },

  async updateSession(eventId: string, sessionId: string, name: string): Promise<GameSession> {
    const response = await fetch(`${API_BASE}/api/events/${eventId}/sessions/${sessionId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    })
    if (!response.ok) {
      throw new Error('更新环节失败')
    }
    const data = await response.json()
    return data.session
  },

  async deleteSession(eventId: string, sessionId: string): Promise<void> {
    const response = await fetch(`${API_BASE}/api/events/${eventId}/sessions/${sessionId}`, {
      method: 'DELETE'
    })
    if (!response.ok) {
      throw new Error('删除环节失败')
    }
  },

  async addModule(
    eventId: string,
    sessionId: string,
    module: Omit<ModuleConfig, 'id'>
  ): Promise<ModuleConfig> {
    const response = await fetch(`${API_BASE}/api/events/${eventId}/sessions/${sessionId}/modules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(module)
    })
    if (!response.ok) {
      throw new Error('添加模块失败')
    }
    const data = await response.json()
    return data.module
  },

  async updateModule(
    eventId: string,
    sessionId: string,
    moduleId: string,
    updates: Partial<Omit<ModuleConfig, 'id' | 'type'>>
  ): Promise<ModuleConfig> {
    const response = await fetch(
      `${API_BASE}/api/events/${eventId}/sessions/${sessionId}/modules/${moduleId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates)
      }
    )
    if (!response.ok) {
      throw new Error('更新模块失败')
    }
    const data = await response.json()
    return data.module
  },

  async deleteModule(eventId: string, sessionId: string, moduleId: string): Promise<void> {
    const response = await fetch(
      `${API_BASE}/api/events/${eventId}/sessions/${sessionId}/modules/${moduleId}`,
      {
        method: 'DELETE'
      }
    )
    if (!response.ok) {
      throw new Error('删除模块失败')
    }
  }
}