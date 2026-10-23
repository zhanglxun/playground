/* global console, document */
// 黑沙火山岸的渲染基准（开发服务器运行时）：node scripts/bench-black-sand.mjs
// 每个机位连续渲染 BENCH 帧（缺省 60），每帧读回一个像素逼 GPU 画完，报平均毫秒、
// 真实绘制次数与三角面。GPU=1 时尝试用本机 GPU（Metal），否则是软件渲染——两者只能各自前后对比。
import { chromium } from 'playwright'
import process from 'node:process'

const frames = process.env.BENCH ?? '60'
const golden = process.env.THEME === 'golden-peak-lake'
const views = golden
  ? [
      ['default', ''],
      ['overview', 'zoom=1'],
      ['village', 'pos=110,90,30&target=48,8,-55&zoom=3.4'],
      ['horn', 'pos=150,150,20&target=72,45,-118&zoom=2.6'],
    ]
  : [
      ['overview', 'zoom=1.3'],
      ['beach', 'pos=30,120,215&target=-6,0,86&zoom=5.2'],
      ['headland', 'pos=-50,120,215&target=-88,4,82&zoom=3.4'],
    ]
const args =
  process.env.GPU === '1' ? ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'] : []
const browser = await chromium.launch({ headless: true, args })
for (const [name, query] of views) {
  const page = await browser.newPage({ viewport: { width: 1536, height: 1024 } })
  await page.goto(
    `http://127.0.0.1:${process.env.PORT ?? 5173}/theme-scene-preview.html?theme=${process.env.THEME ?? 'black-sand-coast'}&hour=15&time=3&bench=${frames}&preset=${process.env.PRESET ?? '1'}&hide=${encodeURIComponent(process.env.HIDE ?? '')}&${query}`,
    { waitUntil: 'networkidle' },
  )
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.benchMs, null, {
    timeout: 180000,
  })
  const data = await page.evaluate(() => ({ ...document.querySelector('canvas').dataset }))
  console.log(
    name.padEnd(9),
    `${data.benchMs} ms`,
    `calls ${data.benchCalls}`,
    `tris ${data.benchTriangles}`,
    data.benchGpu,
  )
  await page.close()
}
await browser.close()
