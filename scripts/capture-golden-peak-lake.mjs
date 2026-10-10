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
  // 开场镜头：主题配置的机位与缩放。
  ['default', '', [1536, 1024]],
  // 全景：整个山谷加四周森林坡。
  ['overview', 'zoom=1', [1536, 1024]],
  // 环绕一周：看峰的背面、侧面与地图边缘（镜头不限制旋转）。
  ['orbit-east', 'pos=250,210,-80&target=10,0,-60&zoom=1.2', [1536, 1024]],
  ['orbit-north', 'pos=-20,210,-320&target=10,0,-60&zoom=1.2', [1536, 1024]],
  ['orbit-west', 'pos=-270,210,-30&target=10,0,-60&zoom=1.2', [1536, 1024]],
  // 退台圆顶山：岩块一级级往上退、每级台面一排树（概念图 02）。
  ['massif', 'pos=10,140,90&target=-55,32,-92&zoom=2.4', [1536, 1024]],
  // 瀑布、隧道口与横过湖北端的拱桥（概念图 03）。
  ['bridge', 'pos=30,80,40&target=-18,12,-66&zoom=4', [1536, 1024]],
  // 湖东岸的台地小镇与车站（概念图 04）。
  ['village', 'pos=110,90,30&target=48,8,-55&zoom=3.4', [1536, 1024]],
  // 车站往东、路堑与东隧道口。
  ['transit', 'pos=120,110,10&target=64,14,-82&zoom=3.4', [1536, 1024]],
  // 尖峰群、雪坡与中间站。
  ['horn', 'pos=150,150,20&target=72,45,-118&zoom=2.6', [1536, 1024]],
  // 两段索道：第二段在两座山顶之间几乎水平地拉过峡谷。
  ['ropeway', 'pos=40,170,90&target=0,52,-108&zoom=1.9', [1536, 1024]],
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
