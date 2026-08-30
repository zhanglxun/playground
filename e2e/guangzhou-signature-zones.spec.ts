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
  if (!box) throw new Error('无法读取广州场景画布')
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

test('广州岭南水乡区：放置装饰、成区铺装与设施皮肤自动接管', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  const guangzhouCard = page.getByRole('article', { name: '广州主题' })
  await expect(guangzhouCard.getByRole('heading', { name: '珠江岭南乐园' })).toBeVisible()
  const newPark = guangzhouCard.getByRole('button', { name: '新建乐园' })
  const continuePark = guangzhouCard.getByRole('button', { name: '继续乐园' })
  if (await newPark.isVisible()) await newPark.click()
  else await continuePark.click()

  const canvas = page.locator('canvas.game-canvas')
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page.getByRole('tab', { name: '装饰' }).click()
  await page.getByRole('button', { name: '岭南水乡区' }).click()
  await expect(page.getByRole('button', { name: /骑楼立面/ })).toBeVisible()

  await page.getByRole('button', { name: /青砖灰瓦花坛/ }).click()
  const first = await findOpenPoint(page, canvas)
  const points = [
    first,
    offsetGridPoint(first, 1, 0),
    offsetGridPoint(first, 0, 1),
    offsetGridPoint(first, 1, 1),
  ]
  for (const point of points) await placeAt(page, point)

  await expect(canvas).toHaveAttribute('data-formed-zones', /lingnan-water-town/)
})

test('广州醒狮童趣区：放置装饰后成区并自动接管起始旋转木马皮肤', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  const guangzhouCard = page.getByRole('article', { name: '广州主题' })
  const newPark = guangzhouCard.getByRole('button', { name: '新建乐园' })
  const continuePark = guangzhouCard.getByRole('button', { name: '继续乐园' })
  if (await newPark.isVisible()) await newPark.click()
  else await continuePark.click()

  const canvas = page.locator('canvas.game-canvas')
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page.getByRole('tab', { name: '装饰' }).click()
  await page.getByRole('button', { name: '醒狮童趣区' }).click()
  await expect(page.getByRole('button', { name: /醒狮头装饰/ })).toBeVisible()

  await page.getByRole('button', { name: /剪纸窗花挂饰/ }).click()
  const first = await findOpenPoint(page, canvas)
  const points = [
    first,
    offsetGridPoint(first, 1, 0),
    offsetGridPoint(first, 0, 1),
    offsetGridPoint(first, 1, 1),
  ]
  for (const point of points) await placeAt(page, point)

  await expect(canvas).toHaveAttribute('data-formed-zones', /lion-dance-playground/)
  await expect(canvas).toHaveAttribute('data-facility-skins', /lion-dance-carousel/)
})
