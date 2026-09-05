import { expect, test } from '@playwright/test'

import { backToThemeSelection, createPark, enterAsGuest, selectTheme } from './helpers/parkEntry'

test('同一主题可创建、改名和删除多个独立乐园', async ({ page }) => {
  test.setTimeout(75_000)
  // ⚠ 改版后「＋ 新建档案」**不在侧栏项里**：侧栏只负责选中主题，新建按钮在右侧英雄区。
  // 所以这里是"先在侧栏选中，再点页面级按钮"两步，不能像旧版那样在卡片里找按钮。
  await enterAsGuest(page)

  for (let index = 0; index < 2; index += 1) {
    await createPark(page, 'sydney')
    await page.getByRole('button', { name: '保存游戏' }).click()
    await backToThemeSelection(page)
  }

  await selectTheme(page, 'sydney')
  await expect(page.locator('.archive-data-row')).toHaveCount(2)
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

  // ⚠ 档案行的结构与默认命名都变了：旧版是 `.save-slot-item` + 「新乐园 1/2」，
  // 现在是 `.archive-data-row`，默认名由 `createDefaultSaveSlotName()` 生成
  // （`sydney` + 月日）。所以这里按行序号定位，不再依赖写死的名字。
  const rows = page.locator('.archive-data-row')
  const second = rows.nth(1)
  await second.locator('.save-slot-more > summary').click()
  await second.getByRole('button', { name: '重命名' }).click()
  await page.getByRole('dialog', { name: '重命名乐园' }).getByLabel('乐园名称').fill('悉尼海港二号')
  await page.getByRole('button', { name: '保存名称' }).click()
  await expect(page.getByText('悉尼海港二号', { exact: true })).toBeVisible()

  // 删掉没改过名的那个，留下「悉尼海港二号」
  const target = rows.filter({ hasNotText: '悉尼海港二号' }).first()
  await target.locator('.save-slot-more > summary').click()
  page.once('dialog', async (dialog) => dialog.accept())
  await target.getByRole('button', { name: '删除乐园' }).click()
  await expect(rows).toHaveCount(1)
  await expect(page.getByText('悉尼海港二号', { exact: true })).toBeVisible()
})
