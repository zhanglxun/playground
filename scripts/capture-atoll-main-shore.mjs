/* global document, console */
import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
const destination = 'docs/design/reviews/atoll-upgrade-assessment/main-shore-polish'
await mkdir(destination, { recursive: true })
const browser = await chromium.launch({ headless: false })
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  deviceScaleFactor: 1,
})
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('404')) errors.push(m.text())
})
const base = 'http://127.0.0.1:5182/theme-scene-preview.html?theme=atoll-lagoon'
for (const [name, query] of [
  ['after', '&hour=13&target=1,0,49&zoom=5'],
  ['overview', '&hour=13'],
  ['low-angle', '&hour=13&target=1,0,49&pos=100,38,150&zoom=5'],
  ['cloudy', '&hour=13&weather=cloudy&target=1,0,49&zoom=5'],
  ['night', '&hour=22&target=1,0,49&zoom=5'],
]) {
  await page.goto(base + query)
  await page.waitForTimeout(1800)
  await page.screenshot({ path: `${destination}/${name}.png` })
}
const report = await page.evaluate(async () => {
  const { ATOLL_LAGOON_THEME } = await import('/src/themes/atollLagoon/atollLagoonTheme.ts')
  const { createAtollLagoonWorld } =
    await import('/src/themes/atollLagoon/createAtollLagoonWorld.ts')
  const { summarizeSceneCost } = await import('/src/rendering/sceneCost.ts')
  const world = createAtollLagoonWorld(ATOLL_LAGOON_THEME.world)
  world.update(120)
  const cost = summarizeSceneCost(world.root)
  world.dispose()
  const gl = document.querySelector('canvas').getContext('webgl2')
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  return {
    cost,
    gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
  }
})
const recording = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  recordVideo: { dir: `${destination}/recordings`, size: { width: 1440, height: 1000 } },
})
const videoPage = await recording.newPage()
await videoPage.goto(base + '&hour=13&target=1,0,49&zoom=5')
await videoPage.waitForTimeout(12000)
await recording.close()
await videoPage.video().saveAs(`${destination}/shore.webm`)
await videoPage.video().delete()
await writeFile(
  `${destination}/report.json`,
  JSON.stringify(
    { ...report, errors, viewport: [1440, 1000], dpr: 1, animationFrozen: false },
    null,
    2,
  ),
)
console.log(JSON.stringify({ ...report, errors }))
await browser.close()
