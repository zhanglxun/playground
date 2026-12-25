import { describe, expect, it } from 'vitest'

import { SYDNEY_THEME } from '../themes/sydney/sydneyTheme'
import { createGameSave } from './GameSave'
import { MemoryGameSaveRepository } from './GameSaveRepository'
import { migrateLegacySaveSlots } from './LegacySaveSlotMigration'
import { getSaveSlotStorageKey } from './SaveSlot'
import { MemorySaveSlotRepository } from './SaveSlotRepository'
import { getThemeAutosaveSlot } from './ThemeSaveManager'

const makeSave = () =>
  createGameSave({
    themeId: 'sydney',
    themeVersion: SYDNEY_THEME.version,
    initialSceneVersion: SYDNEY_THEME.initialState.layoutVersion,
    savedAt: '2026-07-22T00:00:00.000Z',
    resources: { coins: 640, happyStars: 1, cleanliness: 80 },
    facilities: [],
    roads: [{ coordinate: { ...SYDNEY_THEME.world.entrance }, visitorCount: 0 }],
    missions: {
      currentMission: null,
      completedMissionIds: [],
      happyStars: 1,
      unlockedFacilityIds: ['carousel'],
      completedCarouselRides: 0,
      completedRests: 0,
      completedIceCreamSales: 0,
      cleanliness: 80,
      completedFerrisWheelRides: 0,
      completedCoasterRides: 0,
      experiencedEventCount: 0,
      completedRepairs: 0,
      parkLevel: 1,
      freeBuildUnlocked: false,
    },
    visitors: [],
    statistics: { elapsedGameSeconds: 10, totalVisitors: 0, completedRides: 0, totalRevenue: 0 },
  })

describe('migrateLegacySaveSlots', () => {
  it('copies, verifies, and removes the legacy key exactly once', async () => {
    const saves = new MemoryGameSaveRepository()
    const slots = new MemorySaveSlotRepository()
    const legacySlotId = getThemeAutosaveSlot('sydney')
    await saves.save(legacySlotId, makeSave())

    const first = await migrateLegacySaveSlots({
      ownerScope: 'guest:test',
      themeIds: ['sydney'],
      loadTheme: async () => SYDNEY_THEME,
      saveRepository: saves,
      slotRepository: slots,
    })
    expect(first).toHaveLength(1)
    const migratedSlot = first[0]
    expect(migratedSlot).toBeDefined()
    expect(await saves.load(legacySlotId)).toBeNull()
    expect(
      await saves.load(getSaveSlotStorageKey(migratedSlot!.ownerScope, migratedSlot!.id)),
    ).toMatchObject({ resources: { coins: 640 } })

    const second = await migrateLegacySaveSlots({
      ownerScope: 'guest:test',
      themeIds: ['sydney'],
      loadTheme: async () => SYDNEY_THEME,
      saveRepository: saves,
      slotRepository: slots,
    })
    expect(second).toEqual([])
    expect(await slots.list('guest:test', 'sydney')).toHaveLength(1)
  })

  it('deduplicates concurrent migration attempts for the same owner scope', async () => {
    const saves = new MemoryGameSaveRepository()
    const slots = new MemorySaveSlotRepository()
    await saves.save(getThemeAutosaveSlot('sydney'), makeSave())
    const input = {
      ownerScope: 'guest:concurrent',
      themeIds: ['sydney'],
      loadTheme: async () => SYDNEY_THEME,
      saveRepository: saves,
      slotRepository: slots,
    }

    await Promise.all([migrateLegacySaveSlots(input), migrateLegacySaveSlots(input)])

    expect(await slots.list('guest:concurrent', 'sydney')).toHaveLength(1)
  })

  it('没有旧存档时不加载任何主题包', async () => {
    let loaded = 0
    const result = await migrateLegacySaveSlots({
      ownerScope: 'guest:none',
      themeIds: ['sydney', 'paris'],
      loadTheme: async () => {
        loaded += 1
        return SYDNEY_THEME
      },
      saveRepository: new MemoryGameSaveRepository(),
      slotRepository: new MemorySaveSlotRepository(),
    })
    expect(result).toEqual([])
    expect(loaded).toBe(0)
  })

  it('主题包取不到（断网）时旧存档原样保留，下次还能迁移', async () => {
    const saves = new MemoryGameSaveRepository()
    const slots = new MemorySaveSlotRepository()
    const legacySlotId = getThemeAutosaveSlot('sydney')
    await saves.save(legacySlotId, makeSave())
    const input = {
      ownerScope: 'guest:offline',
      themeIds: ['sydney'],
      saveRepository: saves,
      slotRepository: slots,
    }
    await expect(
      migrateLegacySaveSlots({
        ...input,
        loadTheme: async () => Promise.reject(new Error('offline')),
      }),
    ).rejects.toThrow('offline')
    expect(await saves.load(legacySlotId)).not.toBeNull()
    expect(await slots.listByOwner('guest:offline')).toEqual([])

    const retried = await migrateLegacySaveSlots({ ...input, loadTheme: async () => SYDNEY_THEME })
    expect(retried).toHaveLength(1)
  })
})
