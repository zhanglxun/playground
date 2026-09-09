import { expect, test } from '@playwright/test'
import { enterNewPark, enterAsGuest } from './helpers/parkEntry'

test.use({ viewport: { width: 1440, height: 900 } })

test('parade music obeys the player switch and restores the theme on stop', async ({ page }) => {
  await page.addInitScript(() => {
    const NativeAudio = window.Audio
    const tracks: HTMLAudioElement[] = []
    Object.assign(window, { musicTestTracks: tracks })
    window.Audio = class extends NativeAudio {
      constructor(src?: string) {
        super(src)
        tracks.push(this)
      }
    }
  })
  const audible = () =>
    page.evaluate(() =>
      (window as unknown as { musicTestTracks: HTMLAudioElement[] }).musicTestTracks
        .filter((audio) => audio.loop && !audio.paused)
        .map((audio) => new URL(audio.src).pathname),
    )
  await enterNewPark(page)
  await page.getByRole('button', { name: '保存游戏' }).click()
  await expect(page.getByText('游戏已保存。', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '← 主题选择' }).click()
  const point = await page.evaluate(async () => {
    const path = '/e2e/helpers/paradePark.ts'
    const { prepareParadePark } = (await import(path)) as typeof import('./helpers/paradePark')
    return prepareParadePark()
  })
  await enterAsGuest(page)
  await page.getByRole('button', { name: '继续上次游玩 →' }).click()
  await expect(page.locator('canvas.game-canvas')).toBeVisible()
  await page.getByRole('button', { name: '打开声音设置', exact: true }).click()
  await page.getByRole('checkbox', { name: '背景音乐', exact: true }).uncheck()
  await page.getByRole('button', { name: '关闭声音设置面板' }).click()
  await page.mouse.click(point.x, point.y)
  await page.getByRole('button', { name: '试运行巡游（不扣费）' }).click()
  await expect(page.getByText(/巡游中 ·/)).toBeVisible()
  await expect.poll(audible).toEqual([])
  await page.getByRole('button', { name: '打开声音设置', exact: true }).click()
  await expect(page.getByText('花间环游 · 花车巡游', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '▶ 播放背景音乐' }).click()
  await expect.poll(audible).toEqual(['/audio/parade/flower-fairy-march.mp3'])
  await page.getByRole('button', { name: '关闭声音设置面板' }).click()
  await page.getByRole('button', { name: '停止巡游', exact: true }).click()
  await expect.poll(audible).toEqual(['/audio/themes/sydney/day.mp3'])
})
