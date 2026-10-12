/* global document */
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import process from 'node:process'
import { URLSearchParams } from 'node:url'

const tag = process.argv[2] ?? 'r4-final'
const output = `art/golden-peak-lake/previews/${tag}`
mkdirSync(output, { recursive: true })
const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'],
})
const target = [-5, 30, -100]
const radius = Math.hypot(24, 299)
const views = [
  { name: 'default', query: '' },
  ...[32, 45, 60].map((angle) => ({
    name: `front-${angle}`,
    query: `pos=19,${30 + radius * Math.tan((angle * Math.PI) / 180)},199&target=${target}&zoom=1.6`,
  })),
  { name: 'east-45', query: 'pos=295,330,-100&target=-5,30,-100&zoom=1.6' },
  { name: 'back-45', query: 'pos=-5,330,-400&target=-5,30,-100&zoom=1.6' },
  { name: 'top', query: 'pos=-5,330,-99&target=-5,30,-100&zoom=1.6' },
  { name: 'massif', query: 'pos=10,140,90&target=-55,32,-92&zoom=2.4' },
  { name: 'horn', query: 'pos=150,150,20&target=72,45,-118&zoom=2.1' },
  { name: 'dusk', query: 'hour=17.625' },
  { name: 'train-moving', query: 'time=15' },
]
const errors = []
const records = []
let cost
try {
  for (const view of views) {
    const page = await browser.newPage({
      viewport: { width: 1536, height: 1024 },
      deviceScaleFactor: 1,
    })
    page.on('pageerror', (e) => errors.push({ view: view.name, message: e.message }))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push({ view: view.name, message: m.text().slice(0, 500) })
    })
    const params = new URLSearchParams('theme=golden-peak-lake&preset=1&hour=15&time=3&freeze=1')
    for (const [key, value] of new URLSearchParams(view.query)) params.set(key, value)
    const url = `http://127.0.0.1:${process.env.PORT ?? 5173}/theme-scene-preview.html?${params}`
    await page.goto(url, { waitUntil: 'networkidle' })
    await page.waitForFunction(
      (expected) => document.querySelector('canvas')?.dataset.previewTime === expected,
      params.get('time'),
    )
    await page.waitForTimeout(200)
    await page.screenshot({ path: `${output}/${view.name}.png` })
    if (view.name === 'default')
      cost = await page.evaluate(async () => {
        const { GOLDEN_PEAK_LAKE_THEME: theme } =
          await import('/src/themes/goldenPeakLake/goldenPeakLakeTheme.ts')
        const { summarizeSceneCost } = await import('/src/rendering/sceneCost.ts')
        const { goldenPeakBuildableStats } =
          await import('/src/themes/goldenPeakLake/goldenPeakLakeTerrain.ts')
        const world = theme.createWorld(theme.world)
        world.update(3)
        const mountainTriangles = { massif: 0, horn: 0 }
        world.root.traverse((node) => {
          if (!node.isMesh || !node.geometry) return
          const triangles = node.geometry.index
            ? node.geometry.index.count / 3
            : node.geometry.getAttribute('position').count / 3
          if (node.name === '巨墙 · 退台圆顶') mountainTriangles.massif = triangles
          if (node.name === '尖峰 · 主脊与雪槽') mountainTriangles.horn = triangles
        })
        const result = {
          scene: summarizeSceneCost(world.root),
          buildable: goldenPeakBuildableStats(),
          mountainTriangles,
          camera: theme.world.camera,
        }
        world.dispose()
        return result
      })
    records.push({ name: view.name, url })
    await page.close()
    process.stdout.write(`Captured ${view.name}\n`)
  }
  if (process.argv.includes('--video')) {
    const context = await browser.newContext({
      viewport: { width: 1536, height: 1024 },
      deviceScaleFactor: 1,
      recordVideo: { dir: output, size: { width: 1536, height: 1024 } },
    })
    const page = await context.newPage()
    page.on('pageerror', (e) => errors.push({ view: 'motion', message: e.message }))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push({ view: 'motion', message: m.text().slice(0, 500) })
    })
    const url = `http://127.0.0.1:${process.env.PORT ?? 5173}/theme-scene-preview.html?theme=golden-peak-lake&preset=1&hour=15&time=12`
    await page.goto(url, { waitUntil: 'networkidle' })
    await page.waitForTimeout(12000)
    const video = page.video()
    await context.close()
    await video.saveAs(`${output}/runtime-motion.webm`)
    await video.delete()
    records.push({ name: 'runtime-motion', url, durationAfterLoadSeconds: 12 })
    process.stdout.write('Captured runtime motion (not a frame-rate benchmark)\n')
  }
} finally {
  await browser.close()
  writeFileSync(
    `${output}/metadata.json`,
    JSON.stringify(
      {
        capturedAt: new Date().toISOString(),
        baseRevision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
        workingTree: true,
        viewport: [1536, 1024],
        dpr: 1,
        projection: 'orthographic',
        cost,
        views: records,
        errors,
      },
      null,
      2,
    ) + '\n',
  )
}
if (errors.length) throw new Error(JSON.stringify(errors))
