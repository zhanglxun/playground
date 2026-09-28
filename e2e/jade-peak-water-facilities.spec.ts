import { expect, test } from '@playwright/test'
import { enterAsGuest } from './helpers/parkEntry'

/**
 * 翡翠孤峰阶段 D：三种水上设施出现在正式建造菜单里，并且只能贴着海岸建。
 *
 * 放置规则由领域层判定（`checkFacilityPlacement` → `resolveWaterfrontRoute`），这里验的
 * 是整条链路在真实游戏里接通了：菜单有这三项、内陆悬停给出"要贴着海岸"的提示而不是
 * 笼统的"不可建造"、贴海岸能真的放下去。水上摩托 320 金币，开局 500 金币买得起。
 */
test('jade-peak: water facilities are in the build menu and only build on the coast', async ({
  page,
}) => {
  test.setTimeout(300_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 1440, height: 900 })
  await enterAsGuest(page)
  await page.locator('.theme-nav-item', { hasText: '翡翠孤峰' }).first().click()
  await page.getByRole('button', { name: '＋ 新建档案' }).first().click()
  const canvas = page.locator('canvas.game-canvas')
  await expect(canvas).toBeVisible()

  await page.getByRole('button', { name: '🔨 建造' }).click()
  for (const id of ['jet-ski', 'parasail-tow', 'seaplane']) {
    await expect(page.locator(`[data-facility-id="${id}"]`)).toBeVisible()
  }
  await page.locator('[data-facility-id="jet-ski"]').click()

  const status = page.locator('.placement-status')
  const box = (await canvas.boundingBox())!
  let sawWaterfrontHint = false
  let placedAt: { x: number; y: number } | null = null
  // 默认镜头下，小舍与浮桥这一段海岸落在画面中下部：只扫这一块，全屏扫在软件渲染下太慢。
  // 读的是建造抽屉里的状态栏——选中设施后抽屉收起、换成底部放置工具栏，但状态栏的文字仍随
  // 鼠标更新，且只有它写明失败原因。
  scan: for (let y = box.y + box.height * 0.45; y < box.y + box.height * 0.85; y += 20) {
    for (let x = box.x + box.width * 0.35; x < box.x + box.width * 0.8; x += 20) {
      await page.mouse.move(x, y)
      const text = (await status.textContent()) ?? ''
      if (text.includes('贴着海岸')) sawWaterfrontHint = true
      if (sawWaterfrontHint && (await status.getAttribute('class')) === 'placement-status valid') {
        placedAt = { x, y }
        break scan
      }
    }
  }
  expect(sawWaterfrontHint, '内陆悬停应提示"水上设施要贴着海岸建"').toBe(true)
  expect(placedAt, '海岸带外缘应能放下水上摩托').not.toBeNull()
  await page.mouse.click(placedAt!.x, placedAt!.y)
  // 文案随建造交互改版变过（原「建造成功！继续移动鼠标可以连续建造。」），只认前缀。
  await expect(page.getByText(/^建造成功/)).toBeVisible()
  await page.screenshot({ path: 'test-results/jade-peak-water-facility.png' })
  expect(errors).toEqual([])
})
