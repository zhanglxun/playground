import { expect, test } from '@playwright/test'

// 打开任务板，切到「收集」「收集册」区，验证渲染（空态亦可，无报错）。
test('collection and badge-book tabs render in the task board', async ({ page }) => {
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

  await board.getByRole('button', { name: '🧩 收集' }).click()
  await expect(board.getByText(/主题区|建成/).first()).toBeVisible()

  await board.getByRole('button', { name: '🎖️ 收集册' }).click()
  await expect(board.getByText(/徽章/).first()).toBeVisible()

  expect(errors, `errors: ${JSON.stringify(errors)}`).toEqual([])
})
