/* global console, document */
import { chromium } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import process from 'node:process'
const browser = await chromium.launch({ headless: false })
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  deviceScaleFactor: 1,
})
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push({ text: m.text(), location: m.location() })
})
const destination = process.argv[2] ?? 'docs/design/reviews/atoll-upgrade-assessment'
for (const [name, query] of [
  ['after-overview', ''],
  ['after-north', '&target=-1.575,0,-92.093&zoom=3'],
  ['after-east', '&target=89.1,0,.964&zoom=4'],
  ['after-southwest', '&target=-69.3,0,50.4&zoom=4'],
  ['after-hotel', '&target=44.568,1,10.3&zoom=4'],
  ['after-entrance', '&target=1,1,49&zoom=6'],
  ['after-lighthouse', '&target=-47.328,4,-30.81&zoom=5'],
  ['after-boat', '&target=65,0,29&zoom=8'],
  ['after-night', ''],
]) {
  await page.goto(
    `http://127.0.0.1:5182/theme-scene-preview.html?theme=atoll-lagoon&hour=${name === 'after-night' ? 22 : 13}${query}`,
  )
  await page.waitForTimeout(1800)
  await page.screenshot({ path: `${destination}/${name}.png` })
}
const report = {
  errors,
  gpu: await page.evaluate(() => {
    const gl = document.querySelector('canvas').getContext('webgl2')
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
  }),
  cost: await page.evaluate(async () => {
    const { ATOLL_LAGOON_THEME } = await import('/src/themes/atollLagoon/atollLagoonTheme.ts')
    const { createAtollLagoonWorld } =
      await import('/src/themes/atollLagoon/createAtollLagoonWorld.ts')
    const { summarizeSceneCost } = await import('/src/rendering/sceneCost.ts')
    const runtime = createAtollLagoonWorld(ATOLL_LAGOON_THEME.world)
    runtime.update(120)
    const cost = summarizeSceneCost(runtime.root)
    runtime.dispose()
    return cost
  }),
}
console.log(JSON.stringify(report))
await writeFile(`${destination}/after-capture-report.json`, JSON.stringify(report, null, 2))
const videoContext = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  recordVideo: { dir: `${destination}/recordings`, size: { width: 1440, height: 1000 } },
})
const videoPage = await videoContext.newPage()
await videoPage.goto(
  'http://127.0.0.1:5182/theme-scene-preview.html?theme=atoll-lagoon&hour=13&target=89.1,0,.964&zoom=4',
)
await videoPage.waitForTimeout(10000)
await videoContext.close()
await videoPage.video().saveAs(`${destination}/after-shore-and-fish.webm`)
await videoPage.video().delete()
await browser.close()
