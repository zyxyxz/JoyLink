export type EventTheme = 'romance' | 'golden' | 'classic' | 'custom'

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
  flows?: FlowStep[]
  customTheme?: {
    primary: string
    secondary: string
    accent: string
    backgroundImage?: string
  }
  wechat?: {
    appId?: string
    timestamp?: number
    nonceStr?: string
    signature?: string
  }
}

export interface EventRecord {
  id: string
  name: string
  theme: EventTheme
  configJson: string
  createdAt: string
}

export interface ParticipantRecord {
  id: string
  eventId: string
  displayName: string
  lightColor: string
  blessing: string | null
  avatarUri: string | null
  isOnline: number
  metadataJson: string | null
  createdAt: string
}

export interface PrizeRecord {
  id: string
  eventId: string
  title: string
  description: string | null
  imageUri: string | null
  prizeType: string
  stock: number
  weight: number
  metadataJson: string | null
  createdAt: string
}

export interface DrawLogRecord {
  id: string
  eventId: string
  module: string
  payloadJson: string
  createdAt: string
}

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

export interface EventState {
  event: {
    id: string
    name: string
    theme: EventTheme
    config: EventConfig
  }
  participants: ParticipantState[]
  stage:
    | 'idle'
    | 'lightboard-running'
    | 'lightboard-winner'
    | 'race-countdown'
    | 'race-running'
    | 'race-finished'
    | 'prize-selection'
    | 'prize-reveal'
    | 'music-playing'
    | 'media-playing'
  moduleData?: (Record<string, unknown> & {
    flow?: FlowRuntime
    currentStep?: {
      id: string
      type: FlowStep['type']
      name: string
    }
    showQr?: boolean
    music?: MusicStepConfig
    media?: MediaStepConfig
  })
}
