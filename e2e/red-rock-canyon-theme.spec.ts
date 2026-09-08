import { expect, test } from '@playwright/test'

import { backToThemeSelection, createPark, enterAsGuest, selectTheme } from './helpers/parkEntry'
import { findOpenPoint, readPreview } from './helpers/gridPointer'
import { RED_ROCK_TERRAIN_FIELD } from '../src/themes/redRockCanyon/redRockCanyonTerrain'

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
  // 这条 spec 要先经营三个主题才能解锁红岩，再全画布扫一遍可建格，本来就长。
  // 180s 在世界几何变重（三角面 80k → 234k）之后不够用了，实测 3.1m。
  test.setTimeout(300_000)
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

  // —— **反面才是这条 spec 的重点**：可建的格子必须全部在 0 层。
  //
  // `findOpenPoint` 只在「位置可用」的格子上停下，所以它找到的一定是平原；那只证明了
  // 平原能建，没证明高处不能建。
  //
  // 做法是**扫一遍画布、把所有报「位置可用」的格子收集起来**，再逐个核对层号。
  // 不走「算出孤峰的屏幕坐标再去探」那条路：那要先实测屏幕→网格的基向量，而
  // `measureGridBasis` 需要基准点四周有可建格——实测它在这里就失败了，因为从左上角扫
  // 到的第一个可建点贴着峡谷边，±60px 两个方向都落在崖上。收集式断言不依赖任何几何
  // 外推，也顺带覆盖了整张图而不是三个采样点。
  const box = (await canvas.boundingBox())!
  const offPlain: string[] = []
  let sampled = 0
  // 步长 56：孤峰与峡谷在屏幕上都远比这宽，采样密度够用，而 40 会让整条 spec 超时。
  for (let y = box.y + 120; y < box.y + box.height - 80; y += 56) {
    for (let x = box.x + 100; x < box.x + box.width - 360; x += 56) {
      const preview = await readPreview(page, x, y)
      if (!preview) continue
      sampled += 1
      const level = RED_ROCK_TERRAIN_FIELD.levelAt(preview.gridX, preview.gridY)
      if (level !== 0) offPlain.push(`(${preview.gridX}, ${preview.gridY})=${level} 层`)
    }
  }
  expect(sampled, '整张图都探不到可建位置，扫描本身坏了').toBeGreaterThan(20)
  expect(offPlain, `${offPlain.length} 个非 0 层的格子可以建造`).toEqual([])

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
