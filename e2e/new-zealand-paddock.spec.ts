import { expect, type Page, test } from '@playwright/test'

interface GridScreenPoint {
  gridX: number
  gridY: number
  screenX: number
  screenY: number
}

// New Zealand uses the same fixed isometric opening camera on every fresh park.
// These two basis vectors are measured from the live placement preview rather
// than guessed from the canvas size: +gridX = (+11.54,+6.15) screen pixels,
// +gridY = (-9.61,+6.54). The base cell sits in the large empty South Island
// pasture north of the starter park.
const PADDOCK_BASE: GridScreenPoint = {
  gridX: 34,
  gridY: 162,
  screenX: 724.97,
  screenY: 134.97,
}

function gridToScreen(gridX: number, gridY: number): GridScreenPoint {
  const dx = gridX - PADDOCK_BASE.gridX
  const dy = gridY - PADDOCK_BASE.gridY
  return {
    gridX,
    gridY,
    screenX: PADDOCK_BASE.screenX + dx * 11.54 - dy * 9.61,
    screenY: PADDOCK_BASE.screenY + dx * 6.15 + dy * 6.54,
  }
}

async function placeFence(page: Page, point: GridScreenPoint): Promise<void> {
  await page.mouse.move(point.screenX, point.screenY)
  await expect(page.locator('.placement-status')).toHaveText(
    `位置可用 · 网格 ${point.gridX}, ${point.gridY}`,
  )
  await page.mouse.click(point.screenX, point.screenY)
  await expect(
    page.getByText('装饰放置成功！').or(page.getByText(/每日任务完成|任务完成/)),
  ).toBeVisible()
}

test('新西兰：围栏闭合后牛羊入住牧场并登记种群', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  const card = page.getByRole('article', { name: '新西兰主题' })
  await card.getByRole('button', { name: '＋ 新建乐园' }).click()

  const skip = page.getByRole('button', { name: '跳过教程' })
  await skip.click()
  await page.getByRole('button', { name: '确定跳过？直接自由建造' }).click()
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page.getByRole('tab', { name: '装饰' }).click()
  await page.getByRole('button', { name: '田园牧场区' }).click()
  await page.getByRole('button', { name: /木栅栏/ }).click()

  const ring: GridScreenPoint[] = []
  for (let x = 34; x <= 38; x += 1) ring.push(gridToScreen(x, 162), gridToScreen(x, 166))
  for (let y = 163; y <= 165; y += 1) ring.push(gridToScreen(34, y), gridToScreen(38, y))

  const canvas = page.locator('canvas.game-canvas')
  await expect(canvas).toHaveAttribute('data-paddock-ready', 'false')
  for (const point of ring) await placeFence(page, point)

  await expect(canvas).toHaveAttribute('data-paddock-ready', 'true')
  await expect(canvas).toHaveAttribute('data-animal-populations', /merino-sheep:6/)
  await expect(canvas).toHaveAttribute('data-animal-populations', /dairy-cow:3/)
})
