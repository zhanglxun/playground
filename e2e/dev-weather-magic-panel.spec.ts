import { expect, test } from '@playwright/test'

// 「天气魔法」是原 dev-only 天气调试面板的正式玩法继任者。在 dev server
// (import.meta.env.DEV === true) 下，🪄 面板无余额限制且不扣星
// (weatherMagicUnlimited)，让开发者无需等待真实过渡即可即时强制
// 天气/风力/季节/时间（天气 90-240s、风力 60-180s、一整天 10 分钟）。
// 本用例同时验证：教程阶段顶部资源栏（⭐）与 🪄 入口已放开显示。
test('dev weather magic panel forces state during tutorial without errors', async ({ page }) => {
  test.setTimeout(30_000)

  const consoleErrors: string[] = []
  const pageErrors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  page.on('pageerror', (error) => pageErrors.push(error.message))

  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()
  await page
    .getByRole('article', { name: '悉尼主题' })
    .getByRole('button', { name: '新建乐园' })
    .click()

  // 教程任务卡片仍在显示……
  await expect(page.getByText('欢迎来到悉尼港', { exact: true })).toBeVisible()

  // ……与此同时，教程阶段顶部资源栏的 ⭐ 与 🪄 天气魔法入口已放开显示。
  await expect(page.getByText('⭐', { exact: false }).first()).toBeVisible()
  const magicToggle = page.getByRole('button', { name: '天气魔法' })
  await expect(magicToggle).toBeVisible()

  await magicToggle.click()
  const panel = page.getByLabel('天气魔法')
  await expect(panel).toBeVisible()

  // 先配置四类，再施法一次性应用（dev 下不扣星）。
  await panel.getByRole('button', { name: '雨', exact: true }).click()
  await panel.getByRole('button', { name: '大风', exact: true }).click()
  await panel.getByRole('button', { name: '冬', exact: true }).click()
  await panel.getByRole('button', { name: '🌙夜晚', exact: true }).click()
  await panel.getByRole('button', { name: /施法/ }).click()

  await page.waitForTimeout(500)

  expect(consoleErrors, `console errors: ${JSON.stringify(consoleErrors)}`).toEqual([])
  expect(pageErrors, `page errors: ${JSON.stringify(pageErrors)}`).toEqual([])
})
