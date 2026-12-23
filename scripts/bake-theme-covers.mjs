/* global console */
// 选场景页的世界封面：默认正午光照、主题默认机位的截图；个别主题在 FRAMING 里改取景或时刻。
// 用法：先 `npm run dev`，再 `node scripts/bake-theme-covers.mjs [themeId ...]`。
import { chromium } from 'playwright'
import fs from 'node:fs'
import process from 'node:process'
const out = 'src/assets/theme-covers'
fs.mkdirSync(out, { recursive: true })
const ids = process.argv.slice(2).length
  ? process.argv.slice(2)
  : [
      'coral-cove',
      'coral-archipelago',
      'jade-peak',
      'atoll-lagoon',
      'sydney',
      'guangzhou',
      'paris',
      'egypt',
      'new-zealand',
      'glacier-aurora',
      'red-rock-canyon',
      'black-sand-coast',
      'golden-peak-lake',
      'cliff-fortress',
      'tidal-flats',
      'whale-isle',
    ]
// 默认机位对「初始公园偏空」的主题（城市类）不够好看：改为框住地标。
// offset = 主题 initialPosition - initialTarget，保持原有视角方向，只换注视点与缩放。
const FRAMING = {
  sydney: { target: [-30, 0, -30], offset: [74, 70, 74], zoom: 1.7 },
  guangzhou: { target: [26, 14, -22], offset: [74, 70, 74], zoom: 1.1 },
  paris: { target: [58, 0, 6], offset: [0, 96, 112], zoom: 1.0 },
  egypt: { target: [-4, 0, -6], offset: [80, 78, 90], zoom: 1.6 },
  // 2026-11-24：自然类主题按 1.18.1 遗留补取景。岛太小的拉近，被裁的退远，招牌在傍晚的换时刻。
  'atoll-lagoon': { target: [0, 0, 0], offset: [120, 120, 150], zoom: 1.7 },
  'glacier-aurora': { target: [0, 8, 0], offset: [175, 83, 210], zoom: 1.8 },
  'black-sand-coast': { target: [-6, 0, 18], offset: [36, 210, 240], zoom: 1.5, hour: 17.8 },
  'new-zealand': { target: [22, 0, 70], offset: [74, 82, 84], zoom: 0.75 },
  'red-rock-canyon': { target: [1.5, 0, -21.5], offset: [82, 78, 82], zoom: 1.15 },
  // 金峰镜湖的招牌是傍晚日照金山，镜头压低、框住盐沼—潮沟—栈桥—灯塔岛。
  'golden-peak-lake': { hour: 17.5 },
  // 潮汐滩涂的招牌是 15 点低潮：潮沟全露、湿泥映着午后暖天色（2026-12-02），镜头压低、框住盐沼—潮沟—栈桥—灯塔岛。
  'tidal-flats': { target: [30, 0, 0], offset: [70, 110, 230], zoom: 2.6, hour: 15 },
  // 鲸屿：整座岛入画、不剧透岛下面是什么；上午的光最清爽。
  'whale-isle': { target: [2, 0, 14], offset: [-60, 150, 214], zoom: 1.85, hour: 10.5 },
}
function frameQuery(id) {
  const f = FRAMING[id]
  if (!f?.target) return ''
  const pos = f.target.map((v, i) => v + f.offset[i])
  return `&pos=${pos.join(',')}&target=${f.target.join(',')}&zoom=${f.zoom}`
}
const coverHour = (id) => FRAMING[id]?.hour ?? 13
const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=metal', '--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1200, height: 750 } })
const errors = []
page.on('pageerror', (e) => errors.push(`${e.message}`))
for (const id of ids) {
  await page.goto(
    `http://127.0.0.1:5173/theme-scene-preview.html?theme=${id}&hour=${coverHour(id)}&freeze=1&time=6${frameQuery(id)}`,
    {
      waitUntil: 'networkidle',
    },
  )
  await page.waitForTimeout(2200)
  await page.screenshot({ path: `${out}/${id}.jpg`, type: 'jpeg', quality: 74 })
  console.log('baked', id)
}
console.log({ errors })
await browser.close()
