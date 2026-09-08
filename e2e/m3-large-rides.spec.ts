import { expect, test } from '@playwright/test'

test('migrates an M2 save and exposes a buildable ferris wheel', async ({ page }) => {
  test.setTimeout(75_000)
  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  // 改版后选择页没有这个标题了；改用护照头部这个稳定标识
  await expect(page.getByLabel('世界主题护照')).toBeVisible()
  await page.evaluate(async () => {
    // 不传版本号：打开成应用已经建好的当前版本数据库，见 v2-v3-migration.spec.ts 的说明。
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
    const completedMissionIds = [
      'tutorial-1',
      'tutorial-2',
      'tutorial-3',
      'tutorial-4',
      'tutorial-5',
      'tutorial-6',
    ]
    const save = {
      version: 1,
      savedAt: new Date().toISOString(),
      resources: { coins: 2000, happyStars: 4, cleanliness: 85 },
      facilities: [],
      roads: [{ coordinate: { x: 24, y: 44 }, visitorCount: 0 }],
      missions: {
        currentMission: null,
        completedMissionIds,
        happyStars: 4,
        unlockedFacilityIds: ['carousel', 'bench', 'ice-cream-shop', 'toilet', 'trash-bin'],
        completedCarouselRides: 5,
        completedRests: 3,
        completedIceCreamSales: 5,
        cleanliness: 85,
      },
      visitors: [],
      statistics: {
        elapsedGameSeconds: 600,
        totalVisitors: 20,
        completedRides: 5,
        totalRevenue: 40,
      },
    }
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction('game-saves', 'readwrite')
      transaction.objectStore('game-saves').clear()
      const request = transaction.objectStore('game-saves').put({ slotId: 'autosave', save })
      request.onsuccess = () => resolve()
      request.onerror = () => reject(request.error)
    })
    database.close()
  })
  await page.reload()
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  await page.getByRole('button', { name: '继续上次游玩 →' }).click()

  await expect(page.getByText('点亮海港天际线', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '🔨 建造' }).click()
  const ferrisWheel = page.getByRole('button', { name: /悉尼港摩天轮/ })
  await expect(ferrisWheel).toBeEnabled()
  await expect(page.getByRole('button', { name: /海港冲浪过山车/ })).toBeDisabled()

  await ferrisWheel.click()
  await page.mouse.click(720, 360)
  await expect(
    page.getByText('建造成功！继续移动鼠标可以连续建造。', { exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: '取消' }).click()
  await page.getByRole('button', { name: '收起建造菜单' }).click()

  await page.mouse.click(720, 360)
  await expect(page.getByRole('button', { name: '🎥 跟随视角' })).toBeVisible()
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await expect(page.getByRole('button', { name: '🎥 跟随视角' })).toBeHidden()
  await expect(page.getByRole('button', { name: '收起建造菜单' })).toBeVisible()
  await page.getByRole('button', { name: '收起建造菜单' }).click()
  await page.mouse.click(720, 360)
  await expect(page.getByRole('button', { name: '🎥 跟随视角' })).toBeVisible()
  await page.getByRole('button', { name: '🎥 跟随视角' }).click()
  await expect(page.getByRole('button', { name: '🛑 退出跟随' })).toBeVisible()
  await page.getByRole('button', { name: '回到公园中心' }).click()
  await expect(page.getByRole('button', { name: '🎥 跟随视角' })).toBeVisible()

  await page.getByRole('button', { name: '使用摩天轮彩虹夜光' }).click()
  await expect(page.getByText('已使用摩天轮彩虹夜光，夜间更明亮。', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '恢复原版外观' }).click()
  await expect(page.getByText('已恢复设施原版外观。', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '使用摩天轮彩虹夜光' }).click()
  await page.getByRole('button', { name: '保存游戏' }).click()

  const stored = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('sydney-junior-park-manager')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    return new Promise<{ version: number; definitionIds: string[]; skins: string[] }>(
      (resolve, reject) => {
        const request = database.transaction('game-saves').objectStore('game-saves').getAll()
        request.onsuccess = () => {
          const record = request.result.find(({ save }) => save?.themeId === 'sydney')
          resolve({
            version: record.save.version,
            skins: Object.values(record.save.facilitySkinSelections),
            definitionIds: record.save.facilities.map(
              (item: { definitionId: string }) => item.definitionId,
            ),
          })
        }
        request.onerror = () => reject(request.error)
      },
    )
  })
  expect(stored.version).toBe(6)
  expect(stored.definitionIds).toContain('ferris-wheel')
  expect(stored.skins).toContain('carnival-rainbow-wheel')
})
