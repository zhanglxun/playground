import { expect, type Page, test } from '@playwright/test'

import { enterAsGuest, selectTheme } from './helpers/parkEntry'
import { findOpenBlock, enableContinuousBuild } from './helpers/gridPointer'

async function placeAt(page: Page, point: PreviewPoint): Promise<void> {
  await page.mouse.click(point.screenX, point.screenY)
  await expect(page.getByText('装饰放置成功！')).toBeVisible()
}

test('广州岭南水乡区：放置装饰、成区铺装与设施皮肤自动接管', async ({ page }) => {
  test.setTimeout(120_000)
  await enterAsGuest(page)
  // 侧栏只负责选中主题；「＋ 新建档案」「继续上次游玩」都在右侧英雄区，
  // 旧版那种在卡片里找按钮的写法在改版后必然找不到。
  await selectTheme(page, 'guangzhou')
  const newPark = page.getByRole('button', { name: '＋ 新建档案' }).first()
  const continuePark = page.getByRole('button', { name: '继续上次游玩 →' })
  if (await newPark.isVisible()) await newPark.click()
  else await continuePark.click()

  const canvas = page.locator('canvas.game-canvas')
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page.getByRole('tab', { name: '装饰' }).click()
  await page.getByRole('button', { name: '岭南水乡区' }).click()
  await expect(page.getByRole('button', { name: /骑楼立面/ })).toBeVisible()

  await page.getByRole('button', { name: /青砖灰瓦花坛/ }).click()
  // 屏幕坐标由**运行时实测的基向量**推出来，不再用写死的每格像素数（见 gridPointer.ts）
  const points = await findOpenBlock(page, canvas)
  await enableContinuousBuild(page)
  for (const point of points) await placeAt(page, point)

  await expect(canvas).toHaveAttribute('data-formed-zones', /lingnan-water-town/)
})

test('广州醒狮童趣区：放置装饰后成区并自动接管起始旋转木马皮肤', async ({ page }) => {
  test.setTimeout(120_000)
  await enterAsGuest(page)
  // 侧栏只负责选中主题；「＋ 新建档案」「继续上次游玩」都在右侧英雄区，
  // 旧版那种在卡片里找按钮的写法在改版后必然找不到。
  await selectTheme(page, 'guangzhou')
  const newPark = page.getByRole('button', { name: '＋ 新建档案' }).first()
  const continuePark = page.getByRole('button', { name: '继续上次游玩 →' })
  if (await newPark.isVisible()) await newPark.click()
  else await continuePark.click()

  const canvas = page.locator('canvas.game-canvas')
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page.getByRole('tab', { name: '装饰' }).click()
  await page.getByRole('button', { name: '醒狮童趣区' }).click()
  await expect(page.getByRole('button', { name: /醒狮头装饰/ })).toBeVisible()

  await page.getByRole('button', { name: /剪纸窗花挂饰/ }).click()
  // 屏幕坐标由**运行时实测的基向量**推出来，不再用写死的每格像素数（见 gridPointer.ts）
  const points = await findOpenBlock(page, canvas)
  await enableContinuousBuild(page)
  for (const point of points) await placeAt(page, point)

  await expect(canvas).toHaveAttribute('data-formed-zones', /lion-dance-playground/)
  await expect(canvas).toHaveAttribute('data-facility-skins', /lion-dance-carousel/)
})
