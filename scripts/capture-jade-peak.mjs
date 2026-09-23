/* global console */
import { chromium } from 'playwright'
import fs from 'node:fs'
import process from 'node:process'
const output = 'art/jade-peak/previews'
const stage = process.argv[2] ?? 'A'
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
// 显式机位：主题里的 initialPosition 会被 min/maxPolarAngle 夹取，框不准。
const views = [
  ['overview', 'pos=140,390,180&target=0,4,0&zoom=1.02'],
  ['peak', 'pos=85,155,130&target=0,18,0&zoom=1.9'],
  ['reef', 'pos=70,85,250&target=0,0,118&zoom=2.2'],
  // 水上度假区：C6 的验收机位。
  ['resort', 'pos=150,90,60&target=95,0,-60&zoom=5.5'],
]
for (const [name, query] of views) {
  await page.goto(
    `http://127.0.0.1:5173/theme-scene-preview.html?theme=jade-peak&hour=13&${query}`,
    { waitUntil: 'networkidle' },
  )
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${output}/stage${stage}-${name}.png` })
}
const cost = await page.evaluate(async () => {
  const { JADE_PEAK_THEME: t } = await import('/src/themes/jadePeak/jadePeakTheme.ts')
  const { summarizeSceneCost } = await import('/src/rendering/sceneCost.ts')
  const w = t.createWorld(t.world)
  await w.ready
  const c = summarizeSceneCost(w.root)
  w.dispose()
  return c
})
fs.writeFileSync(
  `${output}/stage${stage}-report.json`,
  JSON.stringify({ errors, cost, views }, null, 2) + '\n',
)
console.log({ errors, cost })
await browser.close()
if (errors.length) process.exitCode = 1
