/* global console, document */
// 金峰镜湖的固定机位截图（开发服务器运行时，缺省 5173，可用 PORT 指定）：
//   node scripts/capture-golden-peak-lake.mjs <轮次名>
// HOUR 指定时刻（缺省 15），TIME 指定动画秒数（缺省 3），VIEWS 只截其中几张（逗号分隔），GPU=1 用本机 GPU。
// 只开这一个场景、几张静态图，截完即关浏览器；图落在 art/golden-peak-lake/previews/。
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import process from 'node:process'

const output = 'art/golden-peak-lake/previews'
mkdirSync(output, { recursive: true })
const tag = process.argv[2] ?? 'capture'
const hour = process.env.HOUR ?? '15'
const time = process.env.TIME ?? '3'
const only = process.env.VIEWS?.split(',')
const views = [
  // 开场镜头：主题配置的机位与缩放，从入口一直装到尖峰顶。
  ['default', '', [1536, 1024]],
  ['legacy-default', 'pos=46,210,150&target=12,0,-90&zoom=1.75', [1536, 1024]],
  ['village', 'pos=105,65,35&target=48,3,-45&zoom=6', [1536, 1024]],
  ['train-side', 'pos=38,38,-47&target=6,13,-92&zoom=7', [1536, 1024]],
  // 全景：整个山谷加四周森林坡。
  ['overview', 'zoom=1', [1536, 1024]],
  // 环绕一周：看峰的背面、侧面与地图边缘（镜头不限制旋转）。
  ['orbit-east', 'pos=250,210,-80&target=10,0,-60&zoom=1.2', [1536, 1024]],
  ['orbit-north', 'pos=-20,210,-320&target=10,0,-60&zoom=1.2', [1536, 1024]],
  ['orbit-west', 'pos=-270,210,-30&target=10,0,-60&zoom=1.2', [1536, 1024]],
  // 交通：车站月台、拱桥与两个隧道口；索道两段。
  ['transit', 'pos=110,120,40&target=34,14,-84&zoom=3.6', [1536, 1024]],
  ['east-portal', 'pos=30,60,-20&target=73,16,-94&zoom=9', [1536, 1024]],
  ['ropeway', 'pos=120,170,60&target=30,40,-96&zoom=2.4', [1536, 1024]],
  // 尖峰近景：岩面、雪、肩部中间站与旗云。
  ['horn', 'pos=150,150,60&target=82,46,-112&zoom=3.4', [1536, 1024]],
  // 墙与瀑布近一点；峡谷口拱桥与小镇。
  ['wall', 'pos=10,150,120&target=-40,20,-80&zoom=2.8', [1536, 1024]],
  ['gorge', 'pos=60,120,80&target=20,8,-80&zoom=4.5', [1536, 1024]],
].filter(([name]) => !only || only.includes(name))
// GPU=1：走本机 GPU（Metal）。时间参数 TIME 较大时预览要实时跑到那一刻，软件渲染会慢到几分钟一张。
const args =
  process.env.GPU === '1' ? ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'] : []
const browser = await chromium.launch({ headless: true, args })
const errors = []
for (const [name, query, [width, height]] of views) {
  const page = await browser.newPage({ viewport: { width, height } })
  page.on('pageerror', (e) => errors.push(e.message))
  // 着色器编译失败不会抛 pageerror，只在控制台报错——漏看的话整块网格静默消失。
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 300))
  })
  await page.goto(
    `http://127.0.0.1:${process.env.PORT ?? 5173}/theme-scene-preview.html?theme=golden-peak-lake&preset=1&hour=${hour}&time=${time}&freeze=1&${query}`,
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
