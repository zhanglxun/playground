import { expect, test } from '@playwright/test'

import { selectTheme } from './helpers/parkEntry'

import { CURRENT_GAME_SAVE_VERSION } from '../src/save/GameSave'

test('无损迁移 V2 悉尼存档到主题槽位并继续游玩', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  // 改版后选择页没有这个标题了；改用护照头部这个稳定标识
  await expect(page.getByLabel('世界主题护照')).toBeVisible()
  await page.evaluate(async () => {
    // 不传版本号：打开成应用已经建好的当前版本数据库（首屏加载时应用自己已经
    // open 过一次），直接往已存在的 game-saves store 里写旧版 V2 存档即可，
    // 不需要也不能再手动指定一个比当前数据库版本更低的数字。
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
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  await selectTheme(page, 'sydney')
  await expect(page.getByRole('button', { name: '继续上次游玩 →' })).toBeVisible()
  await page.getByRole('button', { name: '继续上次游玩 →' }).click()

  await expect(page.getByText('第一座游乐设施', { exact: true })).toBeVisible()
  await expect(page.getByText('🪙 777', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await expect(page.getByRole('button', { name: /欢乐旋转木马/ })).toBeEnabled()

  const storage = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('sydney-junior-park-manager')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const records = await new Promise<Array<{ slotId: string; save: Record<string, unknown> }>>(
      (resolve, reject) => {
        const request = database.transaction('game-saves').objectStore('game-saves').getAll()
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      },
    )
    const themed = records.find(({ save }) => save.themeId === 'sydney')
    database.close()
    return { legacyExists: records.some(({ slotId }) => slotId === 'autosave'), save: themed?.save }
  })

  expect(storage.legacyExists).toBe(false)
  expect(storage.save).toMatchObject({
    // 断言当前版本常量本身，而不是写死一个数字——`CURRENT_GAME_SAVE_VERSION`
    // 从 5 升到 6 时这条 spec 就是这么过期的。
    version: CURRENT_GAME_SAVE_VERSION,
    themeId: 'sydney',
    themeVersion: 1,
    initialSceneVersion: 1,
    resources: { coins: 777, happyStars: 1, cleanliness: 81 },
    statistics: { elapsedGameSeconds: 120, totalVisitors: 3 },
  })
})
