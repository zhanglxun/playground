import { test, expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { enterNewPark } from './helpers/parkEntry'

test.use({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 })
test('upgraded atoll retains standard UI and captures real-renderer performance', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await enterNewPark(page, 'atollLagoon')
  await expect(page.getByText('看看这片环礁', { exact: true })).toBeVisible()
  await expect(page.getByText('🪙 500', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '← 主题选择' })).toBeVisible()
  await page.waitForTimeout(3000)
  const samples = []
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(500)
    samples.push(
      await page.evaluate(async () => {
        const path = '/src/store/gameStore.ts'
        const { useGameStore } = await import(/* @vite-ignore */ path)
        const {
          fps,
          frameMsP95,
          frameMsMax,
          renderMs,
          updateMs,
          drawCalls,
          triangles,
          textures,
          geometries,
        } = useGameStore.getState()
        return {
          fps,
          frameMsP95,
          frameMsMax,
          renderMs,
          updateMs,
          drawCalls,
          triangles,
          textures,
          geometries,
        }
      }),
    )
  }
  const gpu = await page.evaluate(() => {
    const gl = (document.querySelector('canvas.game-canvas') as HTMLCanvasElement).getContext(
      'webgl2',
    )!
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
  })
  const directory = 'docs/design/reviews/atoll-upgrade-assessment/completion'
  await mkdir(directory, { recursive: true })
  await page.screenshot({ path: `${directory}/standard-game.png` })
  await writeFile(
    `${directory}/standard-game-performance.json`,
    JSON.stringify(
      {
        gpu,
        viewport: [1440, 1000],
        dpr: 1,
        scope:
          'fresh standard Game, default camera, 10s / 20 HUD windows, not all-device certification',
        samples,
        errors,
      },
      null,
      2,
    ),
  )
  expect(errors).toEqual([])
  expect(
    samples.every((s) => Number.isFinite(s.frameMsP95) && s.drawCalls > 0 && s.triangles > 0),
  ).toBe(true)
})
