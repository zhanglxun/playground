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
  if (!box) throw new Error('无法读取巴黎场景画布')
  for (let y = box.y + 180; y < box.y + box.height - 80; y += 24) {
    for (let x = box.x + 120; x < box.x + box.width - 360; x += 24) {
      const point = await readPreview(page, x, y)
      if (point && Math.max(Math.abs(point.gridX - 18), Math.abs(point.gridY - 39)) > 10)
        return point
    }
  }
  throw new Error('未找到可用的装饰建造位置')
}

async function findGridPoint(
  page: Page,
  around: PreviewPoint,
  gridX: number,
  gridY: number,
): Promise<PreviewPoint> {
  for (let radius = 18; radius <= 72; radius += 18) {
    for (let y = around.screenY - radius; y <= around.screenY + radius; y += 3) {
      for (let x = around.screenX - radius; x <= around.screenX + radius; x += 3) {
        const point = await readPreview(page, x, y)
        if (point?.gridX === gridX && point.gridY === gridY) return point
      }
    }
  }
  throw new Error(`未找到网格 ${gridX}, ${gridY} 的屏幕位置`)
}

async function projectGridPoint(
  page: Page,
  origin: PreviewPoint,
  xStep: PreviewPoint,
  yStep: PreviewPoint,
  gridX: number,
  gridY: number,
): Promise<PreviewPoint> {
  const dx = gridX - origin.gridX
  const dy = gridY - origin.gridY
  const projectedX =
    origin.screenX + dx * (xStep.screenX - origin.screenX) + dy * (yStep.screenX - origin.screenX)
  const projectedY =
    origin.screenY + dx * (xStep.screenY - origin.screenY) + dy * (yStep.screenY - origin.screenY)
  for (let offsetY = -18; offsetY <= 18; offsetY += 3) {
    for (let offsetX = -18; offsetX <= 18; offsetX += 3) {
      const point = await readPreview(page, projectedX + offsetX, projectedY + offsetY)
      if (point?.gridX === gridX && point.gridY === gridY) return point
    }
  }
  throw new Error(`无法投影到网格 ${gridX}, ${gridY}`)
}

async function placeAt(page: Page, point: PreviewPoint): Promise<void> {
  await page.mouse.click(point.screenX, point.screenY)
  await expect(page.getByText('装饰放置成功！')).toBeVisible()
}

test('巴黎主题完成艺术花园、拆除、铺装与 V4 存档恢复闭环', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  const parisCard = page.getByRole('article', { name: '巴黎主题' })
  await expect(parisCard.getByRole('heading', { name: '塞纳河艺术乐园' })).toBeVisible()
  const newPark = parisCard.getByRole('button', { name: '新建乐园' })
  const continuePark = parisCard.getByRole('button', { name: '继续乐园' })
  if (await newPark.isVisible()) await newPark.click()
  else await continuePark.click()

  const canvas = page.locator('canvas.game-canvas')
  await expect(page.getByText('第一眼卢浮宫', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page.getByRole('tab', { name: '装饰' }).click()
  await page.getByRole('button', { name: '艺术花园' }).click()
  await expect(page.getByRole('button', { name: /艺术喷泉/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /绿色旧书箱/ })).toBeHidden()

  await page.getByRole('button', { name: /画家画架/ }).click()
  const first = await findOpenPoint(page, canvas)
  const xStep = await findGridPoint(page, first, first.gridX + 1, first.gridY)
  const yStep = await findGridPoint(page, first, first.gridX, first.gridY + 1)
  const points = [
    first,
    xStep,
    yStep,
    await projectGridPoint(page, first, xStep, yStep, first.gridX + 1, first.gridY + 1),
  ]
  for (const point of points) await placeAt(page, point)

  await expect(canvas).toHaveAttribute('data-formed-zones', /art-garden/)
  await expect(canvas).toHaveAttribute('data-facility-skins', /art-carousel/)

  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '收起建造菜单' }).click()
  for (const point of points) {
    await page.mouse.click(point.screenX, point.screenY)
    if (await page.getByRole('button', { name: '拆除装饰' }).isVisible()) break
  }
  await page.getByRole('button', { name: '拆除装饰' }).click()
  await expect(canvas).not.toHaveAttribute('data-formed-zones', /art-garden/)

  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page.getByRole('tab', { name: '装饰' }).click()
  await page.getByRole('button', { name: '艺术花园' }).click()
  await page.getByRole('button', { name: /艺术喷泉/ }).click()
  const fountain = await projectGridPoint(page, first, xStep, yStep, first.gridX + 2, first.gridY)
  await placeAt(page, fountain)
  await page.getByRole('button', { name: /法式花坛/ }).click()
  const flowerbed = await findOpenPoint(page, canvas)
  await placeAt(page, flowerbed)

  await expect(canvas).toHaveAttribute('data-formed-zones', /art-garden/)
  await page.getByRole('button', { name: '保存游戏' }).click()
  await expect(page.getByText('游戏已保存。')).toBeVisible()

  const decorationCount = Number(await canvas.getAttribute('data-decoration-count'))
  await page.reload()
  const reloadCard = page.getByRole('article', { name: '巴黎主题' })
  await reloadCard.getByRole('button', { name: '继续乐园' }).click()
  const restoredCanvas = page.locator('canvas.game-canvas')
  await expect(restoredCanvas).toHaveAttribute('data-decoration-count', String(decorationCount))
  await expect(restoredCanvas).toHaveAttribute('data-formed-zones', /art-garden/)
  await expect(restoredCanvas).toHaveAttribute('data-facility-skins', /art-carousel/)

  const saved = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('sydney-junior-park-manager', 1)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    return new Promise<{ version: number; themeId: string; completedZones: string[] }>(
      (resolve, reject) => {
        const request = database
          .transaction('game-saves')
          .objectStore('game-saves')
          .get('park:paris:autosave')
        request.onsuccess = () =>
          resolve({
            version: request.result.save.version,
            themeId: request.result.save.themeId,
            completedZones: request.result.save.completedZonePackIds,
          })
        request.onerror = () => reject(request.error)
      },
    )
  })
  expect(saved).toMatchObject({ version: 5, themeId: 'paris', completedZones: ['art-garden'] })
})
