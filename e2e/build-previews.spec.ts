import { mkdir, writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('all 30 facilities, 74 decoration combinations and 20 skins render through actual preview pipeline', async ({
  page,
}) => {
  test.setTimeout(180_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  const report = await page.evaluate(async () => {
    const path = '/e2e/helpers/buildPreviewAudit.ts'
    const { auditBuildPreviews } = (await import(
      path
    )) as typeof import('./helpers/buildPreviewAudit')
    return auditBuildPreviews()
  })
  await mkdir('output/build-preview-evidence', { recursive: true })
  await writeFile(
    'output/build-preview-evidence/results.json',
    JSON.stringify({ results: report.results, resources: report.resources, errors }, null, 2),
  )
  for (let start = 0; start < report.pictures.length; start += 12) {
    await page.evaluate(
      (pictures) => {
        document.head.innerHTML = ''
        document.body.style.cssText = 'margin:0;display:block'
        document.body.innerHTML =
          '<main id="atlas" style="display:grid;grid-template-columns:repeat(4,320px);gap:0;background:#f5f8ef;color:#234;font:12px sans-serif"></main>'
        const atlas = document.getElementById('atlas')!
        for (const picture of pictures) {
          const card = document.createElement('section')
          const image = document.createElement('img')
          image.src = picture.image
          image.width = 320
          image.height = 240
          const label = document.createElement('div')
          label.textContent = `${picture.id} · ${picture.theme}`
          label.style.cssText = 'height:30px;padding:4px;box-sizing:border-box'
          card.append(image, label)
          atlas.append(card)
        }
      },
      report.pictures.slice(start, start + 12),
    )
    await page.locator('#atlas img').first().waitFor()
    await page.locator('#atlas').screenshot({
      timeout: 15000,
      animations: 'disabled',
      path: `output/build-preview-evidence/atlas-${String(start / 12 + 1).padStart(2, '0')}.png`,
    })
  }
  expect(errors).toEqual([])
  expect(report.results.filter((row) => !row.passed)).toEqual([])
  expect(report.results.filter((row) => row.kind === 'facility')).toHaveLength(30)
  expect(report.results.filter((row) => row.kind === 'decoration')).toHaveLength(74)
  expect(report.results.filter((row) => row.kind === 'skin')).toHaveLength(20)
  // One module-level glow sprite quad/texture is shared across all models.
  expect(report.resources.geometries).toBeLessThanOrEqual(1)
  expect(report.resources.textures).toBeLessThanOrEqual(1)
})
