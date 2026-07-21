import type { FacilityInstance } from '../domain/facilities/Facility'
import type { TutorialMissionSnapshot } from '../domain/missions/TutorialMissionSystem'
import type { VisitorInstance } from '../domain/visitors/Visitor'
import type { RoadCell } from '../domain/world/RoadNetwork'
import type { ProgressionSnapshot } from '../domain/progression/Progression'
import type { ParkEventState } from '../domain/events/ParkEvent'
import type { FacilityMaintenanceState } from '../domain/events/FacilityMaintenance'
import type { DecorationInstance } from '../domain/decorations/Decoration'
import type { WeatherSaveState } from '../domain/weather/Weather'

export const CURRENT_GAME_SAVE_VERSION = 5 as const

export interface GameSaveResources {
  coins: number
  happyStars: number
  cleanliness?: number
}

export interface GameSaveStatistics {
  elapsedGameSeconds: number
  totalVisitors: number
  completedRides: number
  totalRevenue: number
}

/** The complete, JSON-serializable payload needed to resume a park. */
export interface GameSaveV5 {
  version: typeof CURRENT_GAME_SAVE_VERSION
  themeId: string
  themeVersion: number
  initialSceneVersion: number
  savedAt: string
  resources: GameSaveResources
  facilities: FacilityInstance[]
  roads: RoadCell[]
  missions: TutorialMissionSnapshot
  visitors: VisitorInstance[]
  statistics: GameSaveStatistics
  progression: ProgressionSnapshot
  events: ParkEventState
  maintenance: FacilityMaintenanceState
  decorations: DecorationInstance[]
  facilitySkinSelections: Record<string, string>
  completedZonePackIds: string[]
  weather: WeatherSaveState
}

export type GameSave = GameSaveV5

export interface CreateGameSaveInput extends Omit<
  GameSaveV5,
  | 'version'
  | 'savedAt'
  | 'progression'
  | 'events'
  | 'maintenance'
  | 'decorations'
  | 'facilitySkinSelections'
  | 'completedZonePackIds'
  | 'weather'
> {
  savedAt?: string
  progression?: ProgressionSnapshot
  events?: ParkEventState
  maintenance?: FacilityMaintenanceState
  decorations?: DecorationInstance[]
  facilitySkinSelections?: Record<string, string>
  completedZonePackIds?: string[]
  weather?: WeatherSaveState
}

export function createGameSave(input: CreateGameSaveInput): GameSaveV5 {
  const save: GameSaveV5 = {
    ...structuredClone(input),
    version: CURRENT_GAME_SAVE_VERSION,
    savedAt: input.savedAt ?? new Date().toISOString(),
    progression: input.progression ?? createDefaultProgression(input.missions),
    events: input.events ?? {
      elapsedSeconds: 0,
      nextEventInSeconds: 120,
      nextEventSequence: 1,
      activeEvents: [],
      history: [],
      cooldowns: {},
    },
    maintenance: input.maintenance ?? { elapsedSeconds: 0, faults: [] },
    decorations: input.decorations ?? [],
    facilitySkinSelections: input.facilitySkinSelections ?? {},
    completedZonePackIds: input.completedZonePackIds ?? [],
    weather: input.weather ?? {
      baseWeather: 'sunny',
      stateElapsedSeconds: 0,
      nextTransitionInSeconds: 90,
      windLevel: 'calm',
      seasonIndex: 0,
      seasonElapsedDays: 0,
    },
  }
  validateGameSave(save)
  return save
}

export function validateGameSave(value: unknown): asserts value is GameSave {
  if (!isRecord(value)) throw new TypeError('存档必须是对象')
  if (value.version !== CURRENT_GAME_SAVE_VERSION)
    throw new Error(`不支持的存档版本：${String(value.version)}`)
  if (
    typeof value.themeId !== 'string' ||
    !value.themeId.trim() ||
    typeof value.themeVersion !== 'number' ||
    !Number.isInteger(value.themeVersion) ||
    value.themeVersion < 1 ||
    typeof value.initialSceneVersion !== 'number' ||
    !Number.isInteger(value.initialSceneVersion) ||
    value.initialSceneVersion < 1
  ) {
    throw new TypeError('存档主题元数据无效')
  }
  if (typeof value.savedAt !== 'string' || Number.isNaN(Date.parse(value.savedAt)))
    throw new TypeError('存档时间无效')
  if (
    !isRecord(value.resources) ||
    !isNonNegativeFinite(value.resources.coins) ||
    !isNonNegativeFinite(value.resources.happyStars) ||
    (value.resources.cleanliness !== undefined && !isNonNegativeFinite(value.resources.cleanliness))
  ) {
    throw new TypeError('存档资源无效')
  }
  if (
    !Array.isArray(value.facilities) ||
    !Array.isArray(value.roads) ||
    !Array.isArray(value.visitors)
  ) {
    throw new TypeError('存档实体列表无效')
  }
  if (!isRecord(value.missions)) throw new TypeError('存档任务状态无效')
  if (
    !isRecord(value.progression) ||
    !isRecord(value.events) ||
    !isRecord(value.maintenance) ||
    !isRecord(value.weather)
  ) {
    throw new TypeError('M3 存档状态无效')
  }
  if (
    !Array.isArray(value.decorations) ||
    !isRecord(value.facilitySkinSelections) ||
    !Array.isArray(value.completedZonePackIds)
  )
    throw new TypeError('M6 存档状态无效')
  if (
    !isRecord(value.statistics) ||
    !isNonNegativeFinite(value.statistics.elapsedGameSeconds) ||
    !isNonNegativeFinite(value.statistics.totalVisitors) ||
    !isNonNegativeFinite(value.statistics.completedRides) ||
    !isNonNegativeFinite(value.statistics.totalRevenue)
  ) {
    throw new TypeError('存档统计无效')
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null
const isNonNegativeFinite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0

function createDefaultProgression(missions: TutorialMissionSnapshot): ProgressionSnapshot {
  return {
    happyStars: missions.happyStars,
    experience: missions.completedMissionIds.length * 100,
    parkLevel: missions.parkLevel ?? 1,
    unlockedFacilityIds: [...missions.unlockedFacilityIds],
    freeBuildUnlocked: missions.freeBuildUnlocked ?? false,
    claimedRewardIds: [...missions.completedMissionIds],
  }
}
