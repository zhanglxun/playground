/* global console */
// 黑沙火山岸样板的固定机位截图（开发服务器运行时，缺省 5173，可用 PORT 指定）：
//   node scripts/capture-black-sand.mjs <轮次名>
// HOUR 指定时刻（缺省 15），TIME 指定动画秒数（缺省 3；浪的相位由它决定）。
// 只开这一个场景、几张静态图，截完即关浏览器；图落在 art/Black-Sand-Beach/previews/。
import { chromium } from 'playwright'
import process from 'node:process'

const output = 'art/Black-Sand-Beach/previews'
const tag = process.argv[2] ?? 'capture'
const hour = process.env.HOUR ?? '15'
const time = process.env.TIME ?? '3'
const only = process.env.VIEWS?.split(',')
const views = [
  // 与 concept-01 同构图：从南边看全岛。
  ['overview', 'zoom=1.7', [1536, 1024]],
  // 与 concept-03 同构图：黑沙滩近景。
  ['beach', 'pos=30,120,215&target=-6,0,86&zoom=5.2', [1536, 1024]],
  ['beach-wide', 'pos=40,150,240&target=0,0,80&zoom=2.6', [1536, 1024]],
].filter(([name]) => !only || only.includes(name))
const browser = await chromium.launch({ headless: true })
const errors = []
for (const [name, query, [width, height]] of views) {
  const page = await browser.newPage({ viewport: { width, height } })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(
    `http://127.0.0.1:${process.env.PORT ?? 5173}/theme-scene-preview.html?theme=black-sand-coast&hour=${hour}&time=${time}&${query}`,
    { waitUntil: 'networkidle' },
  )
  await page.waitForTimeout(700)
  await page.screenshot({ path: `${output}/${tag}-${name}.png` })
  await page.close()
}
await browser.close()
console.log({ errors })
if (errors.length) process.exitCode = 1
