import type { EventConfig } from './types.js'

export const defaultEventConfig: EventConfig = {
  lightboard: {
    shimmerDurationMs: 3200,
    shimmerPalette: ['#FDE68A', '#FEE2E2', '#FBCFE8', '#FDF2F8'],
    blessingTemplate: '甜甜蜜蜜，永结同心',
    countdownSeconds: 5
  },
  race: {
    targetShakes: 80,
    countdownSeconds: 3,
    maxDurationSeconds: 20
  },
  prize: {
    mode: 'grid',
    gridSlots: Array.from({ length: 9 }).map((_, index) => ({
      id: `slot-${index + 1}`,
      title: '待配置',
      subtitle: '',
      weight: 1
    }))
  },
  flows: [],
  display: {
    aspectRatio: '16:9',
    contentScale: 'standard',
    hiddenSections: {
      header: false,
      participants: false,
      footer: false,
      qr: false
    }
  }
}
