import { expect, test } from '@playwright/test'

import { backToThemeSelection, enterNewPark, selectTheme } from './helpers/parkEntry'

test('新建广州主题，体验预置花车引导并恢复独立存档', async ({ page }) => {
  test.setTimeout(90_000)
  await enterNewPark(page, 'guangzhou')

  await expect(page.getByText('欢迎来到珠江两岸', { exact: true })).toBeVisible()
  await expect(page.getByLabel('广州主题公园三维场景')).toBeVisible()
  await page.mouse.move(700, 350)
  await page.mouse.down()
  await page.mouse.move(750, 350, { steps: 4 })
  await page.mouse.up()
  await page.mouse.wheel(0, -420)
  await page.getByRole('button', { name: '回到公园中心' }).click()

  await expect(page.getByText('启动岭南花车', { exact: true })).toBeVisible()
  await expect(page.getByText('🪙 580', { exact: true })).toBeVisible()
  await expect(
    page.getByRole('listitem').filter({ hasText: '确认预置岭南花车已连接入口道路' }),
  ).toContainText('✓')

  await page.getByRole('button', { name: '🔨 建造' }).click()
  await expect(page.getByRole('button', { name: /岭南花车旋转木马/ })).toBeEnabled()
  await expect(page.getByRole('button', { name: /珠江雪糕亭/ })).toBeEnabled()
  await page.getByRole('button', { name: '收起建造菜单' }).click()
  await page.getByRole('button', { name: '保存游戏' }).click()
  await expect(page.getByText('游戏已保存。', { exact: true })).toBeVisible()
  await backToThemeSelection(page)

  // ⚠ 「继续上次游玩」与「＋ 新建档案」都在**右侧英雄区**，不在侧栏项里：侧栏只负责选中
  // 主题。所以这两条断言要各自先 `selectTheme` 再看按钮，不能像旧版那样在卡片里找。
  await selectTheme(page, 'guangzhou')
  await expect(page.getByRole('button', { name: '继续上次游玩 →' })).toBeVisible()

  // 悉尼还没有档案，所以只有「＋ 新建档案」，没有「继续上次游玩」
  await selectTheme(page, 'sydney')
  await expect(page.getByRole('button', { name: '＋ 新建档案' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: '继续上次游玩 →' })).toHaveCount(0)
})
