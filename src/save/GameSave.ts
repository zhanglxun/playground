import type { FacilityInstance } from '../domain/facilities/Facility'
import type { TutorialMissionSnapshot } from '../domain/missions/TutorialMissionSystem'
import type { VisitorInstance } from '../domain/visitors/Visitor'
import type { RoadCell } from '../domain/world/RoadNetwork'

export const CURRENT_GAME_SAVE_VERSION = 1 as const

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
export interface GameSaveV1 {
  version: typeof CURRENT_GAME_SAVE_VERSION
  savedAt: string
  resources: GameSaveResources
  facilities: FacilityInstance[]
  roads: RoadCell[]
  missions: TutorialMissionSnapshot
  visitors: VisitorInstance[]
  statistics: GameSaveStatistics
}

export type GameSave = GameSaveV1

export interface CreateGameSaveInput extends Omit<GameSaveV1, 'version' | 'savedAt'> {
  savedAt?: string
}

export function createGameSave(input: CreateGameSaveInput): GameSaveV1 {
  const save: GameSaveV1 = {
    ...structuredClone(input),
    version: CURRENT_GAME_SAVE_VERSION,
    savedAt: input.savedAt ?? new Date().toISOString(),
  }
  validateGameSave(save)
  return save
}

export function validateGameSave(value: unknown): asserts value is GameSave {
  if (!isRecord(value)) throw new TypeError('存档必须是对象')
  if (value.version !== CURRENT_GAME_SAVE_VERSION)
    throw new Error(`不支持的存档版本：${String(value.version)}`)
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
