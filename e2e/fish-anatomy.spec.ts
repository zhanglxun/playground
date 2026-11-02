import type {} from './helpers/fishingFixture'
import { expect, test } from '@playwright/test'

const fish = [
  '银带沙丁鱼',
  '大青鲨',
  '安康鱼',
  '海七鳃鳗',
  '哈氏异康吉鳗',
  '海马',
  '海蛞蝓',
  '火焰乌贼',
  '蓝环章鱼',
  '尖牙鱼',
  '黑叉齿鱼',
  '蓝鳍金枪鱼',
  '黄鳍金枪鱼',
]

test('new specimens remain visible from the side and after rotating towards the front', async ({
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
  for (const name of fish) {
    await page.getByRole('button', { name: `观察${name}`, exact: true }).click()
    const dialog = page.getByRole('dialog', { name: `${name} · 3D观赏` })
    const canvas = dialog.locator('canvas')
    await expect(canvas).toBeVisible()
    await dialog.getByRole('button', { name: '暂停动作' }).click()
    await page.waitForTimeout(120)
    const stage = dialog.locator('.fish-preview-stage')
    if (name === '大青鲨') await expect(stage).toHaveAttribute('data-model', 'detailed')
    await stage.screenshot({ path: testInfo.outputPath(`${name}-side.png`) })
    const box = (await canvas.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 165, box.y + box.height / 2, { steps: 8 })
    await page.mouse.up()
    await page.waitForTimeout(120)
    await stage.screenshot({ path: testInfo.outputPath(`${name}-front.png`) })
    await expect(canvas).toBeVisible()
    await dialog.getByRole('button', { name: '返回图鉴' }).click()
  }
  expect(errors).toEqual([])
  await page.evaluate(() => window.fishingFixture.dispose())
})

test('a failed detailed shark download falls back to the existing model', async ({ page }) => {
  await page.route('**/assets/fish/blue-shark.glb', (route) => route.abort())
  await page.goto('/')
  await page.evaluate(async () => {
    const path = '/e2e/helpers/fishingFixture.tsx'
    await (await import(path)).mountFishingFixture()
  })
  await page.getByRole('button', { name: '打开钓鱼图鉴', exact: true }).click()
  await page.getByRole('button', { name: '观察大青鲨', exact: true }).click()
  const stage = page.getByRole('dialog', { name: '大青鲨 · 3D观赏' }).locator('.fish-preview-stage')
  await expect(stage).toHaveAttribute('data-model', 'fallback')
  await expect(stage.locator('canvas')).toBeVisible()
  await page.evaluate(() => window.fishingFixture.dispose())
})

test('the detailed shark swims gently and its pause control freezes the model', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.evaluate(async () => {
    const path = '/e2e/helpers/fishingFixture.tsx'
    await (await import(path)).mountFishingFixture()
  })
  await page.getByRole('button', { name: '打开钓鱼图鉴', exact: true }).click()
  await page.getByRole('button', { name: '观察大青鲨', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '大青鲨 · 3D观赏' })
  const stage = dialog.locator('.fish-preview-stage')
  await expect(stage).toHaveAttribute('data-model', 'detailed')
  const swimmingA = await stage.screenshot()
  await page.waitForTimeout(700)
  const swimmingB = await stage.screenshot()
  expect(swimmingA.equals(swimmingB)).toBe(false)
  await dialog.getByRole('button', { name: '暂停动作' }).click()
  const pausedA = await stage.screenshot()
  await page.waitForTimeout(700)
  const pausedB = await stage.screenshot()
  expect(pausedA.equals(pausedB)).toBe(true)
  await page.evaluate(() => window.fishingFixture.dispose())
})
