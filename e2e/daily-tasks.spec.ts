import { expect, test } from '@playwright/test'

import { enterNewPark, openTaskBoard } from './helpers/parkEntry'

// 进入乐园后打开任务板，验证每日任务已生成并展示（数据驱动闭环）。
test('daily tasks are generated and shown in the task board', async ({ page }) => {
  test.setTimeout(30_000)

  const consoleErrors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
  })
  page.on('pageerror', (e) => consoleErrors.push(e.message))

  await enterNewPark(page, 'sydney')
  await expect(page.getByText('欢迎来到悉尼港', { exact: true })).toBeVisible()

  const board = await openTaskBoard(page)
  // 至少生成一条每日任务
  await expect(board.locator('.task-item').first()).toBeVisible()

  expect(consoleErrors, `errors: ${JSON.stringify(consoleErrors)}`).toEqual([])
})
