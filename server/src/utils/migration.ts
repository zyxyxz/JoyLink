import { nanoid } from 'nanoid'
import type {
  FlowStep,
  GameSession,
  ModuleConfig,
  InteractionStepConfig,
  EventConfig
} from '../types.js'

/**
 * 将旧的 FlowStep 转换为新的 GameSession
 */
export function convertFlowToSession(flow: FlowStep): GameSession {
  const modules: ModuleConfig[] = []

  if (flow.type === 'interaction') {
    const interaction = flow.interaction

    // 转换观众选择模块
    if (interaction.audience.module === 'lightboard') {
      modules.push({
        id: nanoid(),
        type: 'lightboard',
        name: '灯牌抽奖',
        enabled: true,
        config: {
          shimmerDurationMs: interaction.audience.config?.shimmerDurationMs ?? 3200,
          shimmerPalette: interaction.audience.config?.shimmerPalette ?? ['#FDE68A', '#FEE2E2', '#FBCFE8'],
          blessingTemplate: interaction.audience.config?.blessingTemplate ?? '甜甜蜜蜜，永结同心',
          countdownSeconds: interaction.audience.config?.countdownSeconds ?? 5
        }
      })
    } else if (interaction.audience.module === 'race') {
      modules.push({
        id: nanoid(),
        type: 'race',
        name: '摇一摇赛跑',
        enabled: true,
        config: {
          targetShakes: interaction.audience.config?.targetShakes ?? 80,
          countdownSeconds: interaction.audience.config?.countdownSeconds ?? 3,
          maxDurationSeconds: interaction.audience.config?.maxDurationSeconds ?? 20
        }
      })
    }

    // 转换奖品模块
    if (interaction.prize.module === 'grid') {
      modules.push({
        id: nanoid(),
        type: 'prize-grid',
        name: '九宫格选礼',
        enabled: true,
        config: {
          gridSlots: interaction.prize.config.gridSlots ?? []
        }
      })
    } else if (interaction.prize.module === 'fixed' || interaction.prize.module === 'random') {
      // 固定奖品和随机池可以合并为九宫格形式
      const slots = interaction.prize.module === 'fixed'
        ? interaction.prize.config.sequence
        : interaction.prize.config.pool
      modules.push({
        id: nanoid(),
        type: 'prize-grid',
        name: interaction.prize.module === 'fixed' ? '固定奖品' : '随机奖品池',
        enabled: true,
        config: {
          gridSlots: slots ?? []
        }
      })
    }
  } else if (flow.type === 'music') {
    modules.push({
      id: nanoid(),
      type: 'music',
      name: flow.name || '播放音乐',
      enabled: true,
      config: flow.music
    })
  } else if (flow.type === 'media') {
    modules.push({
      id: nanoid(),
      type: 'media',
      name: flow.name || '展示媒体',
      enabled: true,
      config: flow.media
    })
  }

  return {
    id: flow.id,
    name: flow.name,
    modules,
    data: {}
  }
}

/**
 * 迁移整个 EventConfig 中的 flows 到 sessions
 */
export function migrateEventConfig(config: EventConfig): EventConfig {
  // 如果已经有 sessions，不需要迁移
  if (config.sessions && config.sessions.length > 0) {
    return config
  }

  // 如果没有 flows，返回原配置
  if (!config.flows || config.flows.length === 0) {
    return {
      ...config,
      sessions: []
    }
  }

  // 转换所有 flows 为 sessions
  const sessions: GameSession[] = config.flows.map(flow => convertFlowToSession(flow))

  return {
    ...config,
    sessions,
    // 保留 flows 以便向后兼容
    flows: config.flows
  }
}

/**
 * 检查配置是否需要迁移
 */
export function needsMigration(config: EventConfig): boolean {
  return (!config.sessions || config.sessions.length === 0) &&
         !!(config.flows && config.flows.length > 0)
}