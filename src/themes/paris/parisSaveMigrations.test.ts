import { describe, expect, it } from 'vitest'

import { createGameSave } from '../../save/GameSave'
import { migrateParisLayoutV1ToV2 } from './parisSaveMigrations'

const missions = {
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
}

describe('Paris save migrations', () => {
  it('扩图后平移全部网格状态，保持旧乐园的世界位置', () => {
    const save = createGameSave({
      themeId: 'paris',
      themeVersion: 1,
      initialSceneVersion: 2,
      resources: { coins: 500, happyStars: 0 },
      facilities: [],
      roads: [{ coordinate: { x: 24, y: 44 }, visitorCount: 0 }],
      missions,
      visitors: [
        {
          id: 'visitor-1',
          name: '测试游客',
          type: 'child',
          happiness: 75,
          hunger: 10,
          energy: 90,
          budget: 80,
          state: 'walking',
          target: { kind: 'exit', coordinate: { x: 24, y: 44 } },
          currentPath: [
            { x: 23, y: 42 },
            { x: 24, y: 43 },
          ],
          pathIndex: 0,
          pathProgress: 0,
          currentGridPosition: { x: 23, y: 42 },
          visitedFacilityIds: [],
          enteredAtGameSeconds: 0,
          pathRoadVersion: 1,
        },
      ],
      decorations: [
        { id: 'easel', definitionId: 'artist-easel', gridPosition: { x: 18, y: 39 }, rotation: 0 },
      ],
      statistics: { elapsedGameSeconds: 0, totalVisitors: 1, completedRides: 0, totalRevenue: 0 },
    })

    const migrated = migrateParisLayoutV1ToV2(save)
    expect(migrated.initialSceneVersion).toBe(3)
    expect(migrated.roads[0]?.coordinate).toEqual({ x: 35, y: 46 })
    expect(migrated.decorations[0]?.gridPosition).toEqual({ x: 29, y: 41 })
    expect(migrated.visitors[0]).toMatchObject({
      currentGridPosition: { x: 34, y: 44 },
      currentPath: [
        { x: 34, y: 44 },
        { x: 35, y: 45 },
      ],
      target: { coordinate: { x: 35, y: 46 } },
    })
  })
})
