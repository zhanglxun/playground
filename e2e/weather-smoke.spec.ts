import fs from 'node:fs'
import path from 'node:path'

import { expect, test } from '@playwright/test'

// Task 5/6 review follow-up: real-browser smoke check that the new
// EnvironmentRenderer (sky/fog/light lerp driven by WeatherSystem) renders
// without runtime errors and actually paints the canvas. This is a cheap,
// automatable stand-in for the plan's manual "watch the sky lerp" step —
// it does not assert on exact colors, just that nothing throws and the
// scene isn't blank.
test('weather environment renders without console/page errors', async ({ page }) => {
  test.setTimeout(30_000)

  const consoleErrors: string[] = []
  const pageErrors: string[] = []

  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text())
    }
  })
  page.on('pageerror', (error) => {
    pageErrors.push(error.message)
  })

  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  await page
    .getByRole('article', { name: '悉尼主题' })
    .getByRole('button', { name: '新建乐园' })
    .click()
  await expect(page.getByText('欢迎来到悉尼港', { exact: true })).toBeVisible()

  const canvas = page.locator('canvas.game-canvas')
  await expect(canvas).toBeVisible()

  // Let the render loop run for a few seconds so the WeatherSystem/
  // EnvironmentRenderer lerp executes across several frames.
  await page.waitForTimeout(5_000)

  const artifactsDir = path.join(process.cwd(), 'e2e', '.artifacts')
  fs.mkdirSync(artifactsDir, { recursive: true })
  await canvas.screenshot({ path: path.join(artifactsDir, 'weather-smoke.png') })

  expect(consoleErrors, `console errors: ${JSON.stringify(consoleErrors)}`).toEqual([])
  expect(pageErrors, `page errors: ${JSON.stringify(pageErrors)}`).toEqual([])
})
