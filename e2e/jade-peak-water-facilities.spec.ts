import { expect, test } from '@playwright/test'
import { enterAsGuest } from './helpers/parkEntry'

/**
 * 翡翠孤峰阶段 D：三种水上设施出现在正式建造菜单里，选中后放置面板接通。
 *
 * **只验"整条链路接通"，不验"放在海岸哪一格"。** 放置规则由领域层判定（`checkFacilityPlacement`
 * → `resolveWaterfrontRoute`），并且已经在 `src/themes/jadePeak/jadePeakWaterfront.test.ts`
 * 里用真实地形逐格验证（每种设施 150+ 个合法位置、内陆位置被拒且带具体原因）。
 *
 * 这条 spec 曾经在画面里逐像素扫鼠标悬停去找一格合法的海岸位置——软件渲染下每次鼠标移动要等
 * 一帧（约 0.5 秒），扫描 500+ 步，5 分钟超时，从来没有真正跑到断言（2026-09-30 三次都是）。
 * 逐像素找格子既慢又脆，这类"放在哪"的断言该放在单元测试里。
 */
test('jade-peak: water facilities are in the build menu and selecting one opens the placement panel', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 960, height: 600 })
  await enterAsGuest(page)
  await page.locator('button.world-card', { hasText: '翡翠孤峰' }).first().click()
  await page.getByRole('button', { name: '＋ 新建档案' }).first().click()
  const canvas = page.locator('canvas.game-canvas')
  await expect(canvas).toBeVisible()

  await page.getByRole('button', { name: '🔨 建造' }).click()
  for (const id of ['jet-ski', 'parasail-tow', 'seaplane']) {
    await expect(page.locator(`[data-facility-id="${id}"]`)).toBeVisible()
  }
  await page.locator('[data-facility-id="jet-ski"]').click()

  // 选中设施后抽屉收起，状态由底部的放置面板承载。悬停一次，面板应开始评估位置（不再是初始提示）。
  const panel = page.locator('.placement-panel')
  await expect(panel).toBeVisible()
  const box = (await canvas.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6)
  await expect(panel.locator('output')).not.toHaveText('移动鼠标选择位置')
  expect(errors).toEqual([])
})
