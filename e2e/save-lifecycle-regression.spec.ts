import { expect, test, type Page } from '@playwright/test'

import { selectTheme } from './helpers/parkEntry'

interface StoredParkState {
  localRevision: number
  coins: number
  saveCount: number
}

async function readSydneyPark(page: Page): Promise<StoredParkState> {
  return page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('sydney-junior-park-manager')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const slots = await new Promise<
      Array<{ ownerScope: string; id: string; themeId: string; localRevision?: number }>
    >((resolve, reject) => {
      const request = database.transaction('save-slots').objectStore('save-slots').getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const slot = slots.find(({ themeId }) => themeId === 'sydney')
    if (!slot) throw new Error('找不到悉尼乐园槽位')
    const storageKey = `park-slot:${encodeURIComponent(slot.ownerScope)}:${slot.id}`
    const saves = await new Promise<
      Array<{ slotId: string; save: { resources: { coins: number } } }>
    >((resolve, reject) => {
      const request = database.transaction('game-saves').objectStore('game-saves').getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const save = saves.find(({ slotId }) => slotId === storageKey)
    if (!save) throw new Error('找不到悉尼乐园存档')
    return {
      localRevision: slot.localRevision ?? 0,
      coins: save.save.resources.coins,
      saveCount: saves.filter(({ slotId }) => slotId === storageKey).length,
    }
  })
}

test('快速返回档案列表只保存一次，并可立即重新进入退出', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  await selectTheme(page, 'sydney')
  const sydneyOverview = page.getByRole('region', { name: '海港小小乐园概览' })
  await sydneyOverview.getByRole('button', { name: '＋ 新建档案' }).first().click()

  const exit = page.getByRole('button', { name: '← 主题选择' })
  await expect(exit).toBeEnabled()
  await page.getByRole('button', { name: '保存游戏' }).click()
  const beforeExit = await readSydneyPark(page)

  await exit.click()
  await expect(sydneyOverview).toBeVisible()
  const afterExit = await readSydneyPark(page)
  expect(afterExit.localRevision - beforeExit.localRevision).toBeLessThanOrEqual(1)
  expect(afterExit.saveCount).toBe(1)
  expect(afterExit.coins).toBeGreaterThan(0)

  await sydneyOverview.getByRole('button', { name: '继续', exact: true }).click()
  await expect(exit).toBeEnabled()
  await exit.click()
  await expect(sydneyOverview).toBeVisible()
  expect((await readSydneyPark(page)).coins).toBeGreaterThan(0)
})

test('冲突档案在解决前不能继续进入', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  await selectTheme(page, 'sydney')
  const sydneyOverview = page.getByRole('region', { name: '海港小小乐园概览' })
  await sydneyOverview.getByRole('button', { name: '＋ 新建档案' }).first().click()
  const exit = page.getByRole('button', { name: '← 主题选择' })
  await expect(exit).toBeEnabled()
  await page.getByRole('button', { name: '保存游戏' }).click()
  await exit.click()
  await expect(sydneyOverview).toBeVisible()

  await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('sydney-junior-park-manager')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction('save-slots', 'readwrite')
      const store = transaction.objectStore('save-slots')
      const request = store.getAll()
      request.onsuccess = () => {
        const slot = request.result.find(({ themeId }) => themeId === 'sydney')
        if (!slot) throw new Error('找不到悉尼乐园槽位')
        store.put({ ...slot, syncState: 'conflict' })
      }
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
    })
  })
  await page.reload()
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  await selectTheme(page, 'sydney')

  await expect(page.getByText('检测到存档冲突：')).toBeVisible()
  await expect(
    page
      .getByRole('region', { name: '海港小小乐园概览' })
      .getByRole('button', { name: '继续', exact: true }),
  ).toBeDisabled()
})
