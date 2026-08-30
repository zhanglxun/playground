import { expect, test } from '@playwright/test'

test('选择主题、隔离成长数据并确认重建悉尼乐园', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()

  await expect(page.getByRole('heading', { name: '选择你要经营的主题乐园' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '海港小小乐园' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '珠江岭南乐园' })).toBeVisible()
  const selectionShell = page.locator('.theme-selection-shell')
  const scrollMetrics = await selectionShell.evaluate((element) => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
  }))
  expect(scrollMetrics.scrollHeight).toBeGreaterThan(scrollMetrics.clientHeight)
  await selectionShell.evaluate((element) => {
    element.scrollTop = 120
  })
  await expect
    .poll(() => selectionShell.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0)
  await expect(
    page.getByRole('article', { name: '广州主题' }).getByRole('button', { name: '新建乐园' }),
  ).toBeEnabled()

  await page
    .getByRole('article', { name: '悉尼主题' })
    .getByRole('button', { name: '新建乐园' })
    .click()
  await page.getByRole('button', { name: '保存游戏' }).click()
  await expect(page.getByText('游戏已保存。', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '← 主题选择' }).click()

  await expect(page.getByText('📕 已到访 1 个主题', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '继续' })).toBeVisible()
  await page
    .getByRole('button', { name: /乐园操作：/ })
    .first()
    .click()
  await page.getByRole('button', { name: '重建乐园' }).click()
  await expect(page.getByRole('button', { name: '确认重建' })).toBeVisible()
  await page.getByRole('button', { name: '取消' }).click()
  await page.getByRole('button', { name: '重建乐园' }).click()
  await page.getByRole('button', { name: '确认重建' }).click()

  await expect(page.getByText('🪙 500', { exact: true })).toBeVisible()
  await expect(page.getByText('欢迎来到悉尼港', { exact: true })).toBeVisible()
})
