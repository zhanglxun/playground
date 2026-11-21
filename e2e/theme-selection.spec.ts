import { expect, test } from '@playwright/test'

import { backToThemeSelection, createPark, enterAsGuest, selectTheme } from './helpers/parkEntry'

/**
 * 选场景页「世界书架」（奇境乐园产品化 1.18.1）。
 *
 * 旧版测的是后台工作台式的页面（侧栏树、英雄区、档案表）。新版：首屏是「继续/开始」大卡，
 * 14 个世界按心情分四组全部露出，未解锁的是「雾中的岛」，档案管理收进点开后的右侧抽屉。
 */
test('世界书架：全部露出、新手 CTA 可点、解锁进度、护照计数、建档后可继续', async ({ page }) => {
  test.setTimeout(90_000)
  await enterAsGuest(page)

  // —— 新用户首屏：可点的「登岛开始」，不是灰按钮
  await expect(page.getByRole('heading', { name: '开始你的第一座岛', level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: '登岛开始 →' })).toBeEnabled()

  // —— 14 个世界全部露出：8 个常开卡片 + 6 张「雾中的岛」
  await expect(page.locator('button.world-card')).toHaveCount(8)
  const fog = page.locator('.world-card.is-fog')
  await expect(fog).toHaveCount(6)

  // —— 解锁梯子：文案由条件推导；一无所有时进度为 0，只有最低门槛那座带「下一座」
  await expect(fog.filter({ hasText: '珊瑚群岛' })).toContainText('1,000 金币')
  await expect(fog.filter({ hasText: '珊瑚群岛' })).toContainText('0 / 1,000')
  await expect(fog.filter({ hasText: '冰川极光乐园' })).toContainText('0 / 12,000')
  await expect(page.locator('.world-next')).toHaveCount(1)
  await expect(fog.filter({ hasText: '下一座' })).toContainText('珊瑚群岛')

  // —— 护照分母跟着目录条目数走
  await expect(page.getByRole('button', { name: /已到访 0 \/ 14/ })).toBeVisible()

  // —— 建一个悉尼档案并保存
  await createPark(page, 'sydney')
  await page.getByRole('button', { name: '保存游戏' }).click()
  await expect(page.getByText('游戏已保存。', { exact: true })).toBeVisible()
  await backToThemeSelection(page)

  // 护照记上这次到访；首屏变成「继续经营」
  await expect(page.getByRole('button', { name: /已到访 1 \/ 14/ })).toBeVisible()
  await expect(page.getByRole('button', { name: '继续上次游玩 →' })).toBeVisible()

  // 悉尼有档案了，抽屉里才出现「继续上次游玩」；广州还没有，只有新建
  await selectTheme(page, 'sydney')
  await expect(page.getByRole('button', { name: '继续上次游玩 →' })).toBeVisible()
  await expect(page.locator('.archive-data-row')).toHaveCount(1)
  await page.keyboard.press('Escape')

  await selectTheme(page, 'guangzhou')
  await expect(page.getByRole('button', { name: '继续上次游玩 →' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '＋ 新建档案' }).first()).toBeVisible()
  await expect(page.locator('.archive-data-row')).toHaveCount(0)
})
