import { expect, test } from '@playwright/test'
import { enterAsGuest } from './helpers/parkEntry'

test('珊瑚秘湾使用标准建设入口、任务和存档', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await enterAsGuest(page)
  await expect(page.getByText('观赏与驾驶', { exact: true })).toHaveCount(0)
  await page.locator('button.world-card', { hasText: '珊瑚秘湾' }).click()
  await page.getByRole('button', { name: '＋ 新建档案' }).first().click()
  await expect(page.locator('canvas.game-canvas')).toBeVisible()
  await expect(page.getByRole('button', { name: '保存游戏', exact: true })).toBeVisible()
  await expect(page.getByText('珊瑚秘湾：浏览与驾驶指南')).toBeVisible()
  await expect(page.getByText(/在场景中按住右键驶向鼠标/)).toBeVisible()
  await page.getByRole('button', { name: '保存游戏', exact: true }).click()
  await page.getByRole('button', { name: '← 主题选择' }).click()
  await page.getByRole('button', { name: '继续上次游玩 →' }).click()
  await expect(page.locator('canvas.game-canvas')).toBeVisible()
  expect(errors).toEqual([])
})
