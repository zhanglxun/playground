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
  expect(result.mainCalls).toBeLessThanOrEqual(160)
  expect(result.triangles).toBeLessThanOrEqual(45_000)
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
  await page.getByText('只看嘉年华建模（11 项）').click()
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
  await page
    .locator('.model-gallery-row')
    .filter({ hasText: '设施运行中' })
    .locator('input')
    .uncheck()
  const poses = await page.evaluate(async () => {
    const gallery = (
      window as unknown as {
        __modelGallery: {
          entries: Array<{ modelKey: string; instance: { group: import('three').Group } }>
        }
      }
    ).__modelGallery
    const object = gallery.entries
      .find((entry) => entry.modelKey === 'carnival-game-street')!
      .instance.group.getObjectByName('carnival-thrown-ball')!
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    await frame()
    await frame()
    const start = object.position.toArray()
    for (let i = 0; i < 5; i++) await frame()
    return [start, object.position.toArray()]
  })
  expect(poses[0]).toEqual(poses[1])
})
