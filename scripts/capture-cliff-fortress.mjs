/* global console */
// 崖岛要塞的固定机位截图（开发服务器运行时，缺省 5173，可用 PORT 指定）：node scripts/capture-cliff-fortress.mjs <轮次名>
// 只开这一个场景、几张静态图，截完即关浏览器；图落在 art/cliff-fortress/previews/。
import { chromium } from 'playwright'
import process from 'node:process'

const output = 'art/cliff-fortress/previews'
const tag = process.argv[2] ?? 'capture'
const hour = process.env.HOUR ?? '16'
const views = [
  // 与概念图 concept-v03-rock-02 同构图：-z 在上、+x 在右的竖版俯视全岛。
  ['top', 'pos=14,260,120&target=12,0,-8&zoom=0.64', [800, 1200]],
  ['overview', 'zoom=1.08', [1600, 1000]],
  ['lighthouse', 'pos=42,48,104&target=-8,7,43&zoom=3.7', [1600, 1000]],
  ['bay', 'pos=46,40,72&target=3,7,16&zoom=4.2', [1600, 1000]],
  ['fort', 'pos=100,50,70&target=40,6,22&zoom=3.2', [1600, 1000]],
  ['outer', 'pos=60,45,-40&target=0,6,-95&zoom=3', [1600, 1000]],
]
const browser = await chromium.launch({ headless: true })
const errors = []
for (const [name, query, [width, height]] of views) {
  const page = await browser.newPage({ viewport: { width, height } })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(
    `http://127.0.0.1:${process.env.PORT ?? 5173}/theme-scene-preview.html?theme=cliff-fortress&hour=${hour}&time=3&${query}`,
    { waitUntil: 'networkidle' },
  )
  await page.waitForTimeout(700)
  await page.screenshot({ path: `${output}/${tag}-${name}.png` })
  await page.close()
}
await browser.close()
console.log({ errors })
if (errors.length) process.exitCode = 1
