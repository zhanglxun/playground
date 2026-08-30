import { expect, test } from '@playwright/test'

test('新建广州主题，体验预置花车引导并恢复独立存档', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  const guangzhouCard = page.getByRole('article', { name: '广州主题' })
  await guangzhouCard.getByRole('button', { name: '新建乐园' }).click()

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
  await page.getByRole('button', { name: '← 主题选择' }).click()

  await expect(
    page.getByRole('article', { name: '广州主题' }).getByRole('button', { name: '继续乐园' }),
  ).toBeVisible()
  await expect(
    page.getByRole('article', { name: '悉尼主题' }).getByRole('button', { name: '新建乐园' }),
  ).toBeVisible()
})
