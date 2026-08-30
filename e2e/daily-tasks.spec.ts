import { expect, test } from '@playwright/test'

// 进入乐园后打开任务板，验证每日任务已生成并展示（数据驱动闭环）。
test('daily tasks are generated and shown in the task board', async ({ page }) => {
  test.setTimeout(30_000)

  const consoleErrors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
  })
  page.on('pageerror', (e) => consoleErrors.push(e.message))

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
  // 至少生成一条每日任务
  await expect(board.locator('.task-item').first()).toBeVisible()

  expect(consoleErrors, `errors: ${JSON.stringify(consoleErrors)}`).toEqual([])
})
