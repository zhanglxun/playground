import { expect, test } from '@playwright/test'
import { enterNewPark, enterAsGuest } from './helpers/parkEntry'
test.use({
  viewport: { width: 1440, height: 900 },
  video: { mode: 'on', size: { width: 1440, height: 900 } },
})
test('player starts a float on their saved parade loop, pauses, protects edits and reverses', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await enterNewPark(page)
  await page.getByRole('button', { name: '🔨 建造' }).click()
  await page.getByRole('tab', { name: /游行花车/ }).click()
  await expect(page.locator('[data-facility-id="carnival-parade-base"]')).toBeEnabled()
  await expect(page.locator('[data-facility-id="carnival-popcorn-cart"]')).toHaveCount(0)
  await page.getByRole('button', { name: '收起建造菜单' }).click()
  await page.getByRole('button', { name: '保存游戏' }).click()
  await expect(page.getByText('游戏已保存。', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '← 主题选择' }).click()
  await expect(page.locator('.theme-nav-item').first()).toBeVisible()
  const point = await page.evaluate(async () => {
    const path = '/e2e/helpers/paradePark.ts'
    const { prepareParadePark } = (await import(path)) as typeof import('./helpers/paradePark')
    return prepareParadePark()
  })
  await enterAsGuest(page)
  await page.getByRole('button', { name: '继续上次游玩 →' }).click()
  await expect(page.locator('canvas.game-canvas')).toBeVisible()
  await page.mouse.click(point.x, point.y)
  const availableHappyStars = () =>
    page.evaluate(async () => {
      const path = '/src/store/gameStore.ts'
      const { useGameStore } = (await import(path)) as typeof import('../src/store/gameStore')
      return useGameStore.getState().availableHappyStars
    })
  const starsBeforeStart = await availableHappyStars()
  await expect(page.getByRole('button', { name: '启动巡游（⭐×1）' })).toBeVisible()
  await page.getByRole('button', { name: '启动巡游（⭐×1）' }).click()
  await expect(page.getByText(/巡游中 ·/)).toBeVisible()
  await expect.poll(availableHappyStars).toBe(starsBeforeStart - 1)
  await page.getByRole('button', { name: '移动', exact: true }).click()
  await expect(
    page.getByText('请先停止巡游，再移动起点门或沿线广场。', { exact: true }),
  ).toBeVisible()
  const progress = () =>
    page.evaluate(async () => {
      const path = '/src/store/gameStore.ts'
      const { useGameStore } = (await import(path)) as typeof import('../src/store/gameStore')
      return useGameStore.getState().parade.progress
    })
  await page.getByRole('button', { name: '🎥 跟随视角' }).click()
  await page.mouse.move(720, 450)
  await page.mouse.wheel(0, -1000)
  await expect.poll(progress).toBeGreaterThan(4)
  await page.screenshot({ path: 'output/carnival/parade-running.png' })
  await page.getByRole('button', { name: 'Ⅱ 暂停' }).click()
  const before = await progress()
  await page.waitForTimeout(600)
  expect(await progress()).toBe(before)
  await page.getByRole('button', { name: '▶ 继续' }).click()
  await page.getByRole('button', { name: '4×', exact: true }).click()
  await expect(page.getByText(/广场停留 ·/)).toBeVisible({ timeout: 25000 })
  await page.screenshot({ path: 'output/carnival/parade-plaza.png' })
  await expect(page.getByText(/准备中 ·/)).toBeVisible({ timeout: 25000 })
  await expect.poll(availableHappyStars).toBe(starsBeforeStart + 1)
  await expect(page.getByRole('button', { name: '反向启动（⭐×1）' })).toBeEnabled({
    timeout: 25000,
  })
  await page.getByRole('button', { name: '反向启动（⭐×1）' }).click()
  await expect.poll(progress).toBeGreaterThan(4)
  await page.getByRole('button', { name: '停止巡游', exact: true }).click()
  await expect(
    page.getByText('巡游已停止，可继续编辑道路和起点门。', { exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: '保存游戏' }).click()
  await expect(page.getByText('游戏已保存。', { exact: true })).toBeVisible()
  await page.reload()
  if (await page.getByRole('button', { name: '先以游客模式体验' }).count())
    await page.getByRole('button', { name: '先以游客模式体验' }).click()
  if (await page.getByRole('button', { name: '继续上次游玩 →' }).count())
    await page.getByRole('button', { name: '继续上次游玩 →' }).click()
  await expect(page.locator('canvas.game-canvas')).toBeVisible()
  const state = await page.evaluate(async () => {
    const path = '/src/store/gameStore.ts'
    const { useGameStore } = (await import(path)) as typeof import('../src/store/gameStore')
    const s = useGameStore.getState()
    return {
      reverse: s.facilities.find((f) => f.id === 'review-parade-base')?.paradeReverse,
      status: s.parade.status,
    }
  })
  expect(state).toEqual({ reverse: true, status: 'idle' })
  expect(errors).toEqual([])
  const video = page.video()!
  await page.close()
  await video.saveAs('output/carnival/parade-run.webm')
})
