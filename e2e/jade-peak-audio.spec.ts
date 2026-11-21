import { expect, test } from '@playwright/test'
import { enterAsGuest } from './helpers/parkEntry'

test('jade-peak score decodes, loops, obeys controls and releases on exit', async ({ page }) => {
  test.setTimeout(120_000)
  await page.addInitScript(() => {
    const NativeAudio = window.Audio
    const tracks: HTMLAudioElement[] = []
    Object.assign(window, { jadeMusicTracks: tracks })
    window.Audio = class extends NativeAudio {
      constructor(src?: string) {
        super(src)
        tracks.push(this)
      }
    }
  })
  const active = () =>
    page.evaluate(() =>
      (window as unknown as { jadeMusicTracks: HTMLAudioElement[] }).jadeMusicTracks
        .filter((audio) => audio.loop && !audio.paused)
        .map((audio) => ({
          source: new URL(audio.src).pathname,
          volume: audio.volume,
          time: audio.currentTime,
          duration: audio.duration,
          ready: audio.readyState,
        })),
    )
  await enterAsGuest(page)
  await page.locator('button.world-card', { hasText: '翡翠孤峰' }).first().click()
  await page.getByRole('button', { name: '＋ 新建档案' }).first().click()
  await expect(page.locator('canvas.game-canvas')).toBeVisible()
  await page.getByRole('button', { name: '打开声音设置', exact: true }).click()
  await expect(page.getByText('翡翠孤峰 · 山岚碧潮', { exact: true })).toBeVisible()
  await page.getByRole('checkbox', { name: '背景音乐', exact: true }).uncheck()
  await page.getByRole('button', { name: '▶ 播放背景音乐' }).click()
  await expect
    .poll(async () => (await active()).map((track) => track.source))
    .toEqual(['/audio/themes/jade-peak/day.mp3'])
  await expect.poll(async () => (await active())[0]?.ready).toBeGreaterThanOrEqual(2)
  await expect.poll(async () => (await active())[0]?.time).toBeGreaterThan(0.1)
  await expect.poll(async () => (await active())[0]?.volume).toBeCloseTo(0.2)
  expect((await active())[0].duration).toBeGreaterThan(84)
  expect((await active())[0].duration).toBeLessThan(86)

  // Exercise the actual media loop near its boundary without waiting a full song.
  await page.evaluate(() => {
    const track = (
      window as unknown as { jadeMusicTracks: HTMLAudioElement[] }
    ).jadeMusicTracks.find((audio) => audio.loop && !audio.paused)!
    track.currentTime = track.duration - 0.35
  })
  await expect.poll(async () => (await active())[0]?.time).toBeLessThan(5)
  const volume = page.getByRole('slider', { name: '背景音乐音量', exact: true })
  await volume.fill('0.35')
  await expect.poll(async () => (await active())[0]?.volume).toBeCloseTo(0.35)
  await page.getByRole('checkbox', { name: '背景音乐', exact: true }).uncheck()
  await expect.poll(active).toEqual([])
  await page.getByRole('button', { name: '▶ 播放背景音乐' }).click()
  await expect.poll(async () => (await active())[0]?.volume).toBeCloseTo(0.35)
  await page.getByRole('button', { name: '← 主题选择' }).click()
  await expect.poll(active).toEqual([])
})
