import { expect, test } from '@playwright/test'

// Exercise the actual browser CanvasTexture + WebGL upload/disposal path without
// involving authentication or constructing an unrelated park/visitor simulation.
test('carnival previews stay within browser budgets and release uploaded resources', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/e2e/helpers/carnivalBrowserAudit.ts'
    const { auditCarnivalBrowserResources } = (await import(
      path
    )) as typeof import('./helpers/carnivalBrowserAudit')
    return auditCarnivalBrowserResources()
  })
  expect(errors).toEqual([])
  expect(result.failures).toEqual([])
  expect(result.textureUploads).toBeGreaterThan(30)
  // Moving product displays have a bounded +10-call allowance; marker helpers excluded.
  expect(result.mainCalls).toBeLessThanOrEqual(170)
  console.log('carnival browser cost', result.mainCalls, result.triangles)
  expect(result.triangles).toBeLessThanOrEqual(60_000)
})

test('gallery running switch freezes carnival game motion while exposing model cost', async ({
  page,
}) => {
  await page.goto('/')
  await page.evaluate(async () => {
    document.body.innerHTML = '<div id="audit-gallery" style="width:100vw;height:100vh"></div>'
    const path = '/src/tools/modelGallery.ts'
    const { mountModelGallery } = (await import(path)) as typeof import('../src/tools/modelGallery')
    mountModelGallery(document.getElementById('audit-gallery')!)
  })
  await page.getByText('只看嘉年华建模（13 项）').click()
  const paradeEntries = await page.evaluate(() => {
    const gallery = (
      window as unknown as {
        __modelGallery: {
          entries: Array<{
            modelKey: string
            instance: { group: import('three').Group } | null
          }>
        }
      }
    ).__modelGallery
    const combined = gallery.entries.find((e) => e.modelKey === 'carnival-parade-base')
    return {
      separateVehicle: gallery.entries.some((e) => e.modelKey === 'carnival-star-moon-float'),
      gate: !!combined?.instance?.group.getObjectByName('carnival-parade-base'),
      vehicle: !!combined?.instance?.group.getObjectByName('carnival-star-moon-float'),
    }
  })
  expect(paradeEntries).toEqual({ separateVehicle: false, gate: true, vehicle: true })
  await page.evaluate(() => {
    const gallery = (
      window as unknown as {
        __modelGallery: { entries: Array<{ modelKey: string }>; select(entry: unknown): void }
      }
    ).__modelGallery
    gallery.select(gallery.entries.find((entry) => entry.modelKey === 'carnival-game-street'))
  })
  await expect(page.getByText('主通道提交', { exact: true })).toBeVisible()
  await expect(page.getByText('18 / 预算 19', { exact: false })).toBeVisible()
  const movingModels = [
    ['popcorn-cart', 'popcorn-burst'],
    ['balloon-cart', 'balloon-bouquet'],
    ['candy-kiosk', 'candy-pinwheel'],
    ['ticket-kiosk', 'ticket-feed'],
    ['circus-tent', 'circus-trapeze'],
    ['game-street', 'carnival-thrown-ball'],
  ]
  const readPoses = () =>
    page.evaluate((models) => {
      const gallery = (
        window as unknown as {
          __modelGallery: {
            entries: Array<{
              modelKey: string
              parts: { group: import('three').Group } | null
              instance: { group: import('three').Group }
            }>
          }
        }
      ).__modelGallery
      return models.map(([key, name]) => {
        const entry = gallery.entries.find((item) => item.modelKey === `carnival-${key}`)!
        const object = (entry.instance?.group ?? entry.parts!.group).getObjectByName(name!)!
        object.updateMatrix()
        return { key, hasEntrance: !!entry.parts, pose: object.matrix.toArray() }
      })
    }, movingModels)
  const initial = await readPoses()
  expect(initial.every((item) => item.hasEntrance)).toBe(true)
  // Read through the gallery RAF loop: direct builder updates would miss routing regressions.
  await expect
    .poll(async () => {
      const current = await readPoses()
      return current.every(
        (item, i) => JSON.stringify(item.pose) !== JSON.stringify(initial[i]!.pose),
      )
    })
    .toBe(true)

  await page
    .locator('.model-gallery-row')
    .filter({ hasText: '设施运行中' })
    .locator('input')
    .uncheck()
  const poses = await page.evaluate(async () => {
    const gallery = (
      window as unknown as {
        __modelGallery: {
          entries: Array<{
            modelKey: string
            instance: { group: import('three').Group } | null
            parts: { group: import('three').Group } | null
          }>
        }
      }
    ).__modelGallery
    const entry = gallery.entries.find((entry) => entry.modelKey === 'carnival-game-street')!
    const object = (entry.instance?.group ?? entry.parts!.group).getObjectByName(
      'carnival-thrown-ball',
    )!
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    await frame()
    await frame()
    const start = object.position.toArray()
    for (let i = 0; i < 5; i++) await frame()
    return [start, object.position.toArray()]
  })
  expect(poses[0]).toEqual(poses[1])
  const paused = await readPoses()
  await page.evaluate(async () => {
    for (let i = 0; i < 5; i++)
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  })
  expect(await readPoses()).toEqual(paused)
  await page
    .locator('.model-gallery-row')
    .filter({ hasText: '设施运行中' })
    .locator('input')
    .check()
  await expect
    .poll(async () => {
      const current = await readPoses()
      return current.every(
        (item, i) => JSON.stringify(item.pose) !== JSON.stringify(paused[i]!.pose),
      )
    })
    .toBe(true)
})

test('scale review switches real themes and returns to the gallery', async ({ page }) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.evaluate(async () => {
    document.body.innerHTML = '<div id="audit-gallery" style="width:100vw;height:100vh"></div>'
    const path = '/src/tools/modelGallery.ts'
    const { mountModelGallery } = (await import(path)) as typeof import('../src/tools/modelGallery')
    mountModelGallery(document.getElementById('audit-gallery')!)
  })
  await page.getByRole('button', { name: '嘉年华三主题尺度对照' }).click()
  const review = page.locator('[data-carnival-scale-review]')
  await expect(review).toBeVisible()
  for (const [index, height] of [76, 150, 200].entries()) {
    await page.getByLabel('尺度对照主题').selectOption(String(index))
    await expect(review).toContainText(`viewHeight ${height}`)
    await expect(review.locator('pre')).toContainText('circus-tent:')
    console.log(`scale-${height}-wide: ${await review.locator('pre').textContent()}`)
    await review.locator('summary').click()
    await page.screenshot({ path: `output/carnival/scale-${height}-wide.png` })
    await review.locator('summary').click()
    await page.getByRole('button', { name: '近景 4.5×' }).click()
    await expect(review.locator('pre')).toContainText('缩放 4.50×')
    await review.locator('summary').click()
    await page.screenshot({ path: `output/carnival/scale-${height}-near.png` })
    await review.locator('summary').click()
    console.log(`scale-${height}: ${await review.locator('pre').textContent()}`)
  }
  for (const angle of [90, 180, 270, 0]) {
    await page.getByLabel('模型朝向').selectOption(String(angle))
    await expect(review.locator('pre')).toContainText('缩放 1.00×')
  }
  await page.getByRole('button', { name: '关闭尺度评审' }).click()
  await expect(review).toHaveCount(0)
  await expect(page.getByRole('button', { name: '嘉年华三主题尺度对照' })).toBeEnabled()
  expect(errors).toEqual([])
})
