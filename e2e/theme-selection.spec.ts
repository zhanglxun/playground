import { expect, test } from '@playwright/test'

import { backToThemeSelection, createPark, enterAsGuest, selectTheme } from './helpers/parkEntry'

/**
 * 主题工作台选择页。
 *
 * ⚠ **本文件是 2026-09-06 重写的。** 原版测的是改版前的那张页面——滚动壳
 * `.theme-selection-shell`、`article` 主题卡、「📕 已到访 N 个主题」、「继续」按钮，以及
 * 档案菜单里的「重建乐园 / 确认重建」。这些**全部已经不存在**（重建功能在 `5eb7697`
 * 之后从 UI 移除，没有替代品），所以原版不是"选择器过期"而是"被测对象没了"，只能按新版
 * 页面重写。新增覆盖了 2026-09-06 落地的解锁条件系统。
 */
test('主题工作台：已解锁与未解锁分区、护照计数、建档后可继续', async ({ page }) => {
  test.setTimeout(60_000)
  await enterAsGuest(page)

  // —— 六个已上线主题都在「已解锁」里
  // 观赏驾驶入口不属于经营主题/档案数量。
  await expect(page.locator('.theme-nav-item[class*="home-theme-"]:not(.is-locked)')).toHaveCount(6)
  await expect(page.getByRole('heading', { name: '海港小小乐园', level: 1 })).toBeVisible()

  // —— 两张未解锁卡片。**副标题由解锁条件推导**，不是手写文案（见 themeUnlock.ts）：
  // 这两句话必须和 `THEME_CATALOG` 里的条件对得上，否则就回到了"文案撒谎"的老问题。
  const locked = page.locator('.theme-nav-item.is-locked')
  await expect(locked).toHaveCount(2)
  await expect(locked.filter({ hasText: '冰川极光乐园' })).toContainText('20,000 金币')
  await expect(locked.filter({ hasText: '红岩峡谷乐园' })).toContainText('经营过 3 个主题')
  // 一无所有时进度是 0
  await expect(locked.filter({ hasText: '冰川极光乐园' })).toContainText('0 / 20,000')

  // —— 护照分母跟着目录条目数走（6 个可玩 + 2 个规划中），不是写死的数字
  await expect(page.getByText(/已到访\s*0\s*\/\s*8/)).toBeVisible()

  // —— 建一个悉尼档案并保存
  await createPark(page, 'sydney')
  await page.getByRole('button', { name: '保存游戏' }).click()
  await expect(page.getByText('游戏已保存。', { exact: true })).toBeVisible()
  await backToThemeSelection(page)

  // 护照记上这一次到访
  await expect(page.getByText(/已到访\s*1\s*\/\s*8/)).toBeVisible()

  // 悉尼有档案了，才出现「继续上次游玩」；广州还没有，只有「＋ 新建档案」
  await selectTheme(page, 'sydney')
  await expect(page.getByRole('button', { name: '继续上次游玩 →' })).toBeVisible()
  await expect(page.locator('.archive-data-row')).toHaveCount(1)

  await selectTheme(page, 'guangzhou')
  await expect(page.getByRole('button', { name: '继续上次游玩 →' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '＋ 新建档案' }).first()).toBeVisible()
  await expect(page.locator('.archive-data-row')).toHaveCount(0)
})
