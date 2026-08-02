import { DEFAULT_WEATHER_SAVE_STATE } from '../domain/weather/Weather'
import {
  CURRENT_GAME_SAVE_VERSION,
  DEFAULT_THEME_EXTENSION_SAVE_STATE,
  validateGameSave,
  type GameSave,
} from './GameSave'

/**
 * Normalizes persisted data before it enters the game. Future schema upgrades are
 * intentionally centralized here so repository callers never branch on versions.
 */
export function migrateGameSave(value: unknown): GameSave {
  if (!isRecord(value)) throw new TypeError('存档必须是对象')
  const version = value.version
  if (version === 0) return migrateV0(value)
  if (version === 1) return migrateV1(value)
  if (version === 2) return migrateV2(value)
  if (version === 3) return migrateV3(value)
  if (version === 4) return migrateV4(value)
  if (version === 5) return migrateV5(value)
  if (version !== CURRENT_GAME_SAVE_VERSION) {
    throw new Error(
      typeof version === 'number' && version > CURRENT_GAME_SAVE_VERSION
        ? `存档版本 ${version} 高于当前支持版本 ${CURRENT_GAME_SAVE_VERSION}`
        : `无法迁移存档版本：${String(version)}`,
    )
  }
  validateGameSave(value)
  return structuredClone(value)
}

/** V0 was the pre-release flat resource shape. */
function migrateV0(value: Record<string, unknown>): GameSave {
  const { coins, happyStars, ...rest } = value
  return migrateV1({
    ...rest,
    version: 1,
    resources: { coins, happyStars: happyStars ?? 0 },
  })
}

function migrateV1(value: Record<string, unknown>): GameSave {
  const missions = isRecord(value.missions) ? value.missions : {}
  const completedMissionIds = Array.isArray(missions.completedMissionIds)
    ? missions.completedMissionIds
    : []
  const migrated = {
    ...value,
    version: 2,
    progression: {
      happyStars: typeof missions.happyStars === 'number' ? missions.happyStars : 0,
      experience: completedMissionIds.length * 100,
      parkLevel: typeof missions.parkLevel === 'number' ? missions.parkLevel : 1,
      unlockedFacilityIds: Array.isArray(missions.unlockedFacilityIds)
        ? missions.unlockedFacilityIds
        : ['carousel'],
      freeBuildUnlocked: missions.freeBuildUnlocked === true,
      claimedRewardIds: completedMissionIds,
    },
    events: {
      elapsedSeconds: 0,
      nextEventInSeconds: 120,
      nextEventSequence: 1,
      activeEvents: [],
      history: [],
      cooldowns: {},
    },
    maintenance: { elapsedSeconds: 0, faults: [] },
  }
  return migrateV2(migrated)
}

/** V2 predates multiple themes, so every existing park is a Sydney park. */
function migrateV2(value: Record<string, unknown>): GameSave {
  const migrated = {
    ...value,
    version: 3,
    themeId: 'sydney',
    themeVersion: 1,
    initialSceneVersion: 1,
  }
  return migrateV3(migrated)
}

function migrateV3(value: Record<string, unknown>): GameSave {
  const migrated = {
    ...value,
    version: 4,
    decorations: [],
    facilitySkinSelections: {},
    completedZonePackIds: [],
  }
  return migrateV4(migrated)
}

function migrateV4(value: Record<string, unknown>): GameSave {
  const migrated = {
    ...value,
    version: 5,
    weather: DEFAULT_WEATHER_SAVE_STATE,
  }
  return migrateV5(migrated)
}

/** V5 predates the generic theme-extension runtime (animal populations, exploration sites). */
function migrateV5(value: Record<string, unknown>): GameSave {
  const migrated = {
    ...value,
    version: CURRENT_GAME_SAVE_VERSION,
    extensions: structuredClone(DEFAULT_THEME_EXTENSION_SAVE_STATE),
  }
  validateGameSave(migrated)
  return structuredClone(migrated)
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null
