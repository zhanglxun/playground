import { describe, expect, it } from 'vitest'
import { migrateGameSave } from './GameSaveMigration'
import { CURRENT_GAME_SAVE_VERSION } from './GameSave'

function v4Fixture(): Record<string, unknown> {
  return {
    version: 4,
    themeId: 'sydney',
    themeVersion: 1,
    initialSceneVersion: 1,
    savedAt: new Date().toISOString(),
    resources: { coins: 100, happyStars: 0 },
    facilities: [],
    roads: [],
    missions: {},
    visitors: [],
    statistics: { elapsedGameSeconds: 0, totalVisitors: 0, completedRides: 0, totalRevenue: 0 },
    progression: {
      happyStars: 0,
      experience: 0,
      parkLevel: 1,
      unlockedFacilityIds: [],
      freeBuildUnlocked: false,
      claimedRewardIds: [],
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
    decorations: [],
    facilitySkinSelections: {},
    completedZonePackIds: [],
  }
}

describe('migrateGameSave weather field', () => {
  it('backfills a default sunny/calm/spring weather state for a V4 save', () => {
    const migrated = migrateGameSave(v4Fixture())
    expect(migrated.version).toBe(CURRENT_GAME_SAVE_VERSION)
    expect(migrated.weather).toEqual({
      baseWeather: 'sunny',
      stateElapsedSeconds: 0,
      nextTransitionInSeconds: 90,
      windLevel: 'calm',
      seasonIndex: 0,
      seasonElapsedDays: 0,
      // 昼夜钉选（2026-09-01 新增）。它是可选字段，老存档缺这个键时
      // `WeatherSystem.restore` 会兜底为 null，所以**没有** bump
      // CURRENT_GAME_SAVE_VERSION —— 上一次 bump 曾永久破坏已存在云存档的
      // 同步，这类纯新增字段不值得再冒一次那个风险。
      pinnedDayFraction: null,
    })
  })

  it('passes through an already-current save unchanged', () => {
    const current = {
      ...v4Fixture(),
      version: CURRENT_GAME_SAVE_VERSION,
      weather: {
        baseWeather: 'rain',
        stateElapsedSeconds: 12,
        nextTransitionInSeconds: 30,
        windLevel: 'gusty',
        seasonIndex: 2,
        seasonElapsedDays: 1.5,
      },
      extensions: { animalPopulations: [], explorationSites: [] },
    }
    const migrated = migrateGameSave(current)
    expect(migrated.weather.baseWeather).toBe('rain')
  })
})

describe('migrateGameSave extensions field', () => {
  it('backfills empty theme-extension state for a pre-M9 (V5) save', () => {
    const v5 = {
      ...v4Fixture(),
      version: 5,
      weather: {
        baseWeather: 'sunny',
        stateElapsedSeconds: 0,
        nextTransitionInSeconds: 90,
        windLevel: 'calm',
        seasonIndex: 0,
        seasonElapsedDays: 0,
      },
    }
    const migrated = migrateGameSave(v5)
    expect(migrated.version).toBe(CURRENT_GAME_SAVE_VERSION)
    expect(migrated.extensions).toEqual({ animalPopulations: [], explorationSites: [] })
  })
})
