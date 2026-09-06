import { expect, test } from '@playwright/test'

import { backToThemeSelection, createPark, enterAsGuest, selectTheme } from './helpers/parkEntry'
import { findOpenPoint, measureGridBasis, readPreview } from './helpers/gridPointer'

/**
 * 红岩峡谷——第七个可玩主题，也是**首个带高度的主题**。
 *
 * 这条 spec 专门验两件别的主题验不到的事：
 *
 * 1. **它带真实解锁条件**（经营过 3 个主题后开放）。六个老主题一律无条件开放，红岩是
 *    解锁系统落地后第一个真用上它的主题——锁着时的文案、解锁后的可进入，两头都要验。
 * 2. **可建的只有 0 层平原**。谷底和孤峰是看得见上不去的景观（v1 没有层间坡道），
 *    这条如果坏了，玩家能把设施盖到悬崖上而单元测试察觉不到。
 */
test('红岩峡谷：满足条件后解锁，只能在红土平原上建造', async ({ page }) => {
  test.setTimeout(180_000)
  await enterAsGuest(page)

  // —— 一开始锁着，而且卡片上那句话由解锁条件推导，不是手写文案
  const locked = page.locator('.theme-nav-item.is-locked')
  await expect(locked.filter({ hasText: '红岩峡谷乐园' })).toContainText('经营过 3 个主题')
  await expect(locked.filter({ hasText: '红岩峡谷乐园' })).toContainText('0 / 3')

  // —— 经营三个主题。护照每到访一个主题记一次，解锁进度跟着走。
  for (const theme of ['sydney', 'guangzhou', 'paris'] as const) {
    await createPark(page, theme)
    await page.getByRole('button', { name: '保存游戏' }).click()
    await expect(page.getByText('游戏已保存。', { exact: true })).toBeVisible()
    await backToThemeSelection(page)
  }
  await expect(page.getByText(/已到访\s*3\s*\//)).toBeVisible()

  // —— 解锁了：从「未解锁」分区消失，出现在可选主题里
  await expect(locked.filter({ hasText: '红岩峡谷乐园' })).toHaveCount(0)
  await selectTheme(page, 'redRockCanyon')

  // —— 进园
  await createPark(page, 'redRockCanyon')
  await expect(page.getByLabel('红岩峡谷主题公园三维场景')).toBeVisible()
  await expect(page.getByText('🪙 500', { exact: true })).toBeVisible()

  // —— 建造：只有红土平原可落点
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page
    .getByRole('button', { name: /旋转木马/ })
    .first()
    .click()
  const canvas = page.locator('canvas.game-canvas')
  const spot = await findOpenPoint(page, canvas)

  // —— **反面才是这条 spec 的重点**：孤峰与河床上探不出可用位置。
  //
  // `findOpenPoint` 只在「位置可用」的格子上停下，所以它找到的一定是 0 层平原；那只
  // 证明了平原能建，没证明高处不能建。这里实测屏幕→网格的基向量，再算出几个**已知
  // 位于非 0 层**的格子的屏幕坐标，断言那儿读不出「位置可用」。
  //
  // 用一次线性外推、不做迭代修正：目标格本来就不可建，`findGridPoint` 的迭代靠的正是
  // 「读到可用位置」，在这里用不了。外推差一格无所谓——孤峰横跨 7 格以上，河床也有
  // 4 格宽，差一格仍然落在里面。
  const basis = await measureGridBasis(page, spot)
  const OFF_PLAIN_CELLS = [
    { name: '西手套孤峰', x: 20, y: 8 },
    { name: '梅里克孤峰', x: 47, y: 10 },
    { name: '峡谷河床', x: 10, y: 27 },
  ]
  for (const cell of OFF_PLAIN_CELLS) {
    const { a, b, c, d } = basis.inverse
    const dx = cell.x - spot.gridX
    const dy = cell.y - spot.gridY
    const preview = await readPreview(
      page,
      Math.round(spot.screenX + a * dx + c * dy),
      Math.round(spot.screenY + b * dx + d * dy),
    )
    expect(preview, `${cell.name}(${cell.x}, ${cell.y}) 竟然可以建造`).toBeNull()
  }

  await page.mouse.click(spot.screenX, spot.screenY)
  await expect(page.getByText('建造成功', { exact: false }).first()).toBeVisible({
    timeout: 15_000,
  })

  // —— 存档隔离：红岩的档案不会串到别的主题
  await page.getByRole('button', { name: '保存游戏' }).click()
  await expect(page.getByText('游戏已保存。', { exact: true })).toBeVisible()
  await backToThemeSelection(page)
  await selectTheme(page, 'redRockCanyon')
  await expect(page.getByRole('button', { name: '继续上次游玩 →' })).toBeVisible()
  await expect(page.locator('.archive-data-row')).toHaveCount(1)
})
