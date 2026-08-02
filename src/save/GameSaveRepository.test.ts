import { describe, expect, it } from 'vitest'

import { createGameSave, CURRENT_GAME_SAVE_VERSION } from './GameSave'
import { migrateGameSave } from './GameSaveMigration'
import { MemoryGameSaveRepository } from './GameSaveRepository'

const makeSave = () =>
  createGameSave({
    themeId: 'sydney',
    themeVersion: 1,
    initialSceneVersion: 1,
    savedAt: '2026-07-20T00:00:00.000Z',
    resources: { coins: 500, happyStars: 1 },
    facilities: [],
    roads: [{ coordinate: { x: 2, y: 3 }, visitorCount: 0 }],
    missions: {
      currentMission: null,
      completedMissionIds: ['tutorial-1'],
      happyStars: 1,
      unlockedFacilityIds: ['carousel'],
      completedCarouselRides: 0,
      completedRests: 0,
      completedIceCreamSales: 0,
      cleanliness: 75,
      completedFerrisWheelRides: 0,
      completedCoasterRides: 0,
      experiencedEventCount: 0,
      completedRepairs: 0,
      parkLevel: 1,
      freeBuildUnlocked: false,
    },
    visitors: [],
    statistics: { elapsedGameSeconds: 30, totalVisitors: 2, completedRides: 0, totalRevenue: 0 },
  })

describe('GameSaveRepository', () => {
  it('creates a current, serializable schema', () => {
    const save = makeSave()
    expect(save.version).toBe(CURRENT_GAME_SAVE_VERSION)
    expect(JSON.parse(JSON.stringify(save))).toEqual(save)
  })

  it('round-trips independent copies through memory storage', async () => {
    const repository = new MemoryGameSaveRepository()
    const original = makeSave()
    await repository.save('auto', original)
    original.resources.coins = 0
    const loaded = await repository.load('auto')
    expect(loaded?.resources.coins).toBe(500)
    const loadedRoad = loaded?.roads[0]
    expect(loadedRoad).toBeDefined()
    loadedRoad!.coordinate.x = 99
    expect((await repository.load('auto'))?.roads[0]?.coordinate.x).toBe(2)
  })

  it('supports missing and deleted slots', async () => {
    const repository = new MemoryGameSaveRepository()
    expect(await repository.load('missing')).toBeNull()
    await repository.save('manual', makeSave())
    await repository.delete('manual')
    expect(await repository.load('manual')).toBeNull()
  })

  it('rejects future and malformed saves during migration', () => {
    expect(() =>
      migrateGameSave({ ...makeSave(), version: CURRENT_GAME_SAVE_VERSION + 1 }),
    ).toThrow('高于当前支持版本')
    expect(() =>
      migrateGameSave({ ...makeSave(), resources: { coins: -1, happyStars: 0 } }),
    ).toThrow('存档资源无效')
  })

  it('migrates the legacy flat resource schema from V0', () => {
    const current = makeSave()
    const legacy = { ...current, version: 0, coins: 321, happyStars: 2 }
    const legacyWithoutResources: Record<string, unknown> = { ...legacy }
    delete legacyWithoutResources.resources
    const migrated = migrateGameSave(legacyWithoutResources)
    expect(migrated.version).toBe(CURRENT_GAME_SAVE_VERSION)
    expect(migrated.resources).toEqual({ coins: 321, happyStars: 2 })
  })

  it('adds M3 progression, event, and maintenance state when migrating V1', () => {
    const current = makeSave()
    const legacy: Record<string, unknown> = { ...current, version: 1 }
    delete legacy.progression
    delete legacy.events
    delete legacy.maintenance

    const migrated = migrateGameSave(legacy)

    expect(migrated.version).toBe(CURRENT_GAME_SAVE_VERSION)
    expect(migrated.progression.unlockedFacilityIds).toContain('carousel')
    expect(migrated.progression.claimedRewardIds).toEqual(['tutorial-1'])
    expect(migrated.events.activeEvents).toEqual([])
    expect(migrated.maintenance.faults).toEqual([])
  })

  it('将 V2 悉尼存档连续迁移为带 M6 数据的 V4', () => {
    const current = makeSave()
    const legacy: Record<string, unknown> = {
      ...current,
      version: 2,
      resources: { coins: 777, happyStars: 3, cleanliness: 82 },
      facilities: [
        {
          id: 'legacy-carousel',
          definitionId: 'carousel',
          gridPosition: { x: 20, y: 20 },
          rotation: 90,
          status: 'idle',
          connectedRoadNodeId: 'road:20:23',
          queueVisitorIds: [],
          activeVisitorIds: [],
          revenue: 24,
        },
      ],
      roads: [{ coordinate: { x: 24, y: 44 }, visitorCount: 2 }],
      statistics: {
        elapsedGameSeconds: 480,
        totalVisitors: 12,
        completedRides: 6,
        totalRevenue: 24,
      },
    }
    delete legacy.themeId
    delete legacy.themeVersion
    delete legacy.initialSceneVersion

    const migrated = migrateGameSave(legacy)

    expect(migrated).toMatchObject({
      version: CURRENT_GAME_SAVE_VERSION,
      themeId: 'sydney',
      themeVersion: 1,
      initialSceneVersion: 1,
    })
    expect(migrated.resources).toEqual(legacy.resources)
    expect(migrated.facilities).toEqual(legacy.facilities)
    expect(migrated.roads).toEqual(legacy.roads)
    expect(migrated.missions).toEqual(legacy.missions)
    expect(migrated.progression).toEqual(legacy.progression)
    expect(migrated.events).toEqual(legacy.events)
    expect(migrated.maintenance).toEqual(legacy.maintenance)
    expect(migrated.statistics).toEqual(legacy.statistics)
    expect(migrated.decorations).toEqual([])
    expect(migrated.facilitySkinSelections).toEqual({})
    expect(migrated.completedZonePackIds).toEqual([])
  })
})
