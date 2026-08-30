import { expect, test } from '@playwright/test'

async function completeCameraIntroduction(page: import('@playwright/test').Page): Promise<void> {
  await expect(page.locator('canvas.game-canvas')).toBeVisible()
  await page.waitForTimeout(300)
  await page.mouse.move(650, 400)
  await page.mouse.down()
  for (const x of [670, 690, 710, 730, 750]) {
    await page.mouse.move(x, 400)
    await page.waitForTimeout(60)
  }
  await page.mouse.up()
  await page.mouse.wheel(0, -420)
  await page.waitForTimeout(100)
  await page.getByRole('button', { name: '回到公园中心' }).click()
}

test('悉尼、广州和巴黎保存、刷新、切换及重建完全隔离', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await page.getByRole('button', { name: '先以游客模式体验' }).click()

  const sydneyCard = page.getByRole('article', { name: '悉尼主题' })
  await sydneyCard.getByRole('button', { name: '新建乐园' }).click()
  await completeCameraIntroduction(page)
  await expect(page.getByText('🪙 550', { exact: true })).toBeVisible()
  await expect(page.getByText('第一座游乐设施', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '保存游戏' }).click()
  await page.getByRole('button', { name: '← 主题选择' }).click()

  const guangzhouCard = page.getByRole('article', { name: '广州主题' })
  await guangzhouCard.getByRole('button', { name: '新建乐园' }).click()
  await completeCameraIntroduction(page)
  await expect(page.getByText('🪙 580', { exact: true })).toBeVisible()
  await expect(page.getByText('启动岭南花车', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '保存游戏' }).click()
  await page.getByRole('button', { name: '← 主题选择' }).click()

  const parisCard = page.getByRole('article', { name: '巴黎主题' })
  await parisCard.getByRole('button', { name: '新建乐园' }).click()
  await completeCameraIntroduction(page)
  await expect(page.getByText('🪙 580', { exact: true })).toBeVisible()
  await expect(page.getByText('启动艺术旋转木马', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '保存游戏' }).click()
  await page.getByRole('button', { name: '← 主题选择' }).click()

  await expect(page.getByText('📕 已到访 3 个主题', { exact: true })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: '先以游客模式体验' }).click()

  await page
    .getByRole('article', { name: '悉尼主题' })
    .getByRole('button', { name: '继续乐园' })
    .click()
  await expect(page.getByText('🪙 550', { exact: true })).toBeVisible()
  await expect(page.getByText('第一座游乐设施', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '← 主题选择' }).click()

  await page
    .getByRole('article', { name: '广州主题' })
    .getByRole('button', { name: '继续乐园' })
    .click()
  await expect(page.getByText('🪙 580', { exact: true })).toBeVisible()
  await expect(page.getByText('启动岭南花车', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '← 主题选择' }).click()

  await page
    .getByRole('article', { name: '巴黎主题' })
    .getByRole('button', { name: '继续乐园' })
    .click()
  await expect(page.getByText('🪙 580', { exact: true })).toBeVisible()
  await expect(page.getByText('启动艺术旋转木马', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '← 主题选择' }).click()

  await page
    .getByRole('article', { name: '广州主题' })
    .getByRole('button', { name: '重建乐园' })
    .click()
  await page.getByRole('button', { name: '确认重建' }).click()
  await expect(page.getByText('🪙 500', { exact: true })).toBeVisible()
  await expect(page.getByText('欢迎来到珠江两岸', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '← 主题选择' }).click()

  await page
    .getByRole('article', { name: '巴黎主题' })
    .getByRole('button', { name: '重建乐园' })
    .click()
  await page.getByRole('button', { name: '确认重建' }).click()
  await expect(page.getByText('🪙 500', { exact: true })).toBeVisible()
  await expect(page.getByText('第一眼卢浮宫', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '← 主题选择' }).click()

  await page
    .getByRole('article', { name: '悉尼主题' })
    .getByRole('button', { name: '继续乐园' })
    .click()
  await expect(page.getByText('🪙 550', { exact: true })).toBeVisible()
  await expect(page.getByText('第一座游乐设施', { exact: true })).toBeVisible()
})
