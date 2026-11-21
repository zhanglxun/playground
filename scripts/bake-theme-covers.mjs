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
const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=metal', '--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1200, height: 750 } })
const errors = []
page.on('pageerror', (e) => errors.push(`${e.message}`))
for (const id of ids) {
  await page.goto(
    `http://127.0.0.1:5173/theme-scene-preview.html?theme=${id}&hour=13&freeze=1&time=6`,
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
