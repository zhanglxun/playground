import type {} from './helpers/fishingFixture'
import { expect, test } from '@playwright/test'

test('large catalogue cards open one interactive specimen and restore focus; small screens and failures remain usable', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && /THREE|WebGL|shader/i.test(message.text()))
      errors.push(message.text())
  })
  await page.goto('/')
  await page.evaluate(async () => {
    const path = '/e2e/helpers/fishingFixture.tsx'
    await (await import(path)).mountFishingFixture()
  })
  await page.getByRole('button', { name: '打开钓鱼图鉴', exact: true }).click()
  const book = page.getByRole('dialog', { name: '钓鱼图鉴', exact: true })
  await expect(book).toBeVisible()
  await expect(book.getByText('已收集 28 / 28')).toBeVisible()
  expect((await book.boundingBox())!.width).toBe(720)
  await page.screenshot({ path: testInfo.outputPath('catalogue-desktop.png') })
  const card = page.getByRole('button', { name: '观察小丑鱼', exact: true })
  await card.click()
  const preview = page.getByRole('dialog', { name: '小丑鱼 · 3D观赏' })
  await expect(preview.locator('canvas')).toBeVisible()
  expect((await preview.boundingBox())!.width).toBe(680)
  await page.screenshot({ path: testInfo.outputPath('specimen-clownfish.png') })
  const box = (await preview.locator('canvas').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 100, box.y + box.height / 2 + 30, { steps: 12 })
  await page.mouse.up()
  await preview.getByRole('button', { name: '放大模型' }).click()
  await preview.getByRole('button', { name: '特色演示' }).click()
  await page.keyboard.press('Escape')
  await expect(preview).not.toBeVisible()
  await expect(book).toBeVisible()
  await expect(card).toBeFocused()
  for (const name of [
    '蝠鲼',
    '刺鲀',
    '狮子鱼',
    '灯笼鱼',
    '三文鱼',
    '鲸鲨',
    '金枪鱼',
    '章鱼',
    '黑鳕鱼',
    '海七鳃鳗',
    '大青鲨',
    '哈氏异康吉鳗',
    '安康鱼',
    '海马',
    '海蛞蝓',
    '火焰乌贼',
    '蓝环章鱼',
    '尖牙鱼',
    '黑叉齿鱼',
    '蓝鳍金枪鱼',
    '黄鳍金枪鱼',
  ]) {
    await page.getByRole('button', { name: `观察${name}`, exact: true }).click()
    const dialog = page.getByRole('dialog', { name: `${name} · 3D观赏` })
    await expect(dialog.locator('canvas')).toBeVisible()
    await dialog.getByRole('button', { name: '特色演示' }).click()
    await page.screenshot({ path: testInfo.outputPath(`specimen-${name}.png`) })
    await dialog.getByRole('button', { name: '返回图鉴' }).click()
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: testInfo.outputPath('catalogue-mobile.png') })
  expect((await book.boundingBox())!.width).toBeLessThanOrEqual(358)
  await page.getByRole('button', { name: '观察章鱼', exact: true }).click()
  await page.screenshot({ path: testInfo.outputPath('specimen-mobile.png') })
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(book).not.toBeVisible()
  await page.evaluate(() => window.fishingFixture.setLoadFailure(true))
  await page.getByRole('button', { name: '打开钓鱼图鉴', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('图鉴暂时未能加载')
  await page.evaluate(() => window.fishingFixture.setLoadFailure(false))
  await page.getByRole('button', { name: '重试', exact: true }).click()
  await expect(book.getByText('已收集 28 / 28')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.fishingFixture.removeRecord('whale-shark'))
  await page.getByRole('button', { name: '打开钓鱼图鉴', exact: true }).click()
  await expect(book.getByText('已收集 27 / 28')).toBeVisible()
  await expect(page.getByRole('button', { name: '观察鲸鲨', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: /查看未发现鱼的线索：外海的巨大/ }).click()
  await expect(page.getByRole('dialog', { name: '未发现鱼的线索' }).locator('canvas')).toHaveCount(
    0,
  )
  expect(errors).toEqual([])
  await page.evaluate(() => window.fishingFixture.dispose())
})

test('real catch holds its presentation, pauses in the book, and whale sharks use the boat-side scene', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await page.evaluate(async () => {
    const path = '/e2e/helpers/fishingFixture.tsx'
    await (await import(path)).mountFishingFixture()
  })
  await page.evaluate(() => window.fishingFixture.startCatch())
  await expect
    .poll(() => page.evaluate(() => window.fishingFixture.catches()), { timeout: 50_000 })
    .toBe(1)
  await expect(page.getByRole('button', { name: /展示渔获/ })).toBeVisible()
  await page.evaluate(() => window.fishingFixture.open())
  const before = await page.evaluate(() => window.fishingFixture.visual())
  await page.waitForTimeout(250)
  expect(await page.evaluate(() => window.fishingFixture.visual().fishTime)).toBe(before.fishTime)
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => window.fishingFixture.visual().held)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('real-catch-presentation.png') })
  await page.getByRole('button', { name: /跳过展示/ }).click()
  await expect(page.getByRole('button', { name: /再钓一次/ })).toBeVisible()
  expect(await page.evaluate(() => window.fishingFixture.catches())).toBe(1)
  await page.evaluate(() => window.fishingFixture.present('clownfish'))
  await expect.poll(() => page.evaluate(() => window.fishingFixture.visual().held)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('catch-close.png') })
  await page.evaluate(() => window.fishingFixture.present('whale-shark'))
  await expect(page.getByText('遇见鲸鲨！', { exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.fishingFixture.visual().giant)).toBe(true)
  expect(await page.evaluate(() => window.fishingFixture.visual().held)).toBe(false)
  await page.waitForTimeout(1200)
  await page.screenshot({ path: testInfo.outputPath('whale-encounter.png') })
  expect(errors).toEqual([])
  await page.evaluate(() => window.fishingFixture.dispose())
})
