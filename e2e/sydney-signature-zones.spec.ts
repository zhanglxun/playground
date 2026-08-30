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

async function findOpenPoint(
  page: Page,
  canvas: Locator,
  avoid?: PreviewPoint,
): Promise<PreviewPoint> {
  const box = await canvas.boundingBox()
  if (!box) throw new Error('无法读取悉尼场景画布')
  for (let y = box.y + 180; y < box.y + box.height - 80; y += 24) {
    for (let x = box.x + 120; x < box.x + box.width - 360; x += 24) {
      const point = await readPreview(page, x, y)
      if (!point) continue
      if (
        avoid &&
        Math.max(Math.abs(point.gridX - avoid.gridX), Math.abs(point.gridY - avoid.gridY)) <= 6
      )
        continue
      return point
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

test('悉尼海港海洋区：放置装饰、成区铺装与拆除失效', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  const sydneyCard = page.getByRole('article', { name: '悉尼主题' })
  await expect(sydneyCard.getByRole('heading', { name: '海港小小乐园' })).toBeVisible()
  const newPark = sydneyCard.getByRole('button', { name: '新建乐园' })
  const continuePark = sydneyCard.getByRole('button', { name: '继续乐园' })
  if (await newPark.isVisible()) await newPark.click()
  else await continuePark.click()

  const canvas = page.locator('canvas.game-canvas')
  await expect(page.getByText('欢迎来到悉尼港', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page.getByRole('tab', { name: '装饰' }).click()
  await page.getByRole('button', { name: '海港海洋区' }).click()
  await expect(page.getByRole('button', { name: /迷你灯塔/ })).toBeVisible()

  await page.getByRole('button', { name: /贝壳长椅/ }).click()
  const first = await findOpenPoint(page, canvas)
  const points = [
    first,
    offsetGridPoint(first, 1, 0),
    offsetGridPoint(first, 0, 1),
    offsetGridPoint(first, 1, 1),
  ]
  for (const point of points) await placeAt(page, point)

  await expect(canvas).toHaveAttribute('data-formed-zones', /harbour-ocean/)
  await expect(canvas).toHaveAttribute('data-decoration-count', String(points.length))

  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '收起建造菜单' }).click()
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
  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  const sydneyCard = page.getByRole('article', { name: '悉尼主题' })
  const newPark = sydneyCard.getByRole('button', { name: '新建乐园' })
  const continuePark = sydneyCard.getByRole('button', { name: '继续乐园' })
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
  const first = await findOpenPoint(page, canvas)
  const points = [
    first,
    offsetGridPoint(first, 1, 0),
    offsetGridPoint(first, 0, 1),
    offsetGridPoint(first, 1, 1),
  ]
  for (const point of points) await placeAt(page, point)

  await expect(canvas).toHaveAttribute('data-formed-zones', /australian-bush/)
  await expect(canvas).not.toHaveAttribute('data-formed-zones', /harbour-ocean/)
})
