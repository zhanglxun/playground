/* global console */
// 选场景页的世界封面：每个主题同光照（正午）、主题默认机位的截图。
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
    ]
// 默认机位对「初始公园偏空」的主题（城市类）不够好看：改为框住地标。
// offset = 主题 initialPosition - initialTarget，保持原有视角方向，只换注视点与缩放。
const FRAMING = {
  sydney: { target: [-30, 0, -30], offset: [74, 70, 74], zoom: 1.7 },
  guangzhou: { target: [26, 14, -22], offset: [74, 70, 74], zoom: 1.1 },
  paris: { target: [58, 0, 6], offset: [0, 96, 112], zoom: 1.0 },
  egypt: { target: [-4, 0, -6], offset: [80, 78, 90], zoom: 1.6 },
}
function frameQuery(id) {
  const f = FRAMING[id]
  if (!f) return ''
  const pos = f.target.map((v, i) => v + f.offset[i])
  return `&pos=${pos.join(',')}&target=${f.target.join(',')}&zoom=${f.zoom}`
}
const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=metal', '--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1200, height: 750 } })
const errors = []
page.on('pageerror', (e) => errors.push(`${e.message}`))
for (const id of ids) {
  await page.goto(
    `http://127.0.0.1:5173/theme-scene-preview.html?theme=${id}&hour=13&freeze=1&time=6${frameQuery(id)}`,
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
