import { expect, test } from '@playwright/test'

test('无损迁移 V2 悉尼存档到主题槽位并继续游玩', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('sydney-junior-park-manager', 1)
      request.onupgradeneeded = () =>
        request.result.createObjectStore('game-saves', { keyPath: 'slotId' })
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const save = {
      version: 2,
      savedAt: '2026-07-20T12:00:00.000Z',
      resources: { coins: 777, happyStars: 1, cleanliness: 81 },
      facilities: [],
      roads: [{ coordinate: { x: 24, y: 44 }, visitorCount: 0 }],
      missions: {
        currentMission: 'tutorial-2',
        completedMissionIds: ['tutorial-1'],
        happyStars: 1,
        unlockedFacilityIds: ['carousel'],
        completedCarouselRides: 0,
        completedRests: 0,
        completedIceCreamSales: 0,
        cleanliness: 81,
        completedFerrisWheelRides: 0,
        completedCoasterRides: 0,
        experiencedEventCount: 0,
        completedRepairs: 0,
        parkLevel: 1,
        freeBuildUnlocked: false,
      },
      visitors: [],
      statistics: {
        elapsedGameSeconds: 120,
        totalVisitors: 3,
        completedRides: 0,
        totalRevenue: 0,
      },
      progression: {
        happyStars: 1,
        experience: 100,
        parkLevel: 1,
        unlockedFacilityIds: ['carousel'],
        freeBuildUnlocked: false,
        claimedRewardIds: ['tutorial-1'],
      },
      events: {
        elapsedSeconds: 120,
        nextEventInSeconds: 30,
        nextEventSequence: 1,
        activeEvents: [],
        history: [],
        cooldowns: {},
      },
      maintenance: { elapsedSeconds: 120, faults: [] },
    }
    await new Promise<void>((resolve, reject) => {
      const request = database
        .transaction('game-saves', 'readwrite')
        .objectStore('game-saves')
        .put({ slotId: 'autosave', save })
      request.onsuccess = () => resolve()
      request.onerror = () => reject(request.error)
    })
    database.close()
  })

  await page.reload()
  await expect(page.getByRole('button', { name: '继续乐园' })).toBeVisible()
  await page.getByRole('button', { name: '继续乐园' }).click()

  await expect(page.getByText('第一座游乐设施', { exact: true })).toBeVisible()
  await expect(page.getByText('🪙 777', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await expect(page.getByRole('button', { name: /欢乐旋转木马/ })).toBeEnabled()

  const storage = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('sydney-junior-park-manager', 1)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const read = (slotId: string) =>
      new Promise<{ save: Record<string, unknown> } | undefined>((resolve, reject) => {
        const request = database.transaction('game-saves').objectStore('game-saves').get(slotId)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    const [legacy, themed] = await Promise.all([read('autosave'), read('park:sydney:autosave')])
    database.close()
    return { legacyExists: Boolean(legacy), save: themed?.save }
  })

  expect(storage.legacyExists).toBe(false)
  expect(storage.save).toMatchObject({
    version: 4,
    themeId: 'sydney',
    themeVersion: 1,
    initialSceneVersion: 1,
    resources: { coins: 777, happyStars: 1, cleanliness: 81 },
    statistics: { elapsedGameSeconds: 120, totalVisitors: 3 },
  })
})
