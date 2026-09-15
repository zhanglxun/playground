import { expect, test } from '@playwright/test'
import { enterAsGuest } from './helpers/parkEntry'

test('珊瑚秘湾直接进入观赏，切换天气、退出驾驶和返回不创建档案', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await enterAsGuest(page)
  const archivesBefore = await page.locator('.archive-data-row').count()
  for (let visit = 0; visit < 2; visit += 1) {
    await page.getByRole('button', { name: /珊瑚秘湾/ }).click()
    await expect(page.getByRole('main', { name: '珊瑚秘湾观赏驾驶' })).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(page.getByRole('button', { name: '保存游戏', exact: true })).toHaveCount(0)
    await page.getByLabel('天气', { exact: true }).selectOption('rain')
    await page.getByLabel('时段', { exact: true }).selectOption('0')
    await page.getByRole('button', { name: '退出驾驶', exact: true }).click()
    await expect(page.getByRole('button', { name: '开始驾驶', exact: true })).toBeVisible()
    await page.getByRole('button', { name: '返回场景列表' }).click()
    await expect(page.locator('.archive-data-row')).toHaveCount(archivesBefore)
  }
  expect(errors).toEqual([])
})
