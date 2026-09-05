import { expect, test } from '@playwright/test'

import { enterNewPark, openTaskBoard } from './helpers/parkEntry'

// 打开任务板，切到「成就」区，验证成就列表渲染（数据驱动闭环）。
test('achievements section renders in the task board', async ({ page }) => {
  test.setTimeout(30_000)

  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(e.message))

  await enterNewPark(page, 'sydney')
  await expect(page.getByText('欢迎来到悉尼港', { exact: true })).toBeVisible()

  const board = await openTaskBoard(page)
  await board.getByRole('button', { name: '🏆 成就' }).click()
  await expect(board.locator('.task-item').first()).toBeVisible()

  expect(errors, `errors: ${JSON.stringify(errors)}`).toEqual([])
})
