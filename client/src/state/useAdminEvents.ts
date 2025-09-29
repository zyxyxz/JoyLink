import { create } from 'zustand'
import { api, type EventSummary } from '../utils/api.ts'

interface AdminEventsState {
  events: EventSummary[]
  isLoading: boolean
  error?: string
  loadEvents: () => Promise<void>
  createEvent: (payload: { name: string; theme: string }) => Promise<void>
}

export const useAdminEvents = create<AdminEventsState>((set) => ({
  events: [],
  isLoading: false,
  async loadEvents() {
    try {
      set({ isLoading: true, error: undefined })
      const response = await api.listEvents()
      set({ events: response.events, isLoading: false })
    } catch (error) {
      set({
        isLoading: false,
        error: error instanceof Error ? error.message : '加载失败'
      })
    }
  },
  async createEvent(payload) {
    try {
      set({ isLoading: true, error: undefined })
      await api.createEvent(payload)
      const response = await api.listEvents()
      set({ events: response.events, isLoading: false })
    } catch (error) {
      set({
        isLoading: false,
        error: error instanceof Error ? error.message : '创建失败'
      })
    }
  }
}))
