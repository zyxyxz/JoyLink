const API_BASE = import.meta.env.VITE_API_BASE || ''

async function request<T>(input: RequestInfo, init?: RequestInit): Promise<T> {
  const response = await fetch(
    typeof input === 'string' ? `${API_BASE}${input}` : input,
    {
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {})
      },
      ...init
    }
  )
  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(errorText || '请求失败')
  }
  return (await response.json()) as T
}

export interface EventSummary {
  id: string
  name: string
  theme: string
  createdAt: string
}

export interface CreateEventPayload {
  name: string
  theme: string
}

export interface UpdateEventPayload {
  name?: string
  theme?: string
  config?: unknown
}

export const api = {
  listEvents: () => request<{ events: EventSummary[] }>('/api/events'),
  createEvent: (payload: CreateEventPayload) =>
    request<{ event: EventSummary }>('/api/events', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  fetchEvent: (eventId: string) => request<{ event: unknown }>(`/api/events/${eventId}`),
  fetchEventState: (eventId: string) =>
    request<{ state: unknown }>(`/api/events/${eventId}/state`),
  updateEvent: (eventId: string, payload: UpdateEventPayload) =>
    request<{ event: unknown }>(`/api/events/${eventId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    })
}
