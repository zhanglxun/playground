import { expect, test } from '@playwright/test'

test('盲盒图鉴按物品显示模型、剪影和前后翻页', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    const path = '/e2e/helpers/toyBookFixture.tsx'
    ;(await import(path)).mountToyBookFixture()
  })
  const book = page.getByRole('dialog', { name: '钓鱼图鉴' })
  await book.getByRole('button', { name: /赛车.*1\/12/ }).click()
  const car = book.locator('[data-entry="car-01"]')
  const unknown = book.locator('[data-entry="car-02"]')
  await expect(car.locator('svg.toy-thumbnail')).toHaveAttribute('data-toy-icon', 'car-01')
  await expect(unknown.locator('svg.toy-thumbnail')).toHaveAttribute('data-toy-icon', 'car-02')
  await expect(unknown).toHaveClass(/unknown/)
  await expect(unknown.locator('svg path').first()).toBeVisible()
  await car.getByRole('button').click()
  await expect(book.locator('.fish-preview-stage canvas')).toBeVisible()
  await expect(book.getByText('1 / 12', { exact: true })).toBeVisible()
  await book.getByRole('button', { name: '下一条 →' }).click()
  await expect(book.getByText('2 / 12', { exact: true })).toBeVisible()
  await expect(book.locator('.fish-unknown-preview svg')).toHaveAttribute('data-toy-icon', 'car-02')
  await book.getByRole('button', { name: '← 返回赛车' }).click()
  await book.getByRole('button', { name: /变形金刚.*1\/84/ }).click()
  await expect(book.locator('[data-entry="mecha-1"] svg')).toHaveAttribute('data-toy-icon', 'mecha-1')
  await book.locator('[data-entry="mecha-1"] button').click()
  await expect(book.locator('.fish-preview-stage canvas')).toBeVisible()
  await expect(book.getByText('收集进度')).toBeVisible()
  await book.getByRole('button', { name: '下一条 →' }).click()
  await expect(book.getByText('2 / 21', { exact: true })).toBeVisible()
  await expect(book.locator('.fish-unknown-preview svg')).toHaveAttribute('data-toy-icon', 'mecha-2')
  await page.setViewportSize({ width: 1047, height: 808 })
  const nav = book.getByRole('navigation', { name: '分类' })
  expect(await nav.evaluate((node) => node.scrollWidth <= node.clientWidth && node.scrollHeight <= node.clientHeight)).toBe(true)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(book.getByRole('button', { name: '下一条 →' })).toBeVisible()
})


test('十只恐龙的图鉴详情都能打开并依次观察', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    const path = '/e2e/helpers/toyBookFixture.tsx'
    ;(await import(path)).mountToyBookFixture(true)
  })
  const book = page.getByRole('dialog', { name: '钓鱼图鉴' })
  await book.getByRole('button', { name: /恐龙.*10\/10/ }).click()
  await book.locator('[data-entry="dino-01"] button').click()
  for (let i = 1; i <= 10; i++) {
    await expect(book.getByText(`${i} / 10`, { exact: true })).toBeVisible()
    await expect(book.locator('.fish-preview-stage canvas')).toBeVisible()
    if (i < 10) await book.getByRole('button', { name: '下一条 →' }).click()
  }
  await expect(book.getByRole('button', { name: '下一条 →' })).toBeDisabled()
})
