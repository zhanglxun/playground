/* global console */
import { chromium } from 'playwright'
import fs from 'node:fs'
import process from 'node:process'
const output = 'art/cliff-fortress/previews'
const stage = process.argv[2] ?? '01'
if (!/^\d{2}$/.test(stage)) throw new Error('Expected two-digit stage')
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
const views = [
  ['lighthouse', 'pos=42,48,104&target=-8,7,43&zoom=3.7'],
  ['reverse', 'pos=-68,42,78&target=-8,7,43&zoom=3.7'],
  // 村湾：概念图里信息最密的一块，单独给一个机位。
  ['bay', 'pos=46,40,72&target=3,7,16&zoom=4.2'],
  ['overview', 'zoom=1.08'],
]
for (const [name, query] of views) {
  await page.goto(
    'http://127.0.0.1:5173/theme-scene-preview.html?theme=cliff-fortress&hour=16&' + query,
    { waitUntil: 'networkidle' },
  )
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${output}/runtime-refinement-${stage}-${name}.png` })
}
const cost = await page.evaluate(async () => {
  const { CLIFF_FORTRESS_THEME: t } =
    await import('/src/themes/cliffFortress/cliffFortressTheme.ts')
  const { summarizeSceneCost } = await import('/src/rendering/sceneCost.ts')
  const w = t.createWorld(t.world)
  // 地形网格是异步加载的；不等 `ready` 统计到的只有水体和飞机。
  await w.ready
  const c = summarizeSceneCost(w.root)
  w.dispose()
  return c
})
fs.writeFileSync(
  `art/cliff-fortress/exports/refinement-${stage}-browser-report.json`,
  JSON.stringify(
    {
      errors,
      cost,
      views,
      hour: 16,
      viewport: [1600, 1000],
      note: 'Software rendering, not target GPU FPS evidence; animation time not frozen.',
    },
    null,
    2,
  ) + '\n',
)
console.log({ errors, cost })
await browser.close()
if (errors.length) process.exitCode = 1
