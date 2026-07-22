import { createGameSave, type GameSave } from './GameSave'

export function makeSaveForSyncTest(coins = 500, savedAt = '2026-07-22T00:00:00.000Z'): GameSave {
  return createGameSave({
    themeId: 'sydney',
    themeVersion: 1,
    initialSceneVersion: 1,
    savedAt,
    resources: { coins, happyStars: 0, cleanliness: 75 },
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
