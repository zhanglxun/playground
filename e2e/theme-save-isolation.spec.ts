import { expect, test } from '@playwright/test'

import {
  backToThemeSelection,
  continuePark,
  createPark,
  enterAsGuest,
  selectTheme,
} from './helpers/parkEntry'

async function completeCameraIntroduction(page: import('@playwright/test').Page): Promise<void> {
  await expect(page.locator('canvas.game-canvas')).toBeVisible()
  await page.waitForTimeout(300)
  await page.mouse.move(650, 400)
  await page.mouse.down()
  for (const x of [670, 690, 710, 730, 750]) {
    await page.mouse.move(x, 400)
    await page.waitForTimeout(60)
  }
  await page.mouse.up()
  await page.mouse.wheel(0, -420)
  await page.waitForTimeout(100)
  await page.getByRole('button', { name: '回到公园中心' }).click()
}

test('悉尼、广州和巴黎的档案保存、刷新与切换完全隔离', async ({ page }) => {
  test.setTimeout(120_000)
  await enterAsGuest(page)

  /**
   * ⚠ **原版最后三分之一测的是「重建乐园 / 确认重建」，那个功能已从 UI 移除**
   * （`5eb7697` 之后 `src/` 里再没有这两个字样），没有替代品，所以这一段整体删掉，
   * 标题里的「重建」也一并去掉。剩下的"保存、刷新、切换互不串场"才是这条 spec 真正
   * 要守的东西——换成"再建第二个档案"来验隔离，比重建覆盖得更宽。
   */
  const parks = [
    { theme: 'sydney' as const, coins: '🪙 550', mission: '第一座游乐设施' },
    { theme: 'guangzhou' as const, coins: '🪙 580', mission: '启动岭南花车' },
    { theme: 'paris' as const, coins: '🪙 580', mission: '启动艺术旋转木马' },
  ]

  for (const { theme, coins, mission } of parks) {
    await createPark(page, theme)
    await completeCameraIntroduction(page)
    await expect(page.getByText(coins, { exact: true })).toBeVisible()
    await expect(page.getByText(mission, { exact: true })).toBeVisible()
    await page.getByRole('button', { name: '保存游戏' }).click()
    await backToThemeSelection(page)
  }

  // 三个主题各到访过一次
  await expect(page.getByText(/已到访\s*3\s*\//)).toBeVisible()

  // —— 刷新后逐个继续，三份存档互不串场
  //
  // ⚠ 这里断言金币**不少于**存档值，不能断言恰好相等：每日任务系统里有"当前值类"目标
  // （例如清洁度达到 85%），读档那一刻就可能判定完成并发奖，于是继续进来的金币会比存的
  // 时候多。真正证明"没串场"的是任务文案——三个主题各有各的第一条任务，串了立刻就露。
  await page.reload()
  await enterAsGuest(page)
  for (const { theme, coins, mission } of parks) {
    await continuePark(page, theme)
    await expect(page.getByText(mission, { exact: true })).toBeVisible()
    const shown = await page
      .getByText(/^🪙 [\d,]+$/)
      .first()
      .innerText()
    expect(
      Number(shown.replace(/[^\d]/g, '')),
      `${theme} 继续后金币应不少于存档值 ${coins}（实际 ${shown}）`,
    ).toBeGreaterThanOrEqual(Number(coins.replace(/[^\d]/g, '')))
    await backToThemeSelection(page)
  }

  // —— 在广州再开一个新档案：它从开局状态起步，且不影响广州原有那个档案
  await createPark(page, 'guangzhou')
  await expect(page.getByText('🪙 500', { exact: true })).toBeVisible()
  await expect(page.getByText('欢迎来到珠江两岸', { exact: true })).toBeVisible()
  await backToThemeSelection(page)
  await selectTheme(page, 'guangzhou')
  await expect(page.locator('.archive-data-row')).toHaveCount(2)

  // 悉尼那份一点没变
  await continuePark(page, 'sydney')
  await expect(page.getByText('🪙 550', { exact: true })).toBeVisible()
  await expect(page.getByText('第一座游乐设施', { exact: true })).toBeVisible()
})
