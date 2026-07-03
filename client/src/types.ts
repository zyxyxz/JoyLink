export type StageState =
  | 'idle'
  | 'lightboard-joining'
  | 'lightboard-running'
  | 'lightboard-winner'
  | 'race-countdown'
  | 'race-running'
  | 'race-finished'
  | 'prize-selection'
  | 'prize-reveal'
  | 'music-playing'
  | 'media-playing'

export interface ParticipantState {
  id: string
  displayName: string
  lightColor: string
  blessing?: string
  avatarUri?: string
  progress?: number
  isWinner?: boolean
  isOnline?: boolean
}

export interface LightboardConfig {
  shimmerDurationMs: number
  shimmerPalette: string[]
  blessingTemplate: string
  countdownSeconds: number
}

export interface RaceConfig {
  targetShakes: number
  countdownSeconds: number
  maxDurationSeconds: number
}

export interface PrizeGridSlot {
  id: string
  title: string
  subtitle?: string
  imageUri?: string
  weight: number
  prizeId?: string
}

export interface PrizeGridSlotState extends PrizeGridSlot {
  position: number
  revealed: boolean
}

export interface PrizeConfig {
  mode: 'fixed' | 'grid'
  fixedPrizeId?: string
  gridSlots?: PrizeGridSlot[]
}

export type AudienceModuleType = 'lightboard' | 'race'
export type PrizeModuleType = 'grid' | 'fixed' | 'random'

export type FlowAudienceConfig =
  | {
      module: 'lightboard'
      config?: Partial<LightboardConfig>
    }
  | {
      module: 'race'
      config?: Partial<RaceConfig>
    }

export type FlowPrizeConfig =
  | {
      module: 'grid'
      config: {
        gridSlots: PrizeGridSlot[]
      }
    }
  | {
      module: 'fixed'
      config: {
        sequence: PrizeGridSlot[]
      }
    }
  | {
      module: 'random'
      config: {
        pool: PrizeGridSlot[]
      }
    }

export interface InteractionStepConfig {
  rounds: number
  audience: FlowAudienceConfig
  prize: FlowPrizeConfig
}

export interface MusicStepConfig {
  audioUrl: string
  loop?: boolean
  durationSeconds?: number
}

export interface MediaStepConfig {
  mode: 'image' | 'video'
  imageUrl?: string
  videoUrl?: string
  audioUrl?: string
  backgroundColor?: string
  description?: string
  fullScreen?: boolean
}

export interface DisplayHiddenSections {
  header?: boolean
  participants?: boolean
  footer?: boolean
  qr?: boolean
}

export type DisplayContentScale = 'compact' | 'standard' | 'roomy'

export interface DisplayConfig {
  aspectRatio?: string
  contentScale?: DisplayContentScale
  hiddenSections?: DisplayHiddenSections
  fullscreenTiling?: boolean // 平铺全屏布局，忽略比例，完全填充浏览器
}

export type FlowStep =
  | {
      id: string
      type: 'interaction'
      name: string
      interaction: InteractionStepConfig
    }
  | {
      id: string
      type: 'music'
      name: string
      music: MusicStepConfig
    }
  | {
      id: string
      type: 'media'
      name: string
      media: MediaStepConfig
    }

// ============ 新的 Session 和 Module 类型 ============

export type ModuleType = 'lightboard' | 'race' | 'prize-grid' | 'music' | 'media'

export type ModuleConfig =
  | {
      id: string
      type: 'lightboard'
      name: string
      enabled: boolean
      config: LightboardConfig
    }
  | {
      id: string
      type: 'race'
      name: string
      enabled: boolean
      config: RaceConfig
    }
  | {
      id: string
      type: 'prize-grid'
      name: string
      enabled: boolean
      config: {
        gridSlots: PrizeGridSlot[]
      }
    }
  | {
      id: string
      type: 'music'
      name: string
      enabled: boolean
      config: MusicStepConfig
    }
  | {
      id: string
      type: 'media'
      name: string
      enabled: boolean
      config: MediaStepConfig
    }

export interface SessionData {
  lightboard?: {
    winners: Array<{ participantId: string; displayName: string; timestamp: number }>
  }
  race?: {
    results: Array<{ participantId: string; progress: number; rank: number; timestamp: number }>
  }
  prizeGrid?: {
    slots: PrizeGridSlotState[]
    selections: Array<{ participantId: string; slotId: string; prize: PrizeGridSlot; timestamp: number }>
  }
}

export interface GameSession {
  id: string
  name: string
  modules: ModuleConfig[]
  data?: SessionData
}

export interface SessionRuntime {
  id: string
  name: string
  activeModuleId?: string
  activeModuleType?: ModuleType
  data: SessionData
}

// ============ 旧的 Flow 类型（保留向后兼容）============

export interface FlowRuntime {
  id: string
  type: 'interaction'
  name: string
  totalRounds: number
  currentRound: number
  status: 'idle' | 'audience' | 'awaiting-prize' | 'revealing' | 'completed'
  audienceModule: AudienceModuleType
  prizeModule: PrizeModuleType
  audienceConfig?: Record<string, unknown>
  prizeConfig?: {
    gridSlots?: PrizeGridSlot[]
    fixedSequence?: PrizeGridSlot[]
    randomPool?: PrizeGridSlot[]
  }
  usedSlotIds: string[]
  remainingSlots?: PrizeGridSlot[]
  currentWinnerId?: string
  currentWinnerName?: string
  currentPrize?: PrizeGridSlot
}

export interface EventConfig {
  lightboard: LightboardConfig
  race: RaceConfig
  prize: PrizeConfig
  flows?: FlowStep[]  // 旧的，保留用于向后兼容
  sessions?: GameSession[]  // 新的
  customTheme?: {
    primary: string
    secondary: string
    accent: string
    backgroundImage?: string
  }
  display?: DisplayConfig
}

export interface EventState {
  event: {
    id: string
    name: string
    theme: string
    config: EventConfig
  }
  participants: ParticipantState[]
  stage: StageState
  moduleData?: (Record<string, unknown> & {
    flow?: FlowRuntime  // 旧的，保留用于向后兼容
    session?: SessionRuntime  // 新的
    currentStep?: {
      id: string
      type: FlowStep['type']
      name: string
    }
    showQr?: boolean
    music?: MusicStepConfig
    media?: MediaStepConfig
    prizeBoard?: {
      slots: PrizeGridSlotState[]
    }
    slots?: PrizeGridSlotState[]
    selectableSlotIds?: string[]
    selectedSlotId?: string
    prize?: PrizeGridSlotState
  })
}
