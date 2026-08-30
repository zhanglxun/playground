import { expect, test } from '@playwright/test'

// 打开任务板，切到「成就」区，验证成就列表渲染（数据驱动闭环）。
test('achievements section renders in the task board', async ({ page }) => {
  test.setTimeout(30_000)

  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(e.message))

  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  await page
    .getByRole('article', { name: '悉尼主题' })
    .getByRole('button', { name: '新建乐园' })
    .click()
  await expect(page.getByText('欢迎来到悉尼港', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: '📋 任务' }).click()
  const board = page.getByRole('dialog', { name: '任务板' })
  await expect(board).toBeVisible()
  await board.getByRole('button', { name: '🏆 成就' }).click()
  await expect(board.locator('.task-item').first()).toBeVisible()

  expect(errors, `errors: ${JSON.stringify(errors)}`).toEqual([])
})
