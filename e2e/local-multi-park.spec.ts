import { expect, test } from '@playwright/test'

test('同一主题可创建、改名和删除多个独立乐园', async ({ page }) => {
  test.setTimeout(75_000)
  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  const sydneyCard = page.getByRole('article', { name: '悉尼主题' })

  await sydneyCard.getByRole('button', { name: '新建乐园' }).click()
  await page.getByRole('button', { name: '保存游戏' }).click()
  await page.getByRole('button', { name: '← 主题选择' }).click()

  await sydneyCard.getByRole('button', { name: '新建乐园' }).click()
  await page.getByRole('button', { name: '保存游戏' }).click()
  await page.getByRole('button', { name: '← 主题选择' }).click()

  const slotItems = sydneyCard.locator('.save-slot-item')
  await expect(slotItems).toHaveCount(2)
  const identities = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('sydney-junior-park-manager')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    return new Promise<string[]>((resolve, reject) => {
      const request = database.transaction('save-slots').objectStore('save-slots').getAll()
      request.onsuccess = () =>
        resolve(
          request.result
            .filter(({ themeId }) => themeId === 'sydney')
            .map(({ id }) => id as string),
        )
      request.onerror = () => reject(request.error)
    })
  })
  expect(new Set(identities).size).toBe(2)

  const second = slotItems.filter({ hasText: '新乐园 2' })
  await second.getByRole('button', { name: '乐园操作：新乐园 2' }).click()
  await second.getByRole('button', { name: '重命名' }).click()
  await page.getByRole('dialog', { name: '重命名乐园' }).getByLabel('乐园名称').fill('悉尼海港二号')
  await page.getByRole('button', { name: '保存名称' }).click()
  await expect(sydneyCard.getByText('悉尼海港二号', { exact: true })).toBeVisible()

  const first = slotItems.filter({ hasText: '新乐园 1' })
  await first.getByRole('button', { name: '乐园操作：新乐园 1' }).click()
  page.once('dialog', async (dialog) => dialog.accept())
  await first.getByRole('button', { name: '删除乐园' }).click()
  await expect(slotItems).toHaveCount(1)
  await expect(sydneyCard.getByText('悉尼海港二号', { exact: true })).toBeVisible()
})
