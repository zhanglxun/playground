import { expect, type Locator, type Page, test } from '@playwright/test'

import { CURRENT_GAME_SAVE_VERSION } from '../src/save/GameSave'

import { enableContinuousBuild } from './helpers/gridPointer'
import { closeBuildMenu, enterAsGuest, selectTheme } from './helpers/parkEntry'

interface PreviewPoint {
  screenX: number
  screenY: number
  gridX: number
  gridY: number
}

async function readPreview(page: Page, x: number, y: number): Promise<PreviewPoint | null> {
  await page.mouse.move(x, y)
  const text = await page.locator('span.placement-status').textContent()
  const match = text?.match(/位置可用 · 网格 (\d+), (\d+)/)
  return match ? { screenX: x, screenY: y, gridX: Number(match[1]), gridY: Number(match[2]) } : null
}

async function findOpenPoint(page: Page, canvas: Locator): Promise<PreviewPoint> {
  const box = await canvas.boundingBox()
  if (!box) throw new Error('无法读取巴黎场景画布')
  for (let y = box.y + 180; y < box.y + box.height - 80; y += 24) {
    for (let x = box.x + 120; x < box.x + box.width - 360; x += 24) {
      const point = await readPreview(page, x, y)
      if (point && Math.max(Math.abs(point.gridX - 29), Math.abs(point.gridY - 41)) > 10)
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

test('巴黎主题完成艺术花园、拆除、铺装与 V4 存档恢复闭环', async ({ page }) => {
  test.setTimeout(180_000)
  await enterAsGuest(page)
  // 侧栏只负责选中主题；「＋ 新建档案」「继续上次游玩」都在右侧英雄区，
  // 旧版那种在卡片里找按钮的写法在改版后必然找不到。
  await selectTheme(page, 'paris')
  const newPark = page.getByRole('button', { name: '＋ 新建档案' }).first()
  const continuePark = page.getByRole('button', { name: '继续上次游玩 →' })
  if (await newPark.isVisible()) await newPark.click()
  else await continuePark.click()

  const canvas = page.locator('canvas.game-canvas')
  await expect(page.getByText('第一眼卢浮宫', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page.getByRole('tab', { name: '装饰' }).click()
  await page.getByRole('button', { name: '艺术花园' }).click()
  await expect(page.getByRole('button', { name: /艺术喷泉/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /绿色旧书箱/ })).toBeHidden()

  await page.getByRole('button', { name: /艺术喷泉/ }).click()
  const first = await findOpenPoint(page, canvas)
  const points = [
    first,
    offsetGridPoint(first, 2, 0),
    offsetGridPoint(first, 0, 2),
    offsetGridPoint(first, 2, 2),
  ]
  await enableContinuousBuild(page)
  for (const point of points) await placeAt(page, point)

  await expect(canvas).toHaveAttribute('data-formed-zones', /art-garden/)
  await expect(canvas).toHaveAttribute('data-facility-skins', /art-carousel/)

  await page.keyboard.press('Escape')
  await closeBuildMenu(page)
  const fountainCenter = {
    x: first.screenX + 14.4,
    y: first.screenY + 9.2,
  }
  await page.mouse.click(fountainCenter.x, fountainCenter.y)
  await expect(page.getByRole('button', { name: '拆除装饰' })).toBeVisible()
  await page.getByRole('button', { name: '拆除装饰' }).click()
  await expect(canvas).not.toHaveAttribute('data-formed-zones', /art-garden/)

  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page.getByRole('tab', { name: '装饰' }).click()
  await page.getByRole('button', { name: '艺术花园' }).click()
  await page.getByRole('button', { name: /艺术喷泉/ }).click()
  await enableContinuousBuild(page)
  await placeAt(page, first)
  // 放置面板生效时建造抽屉是收起的，「法式花坛」按钮不在页面上：先取消放置，再重新打开抽屉选它。
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page.getByRole('tab', { name: '装饰' }).click()
  await page.getByRole('button', { name: '艺术花园' }).click()
  await page.getByRole('button', { name: /法式花坛/ }).click()
  await enableContinuousBuild(page)
  const flowerbed = offsetGridPoint(first, 4, 0)
  await placeAt(page, flowerbed)

  await expect(canvas).toHaveAttribute('data-formed-zones', /art-garden/)
  await page.getByRole('button', { name: '保存游戏' }).click()
  await expect(page.getByText('游戏已保存。')).toBeVisible()

  const decorationCount = Number(await canvas.getAttribute('data-decoration-count'))
  await page.reload()
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  // 侧栏只负责选中主题；「＋ 新建档案」「继续上次游玩」都在右侧英雄区，
  // 旧版那种在卡片里找按钮的写法在改版后必然找不到。
  await selectTheme(page, 'paris')
  await page.getByRole('button', { name: '继续上次游玩 →' }).click()
  const restoredCanvas = page.locator('canvas.game-canvas')
  await expect(page.getByText('自动存档已恢复。')).toBeVisible()
  await expect(restoredCanvas).toHaveAttribute('data-decoration-count', String(decorationCount))
  await expect(restoredCanvas).toHaveAttribute('data-formed-zones', /art-garden/)
  await expect(restoredCanvas).toHaveAttribute('data-facility-skins', /art-carousel/)

  const saved = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('sydney-junior-park-manager')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    return new Promise<{ version: number; themeId: string; completedZones: string[] }>(
      (resolve, reject) => {
        const request = database.transaction('game-saves').objectStore('game-saves').getAll()
        request.onsuccess = () => {
          const record = request.result.find(({ save }) => save?.themeId === 'paris')
          resolve({
            version: record.save.version,
            themeId: record.save.themeId,
            completedZones: record.save.completedZonePackIds,
          })
        }
        request.onerror = () => reject(request.error)
      },
    )
  })
  // 断言当前版本常量本身，而不是写死数字——`CURRENT_GAME_SAVE_VERSION` 从 5 升到 6 时
  // 这条 spec 就是这么过期的。
  expect(saved).toMatchObject({
    version: CURRENT_GAME_SAVE_VERSION,
    themeId: 'paris',
    completedZones: ['art-garden'],
  })
})
