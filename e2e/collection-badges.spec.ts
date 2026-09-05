import { expect, test } from '@playwright/test'

import { enterNewPark, openTaskBoard } from './helpers/parkEntry'

// 打开任务板，切到「收集」「收集册」区，验证渲染（空态亦可，无报错）。
test('collection and badge-book tabs render in the task board', async ({ page }) => {
  test.setTimeout(30_000)

  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(e.message))

  await enterNewPark(page, 'sydney')
  await expect(page.getByText('欢迎来到悉尼港', { exact: true })).toBeVisible()

  const board = await openTaskBoard(page)

  await board.getByRole('button', { name: '🧩 收集' }).click()
  await expect(board.getByText(/主题区|建成/).first()).toBeVisible()

  await board.getByRole('button', { name: '🎖️ 收集册' }).click()
  await expect(board.getByText(/徽章/).first()).toBeVisible()

  expect(errors, `errors: ${JSON.stringify(errors)}`).toEqual([])
})
