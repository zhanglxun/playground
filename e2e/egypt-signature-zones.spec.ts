import { expect, type Locator, type Page, test } from '@playwright/test'

interface PreviewPoint {
  screenX: number
  screenY: number
  gridX: number
  gridY: number
}

async function readPreview(page: Page, x: number, y: number): Promise<PreviewPoint | null> {
  await page.mouse.move(x, y)
  const text = await page.locator('.placement-status').textContent()
  const match = text?.match(/位置可用 · 网格 (\d+), (\d+)/)
  return match ? { screenX: x, screenY: y, gridX: Number(match[1]), gridY: Number(match[2]) } : null
}

async function findOpenPoint(page: Page, canvas: Locator): Promise<PreviewPoint> {
  const box = await canvas.boundingBox()
  if (!box) throw new Error('无法读取埃及场景画布')
  for (let y = box.y + 180; y < box.y + box.height - 80; y += 24) {
    for (let x = box.x + 120; x < box.x + box.width - 360; x += 24) {
      const point = await readPreview(page, x, y)
      if (point) return point
    }
  }
  throw new Error('未找到可用的装饰建造位置')
}

function offsetGridPoint(origin: PreviewPoint, dx: number, dy: number): PreviewPoint {
  return {
    screenX: origin.screenX + dx * 14.4,
    screenY: origin.screenY + dy * 9.2,
    gridX: origin.gridX + dx,
    gridY: origin.gridY + dy,
  }
}

async function placeAt(page: Page, point: PreviewPoint): Promise<void> {
  await page.mouse.click(point.screenX, point.screenY)
  await expect(page.getByText('装饰放置成功！')).toBeVisible()
}

test('埃及古埃及探险区：放置装饰、成区铺装与设施皮肤自动接管', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  const egyptCard = page.getByRole('article', { name: '埃及主题' })
  await expect(egyptCard.getByRole('heading', { name: '金字塔绿洲乐园' })).toBeVisible()
  const newPark = egyptCard.getByRole('button', { name: '新建乐园' })
  const continuePark = egyptCard.getByRole('button', { name: '继续乐园' })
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
  const first = await findOpenPoint(page, canvas)
  const points = [
    first,
    offsetGridPoint(first, 1, 0),
    offsetGridPoint(first, 0, 1),
    offsetGridPoint(first, 1, 1),
  ]
  for (const point of points) await placeAt(page, point)

  await expect(canvas).toHaveAttribute('data-formed-zones', /pyramid-exploration/)
  await expect(canvas).toHaveAttribute(
    'data-decoration-count',
    String(initialDecorations + points.length),
  )
})

test('埃及集市绿洲区：放置装饰后成区并自动接管起始旋转木马皮肤', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  const egyptCard = page.getByRole('article', { name: '埃及主题' })
  const newPark = egyptCard.getByRole('button', { name: '新建乐园' })
  const continuePark = egyptCard.getByRole('button', { name: '继续乐园' })
  if (await newPark.isVisible()) await newPark.click()
  else await continuePark.click()

  const canvas = page.locator('canvas.game-canvas')
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page.getByRole('tab', { name: '装饰' }).click()
  await page.getByRole('button', { name: '集市绿洲区' }).click()
  await expect(page.getByRole('button', { name: /帐篷集市摊位/ })).toBeVisible()

  await page.getByRole('button', { name: /陶罐堆叠/ }).click()
  const first = await findOpenPoint(page, canvas)
  const points = [
    first,
    offsetGridPoint(first, 1, 0),
    offsetGridPoint(first, 0, 1),
    offsetGridPoint(first, 1, 1),
  ]
  for (const point of points) await placeAt(page, point)

  await expect(canvas).toHaveAttribute('data-formed-zones', /market-oasis/)
  await expect(canvas).toHaveAttribute('data-facility-skins', /market-carousel/)
})
