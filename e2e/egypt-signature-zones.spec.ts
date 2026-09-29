import { expect, type Page, test } from '@playwright/test'

import { enterAsGuest, selectTheme } from './helpers/parkEntry'
import { findOpenBlock, enableContinuousBuild } from './helpers/gridPointer'

async function placeAt(page: Page, point: PreviewPoint): Promise<void> {
  await page.mouse.click(point.screenX, point.screenY)
  await expect(page.getByText('装饰放置成功！')).toBeVisible()
}

test('埃及古埃及探险区：放置装饰、成区铺装与设施皮肤自动接管', async ({ page }) => {
  test.setTimeout(120_000)
  await enterAsGuest(page)
  // 侧栏只负责选中主题；「＋ 新建档案」「继续上次游玩」都在右侧英雄区，
  // 旧版那种在卡片里找按钮的写法在改版后必然找不到。
  await selectTheme(page, 'egypt')
  const newPark = page.getByRole('button', { name: '＋ 新建档案' }).first()
  const continuePark = page.getByRole('button', { name: '继续上次游玩 →' })
  if (await newPark.isVisible()) await newPark.click()
  else await continuePark.click()

  const canvas = page.locator('canvas.game-canvas')
  await expect(page.getByText('欢迎来到金字塔绿洲', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page.getByRole('tab', { name: '装饰' }).click()
  await page.getByRole('button', { name: '古埃及探险区' }).click()
  await expect(page.getByRole('button', { name: /方尖碑/ })).toBeVisible()

  // 乐园自带一批开局装饰，所以断言的是增量而不是总数。
  const initialDecorations = Number(await canvas.getAttribute('data-decoration-count'))
  await page.getByRole('button', { name: /骆驼雕塑/ }).click()
  // 屏幕坐标由**运行时实测的基向量**推出来，不再用写死的每格像素数（见 gridPointer.ts）
  const points = await findOpenBlock(page, canvas)
  await enableContinuousBuild(page)
  for (const point of points) await placeAt(page, point)

  await expect(canvas).toHaveAttribute('data-formed-zones', /pyramid-exploration/)
  await expect(canvas).toHaveAttribute(
    'data-decoration-count',
    String(initialDecorations + points.length),
  )
})

test('埃及集市绿洲区：放置装饰后成区并自动接管起始旋转木马皮肤', async ({ page }) => {
  test.setTimeout(120_000)
  await enterAsGuest(page)
  // 侧栏只负责选中主题；「＋ 新建档案」「继续上次游玩」都在右侧英雄区，
  // 旧版那种在卡片里找按钮的写法在改版后必然找不到。
  await selectTheme(page, 'egypt')
  const newPark = page.getByRole('button', { name: '＋ 新建档案' }).first()
  const continuePark = page.getByRole('button', { name: '继续上次游玩 →' })
  if (await newPark.isVisible()) await newPark.click()
  else await continuePark.click()

  const canvas = page.locator('canvas.game-canvas')
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page.getByRole('tab', { name: '装饰' }).click()
  await page.getByRole('button', { name: '集市绿洲区' }).click()
  await expect(page.getByRole('button', { name: /帐篷集市摊位/ })).toBeVisible()

  await page.getByRole('button', { name: /陶罐堆叠/ }).click()
  // 屏幕坐标由**运行时实测的基向量**推出来，不再用写死的每格像素数（见 gridPointer.ts）
  const points = await findOpenBlock(page, canvas)
  await enableContinuousBuild(page)
  for (const point of points) await placeAt(page, point)

  await expect(canvas).toHaveAttribute('data-formed-zones', /market-oasis/)
  await expect(canvas).toHaveAttribute('data-facility-skins', /market-carousel/)
})
