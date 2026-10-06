/* global console, document */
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
  ['overview', 'zoom=1.3', [1536, 1024]],
  // 与 concept-03 同构图：黑沙滩近景。
  ['beach', 'pos=30,120,215&target=-6,0,86&zoom=5.2', [1536, 1024]],
  ['beach-wide', 'pos=40,150,240&target=0,0,80&zoom=2.6', [1536, 1024]],
  // 浪的特写：碎浪卷与冲刷前缘，看泡沫的体积与孔。
  ['surf-close', 'pos=30,120,229&target=-6,0,100&zoom=12', [1536, 1024]],
  // 与 concept-04 同构图：石柱岬角与两根海蚀柱。
  ['headland', 'pos=-50,120,215&target=-88,4,82&zoom=3.4', [1536, 1024]],
  ['headland-low', 'pos=-150,55,180&target=-83,5,85&zoom=3.4', [1536, 1024]],
  ['rocky-coast', 'pos=-170,70,15&target=-101,2,-28&zoom=5', [1536, 1024]],
  // 与 concept-05 同构图：东侧熔岩入海。
  ['lava', 'pos=135,110,150&target=108,2,16&zoom=4', [1536, 1024]],
  ['flora', 'pos=70,30,-20&target=40,4,-60&zoom=16', [1536, 1024]],
  // 平地岩组近景。
  ['outcrop', 'pos=30,60,60&target=8,3,44&zoom=7', [1536, 1024]],
  // 火山近景。
  ['volcano', 'pos=30,140,110&target=-4,12,-68&zoom=3', [1536, 1024]],
].filter(([name]) => !only || only.includes(name))
const browser = await chromium.launch({ headless: true })
const errors = []
for (const [name, query, [width, height]] of views) {
  const page = await browser.newPage({ viewport: { width, height } })
  page.on('pageerror', (e) => errors.push(e.message))
  // 着色器编译失败不会抛 pageerror，只在控制台报错——漏看的话整块网格静默消失。
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 300))
  })
  await page.goto(
    `http://127.0.0.1:${process.env.PORT ?? 5173}/theme-scene-preview.html?theme=black-sand-coast&hour=${hour}&time=${time}&freeze=1&${query}`,
    { waitUntil: 'networkidle' },
  )
  await page.waitForFunction(
    (expected) => document.querySelector('canvas')?.dataset.previewTime === expected,
    String(Number(time)),
  )
  await page.waitForTimeout(200)
  await page.screenshot({ path: `${output}/${tag}-${name}.png` })
  await page.close()
}
await browser.close()
console.log({ errors })
if (errors.length) process.exitCode = 1
