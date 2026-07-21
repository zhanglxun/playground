import { describe, expect, it } from 'vitest'

import { SYDNEY_THEME } from '../themes/sydney/sydneyTheme'
import { createGameSave } from './GameSave'
import { MemoryGameSaveRepository } from './GameSaveRepository'
import {
  deleteThemeSave,
  getThemeAutosaveSlot,
  LEGACY_AUTOSAVE_SLOT,
  loadThemeSave,
  migrateSaveForTheme,
} from './ThemeSaveManager'

function makeSydneySave() {
  return createGameSave({
    themeId: 'sydney',
    themeVersion: 1,
    initialSceneVersion: 1,
    savedAt: '2026-07-21T00:00:00.000Z',
    resources: { coins: 432, happyStars: 0, cleanliness: 75 },
    facilities: [],
    roads: [{ coordinate: { x: 24, y: 44 }, visitorCount: 0 }],
    missions: {
      currentMission: null,
      completedMissionIds: [],
      happyStars: 0,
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
    statistics: { elapsedGameSeconds: 0, totalVisitors: 0, completedRides: 0, totalRevenue: 0 },
  })
}

describe('ThemeSaveManager', () => {
  it('为每个主题创建独立自动存档槽位', () => {
    expect(getThemeAutosaveSlot('sydney')).toBe('park:sydney:autosave')
    expect(getThemeAutosaveSlot('guangzhou')).toBe('park:guangzhou:autosave')
  })

  it('将旧 autosave 无损迁移到悉尼主题槽位并删除旧槽位', async () => {
    const repository = new MemoryGameSaveRepository()
    await repository.save(LEGACY_AUTOSAVE_SLOT, makeSydneySave())

    const migrated = await loadThemeSave(repository, SYDNEY_THEME)

    expect(migrated?.resources.coins).toBe(432)
    expect(await repository.load(getThemeAutosaveSlot('sydney'))).toMatchObject({
      themeId: 'sydney',
      resources: { coins: 432 },
    })
    expect(await repository.load(LEGACY_AUTOSAVE_SLOT)).toBeNull()
  })

  it('禁止把悉尼存档载入广州主题', () => {
    const guangzhouTheme = { ...SYDNEY_THEME, id: 'guangzhou' }
    expect(() => migrateSaveForTheme(makeSydneySave(), guangzhouTheme)).toThrow('存档主题')
  })

  it('重建一个主题时不删除其他主题的存档', async () => {
    const repository = new MemoryGameSaveRepository()
    const sydney = makeSydneySave()
    const guangzhou = { ...makeSydneySave(), themeId: 'guangzhou' }
    await repository.save(getThemeAutosaveSlot('sydney'), sydney)
    await repository.save(getThemeAutosaveSlot('guangzhou'), guangzhou)

    await deleteThemeSave(repository, 'sydney')

    expect(await repository.load(getThemeAutosaveSlot('sydney'))).toBeNull()
    expect(await repository.load(getThemeAutosaveSlot('guangzhou'))).toMatchObject({
      themeId: 'guangzhou',
    })
  })

  it('主题升级必须提供显式迁移，且不覆盖旧乐园的初始布局版本', () => {
    const save = makeSydneySave()
    const withoutMigration = { ...SYDNEY_THEME, version: 2 }
    expect(() => migrateSaveForTheme(save, withoutMigration)).toThrow('缺少从版本 1')

    const withMigration = {
      ...withoutMigration,
      initialState: { ...SYDNEY_THEME.initialState, layoutVersion: 2 },
      saveMigrations: [
        {
          fromVersion: 1,
          toVersion: 2,
          migrate: (current: typeof save) => ({ ...current, resources: { ...current.resources } }),
        },
      ],
    }
    const migrated = migrateSaveForTheme(save, withMigration)
    expect(migrated.themeVersion).toBe(2)
    expect(migrated.initialSceneVersion).toBe(1)
  })
})
