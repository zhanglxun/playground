import { expect, test } from '@playwright/test'

// Dev-only debug tool added to let developers instantly preview weather/wind/
// season/time-of-day states without waiting for real-time transitions
// (weather changes take 90-240s, wind 60-180s, a full day is 10 real minutes).
// This spec runs against the dev server (import.meta.env.DEV === true), where
// the panel is expected to render. Production absence is verified separately
// via a build + dist grep (see dev-weather-debug-panel-report.md).
test('dev-only weather debug panel renders and forces state without errors', async ({ page }) => {
  test.setTimeout(30_000)

  const consoleErrors: string[] = []
  const pageErrors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  page.on('pageerror', (error) => pageErrors.push(error.message))

  await page.goto('/')
  await page
    .getByRole('article', { name: '悉尼主题' })
    .getByRole('button', { name: '新建乐园' })
    .click()
  await expect(page.getByText('欢迎来到悉尼港', { exact: true })).toBeVisible()

  const panel = page.getByLabel('开发天气调试')
  await expect(panel).toBeVisible()

  // Force one button per group: weather, wind, season, hour-of-day.
  await panel.getByRole('button', { name: '雨', exact: true }).click()
  await panel.getByRole('button', { name: '大风', exact: true }).click()
  await panel.getByRole('button', { name: '冬', exact: true }).click()
  await panel.getByRole('button', { name: '夜晚', exact: true }).click()

  await page.waitForTimeout(500)

  expect(consoleErrors, `console errors: ${JSON.stringify(consoleErrors)}`).toEqual([])
  expect(pageErrors, `page errors: ${JSON.stringify(pageErrors)}`).toEqual([])
})
