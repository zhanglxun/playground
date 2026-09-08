import { expect, test } from '@playwright/test'
for (const themeId of ['sydney', 'glacier-aurora', 'red-rock-canyon'])
  test(`${themeId}: roadside furnishings, paving and rainbow wheel render day/night`, async ({
    page,
  }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    await page.evaluate(async (id) => {
      const path = '/e2e/helpers/carnivalStreetscapeScene.ts'
      const { mountCarnivalStreetscapeScene } = (await import(
        path
      )) as typeof import('./helpers/carnivalStreetscapeScene')
      ;(window as unknown as { review: ReturnType<typeof mountCarnivalStreetscapeScene> }).review =
        mountCarnivalStreetscapeScene(id)
    }, themeId)
    await page.screenshot({ path: `output/carnival/b2-${themeId}-day.png` })
    await page.evaluate(async () => {
      ;(window as unknown as { review: { setNight(value: boolean): void } }).review.setNight(true)
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      )
    })
    await page.screenshot({ path: `output/carnival/b2-${themeId}-night.png` })
    await page.evaluate(() => {
      ;(window as unknown as { review: { dispose(): void } }).review.dispose()
    })
    expect(errors).toEqual([])
  })
