import { expect, type Page, test } from '@playwright/test'

import { closeBuildMenu, enterAsGuest, selectTheme } from './helpers/parkEntry'
import { findOpenBlock, enableContinuousBuild } from './helpers/gridPointer'

async function placeAt(page: Page, point: PreviewPoint): Promise<void> {
  await page.mouse.click(point.screenX, point.screenY)
  await expect(page.getByText('装饰放置成功！')).toBeVisible()
}

test('悉尼海港海洋区：放置装饰、成区铺装与拆除失效', async ({ page }) => {
  test.setTimeout(120_000)
  await enterAsGuest(page)
  // 侧栏只负责选中主题；「＋ 新建档案」「继续上次游玩」都在右侧英雄区，
  // 旧版那种在卡片里找按钮的写法在改版后必然找不到。
  await selectTheme(page, 'sydney')
  const newPark = page.getByRole('button', { name: '＋ 新建档案' }).first()
  const continuePark = page.getByRole('button', { name: '继续上次游玩 →' })
  if (await newPark.isVisible()) await newPark.click()
  else await continuePark.click()

  const canvas = page.locator('canvas.game-canvas')
  await expect(page.getByText('欢迎来到悉尼港', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page.getByRole('tab', { name: '装饰' }).click()
  await page.getByRole('button', { name: '海港海洋区' }).click()
  await expect(page.getByRole('button', { name: /迷你灯塔/ })).toBeVisible()

  await page.getByRole('button', { name: /贝壳长椅/ }).click()
  // 屏幕坐标由**运行时实测的基向量**推出来，不再用写死的每格像素数（见 gridPointer.ts）
  const points = await findOpenBlock(page, canvas)
  const first = points[0]!
  await enableContinuousBuild(page)
  for (const point of points) await placeAt(page, point)

  await expect(canvas).toHaveAttribute('data-formed-zones', /harbour-ocean/)
  await expect(canvas).toHaveAttribute('data-decoration-count', String(points.length))

  await page.keyboard.press('Escape')
  await closeBuildMenu(page)
  const demolishButton = page.getByRole('button', { name: '拆除装饰' })
  const offsets = [
    [0, 0],
    [3.6, 2.3],
    [-3.6, 2.3],
    [3.6, -2.3],
    [-3.6, -2.3],
    [7.2, 4.6],
    [-7.2, 4.6],
  ]
  for (const [dx, dy] of offsets) {
    await page.mouse.click(first.screenX + dx, first.screenY + dy)
    if (await demolishButton.isVisible()) break
  }
  await expect(demolishButton).toBeVisible()
  await page.getByRole('button', { name: '拆除装饰' }).click()
  await expect(canvas).not.toHaveAttribute('data-formed-zones', /harbour-ocean/)
})

test('悉尼澳洲丛林区：放置装饰后与海港区各自独立成区', async ({ page }) => {
  test.setTimeout(120_000)
  await enterAsGuest(page)
  // 侧栏只负责选中主题；「＋ 新建档案」「继续上次游玩」都在右侧英雄区，
  // 旧版那种在卡片里找按钮的写法在改版后必然找不到。
  await selectTheme(page, 'sydney')
  const newPark = page.getByRole('button', { name: '＋ 新建档案' }).first()
  const continuePark = page.getByRole('button', { name: '继续上次游玩 →' })
  if (await newPark.isVisible()) await newPark.click()
  else await continuePark.click()

  const canvas = page.locator('canvas.game-canvas')
  await expect(page.getByText('欢迎来到悉尼港', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page.getByRole('tab', { name: '装饰' }).click()
  await page.getByRole('button', { name: '澳洲丛林区' }).click()
  await expect(page.getByRole('button', { name: /考拉抱树雕塑/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /迷你灯塔/ })).toBeHidden()

  await page.getByRole('button', { name: /桉树丛/ }).click()
  // 屏幕坐标由**运行时实测的基向量**推出来，不再用写死的每格像素数（见 gridPointer.ts）
  const points = await findOpenBlock(page, canvas)
  await enableContinuousBuild(page)
  for (const point of points) await placeAt(page, point)

  await expect(canvas).toHaveAttribute('data-formed-zones', /australian-bush/)
  await expect(canvas).not.toHaveAttribute('data-formed-zones', /harbour-ocean/)
})
