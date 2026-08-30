import { expect, test } from '@playwright/test'

// Task 13 regression check: a save written before the weather feature
// (version 4, no `weather` field) must load cleanly on this branch and be
// migrated in-memory by `migrateV4` to the default sunny/calm/spring state,
// then persist the `weather` field back on the next autosave. This is the
// automated equivalent of the brief's "load a pre-weather IndexedDB save in
// the browser" manual QA step, following the same IndexedDB-seeding pattern
// as e2e/v2-v3-migration.spec.ts.
test('v4 (pre-weather) autosave migrates cleanly and gains a weather field', async ({ page }) => {
  const consoleErrors: string[] = []
  const pageErrors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  page.on('pageerror', (error) => pageErrors.push(error.message))

  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  await expect(page.getByRole('heading', { name: '选择你要经营的主题乐园' })).toBeVisible()
  await page.evaluate(async () => {
    // 不传版本号：打开成应用已经建好的当前版本数据库，直接往已存在的
    // game-saves store 里写旧版 V4 存档即可，见 v2-v3-migration.spec.ts 的说明。
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('sydney-junior-park-manager')
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('game-saves')) {
          request.result.createObjectStore('game-saves', { keyPath: 'slotId' })
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const save = {
      version: 4,
      themeId: 'sydney',
      themeVersion: 1,
      initialSceneVersion: 1,
      savedAt: '2026-07-20T12:00:00.000Z',
      resources: { coins: 888, happyStars: 1, cleanliness: 90 },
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
        cleanliness: 90,
        completedFerrisWheelRides: 0,
        completedCoasterRides: 0,
        experiencedEventCount: 0,
        completedRepairs: 0,
        parkLevel: 1,
        freeBuildUnlocked: false,
      },
      visitors: [],
      statistics: {
        elapsedGameSeconds: 300,
        totalVisitors: 4,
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
        elapsedSeconds: 300,
        nextEventInSeconds: 30,
        nextEventSequence: 1,
        activeEvents: [],
        history: [],
        cooldowns: {},
      },
      maintenance: { elapsedSeconds: 300, faults: [] },
      decorations: [],
      facilitySkinSelections: {},
      completedZonePackIds: [],
      // Deliberately no `weather` field: this is the pre-weather (v4) shape.
    }
    await new Promise<void>((resolve, reject) => {
      const request = database
        .transaction('game-saves', 'readwrite')
        .objectStore('game-saves')
        .put({ slotId: 'park:sydney:autosave', save })
      request.onsuccess = () => resolve()
      request.onerror = () => reject(request.error)
    })
    database.close()
  })

  await page.reload()
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  await expect(page.getByRole('button', { name: '继续乐园' })).toBeVisible()
  await page.getByRole('button', { name: '继续乐园' }).click()

  // Loads normally with the old data intact.
  await expect(page.getByText('第一座游乐设施', { exact: true })).toBeVisible()
  await expect(page.getByText('🪙 888', { exact: true })).toBeVisible()

  const canvas = page.locator('canvas.game-canvas')
  await expect(canvas).toBeVisible()

  // Let the weather/environment render loop run a few frames so any
  // migration-related crash in WeatherSystem/EnvironmentRenderer would surface.
  await page.waitForTimeout(3_000)

  // Force an autosave so we can inspect what was actually persisted.
  await page.getByRole('button', { name: '保存游戏' }).click()
  await expect(page.getByText('游戏已保存。', { exact: true })).toBeVisible()

  const persistedWeather = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('sydney-junior-park-manager')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const records = await new Promise<Array<{ save: Record<string, unknown> }>>(
      (resolve, reject) => {
        const request = database.transaction('game-saves').objectStore('game-saves').getAll()
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      },
    )
    database.close()
    return records.find(({ save }) => save.themeId === 'sydney')?.save.weather
  })

  // migrateV4 defaults to sunny/calm/spring (seasonIndex 0) when no
  // `weather` field is present in the old save.
  expect(persistedWeather).toMatchObject({
    baseWeather: 'sunny',
    windLevel: 'calm',
    seasonIndex: 0,
  })

  expect(consoleErrors, `console errors: ${JSON.stringify(consoleErrors)}`).toEqual([])
  expect(pageErrors, `page errors: ${JSON.stringify(pageErrors)}`).toEqual([])
})
