/* global console, document */
/**
 * 鲸屿第一关自查截图：只开这一个场景、固定机位，截完就关。
 * 用法：node scripts/capture-whale-isle.mjs <输出目录> [机位名,机位名…]（需要先起 vite，端口用 PORT 指定）。
 */
import { chromium } from 'playwright'
import fs from 'node:fs'
import process from 'node:process'

const output = process.argv[2] ?? 'art/whale-isle/previews'
const only = process.argv[3]?.split(',')
const port = process.env.PORT ?? '5199'
const views = {
  // 第二版：默认镜头就框着渔村和海湾。
  home: 'hour=13&time=20',
  street: 'hour=13&time=20&target=20,3,30&zoom=5.2',
  pier: 'hour=13&time=20&target=20,0,66&zoom=5.2',
  nets: 'hour=13&time=20&target=0,2,46&zoom=8',
  slip: 'hour=13&time=20&target=46,2,48&zoom=8',
  spring: 'hour=13&time=20&target=-32,6,-20&zoom=6.4',
  camp: 'hour=13&time=20&target=-54,1,46&zoom=6',
  cape: 'hour=13&time=20&target=72,3,8&zoom=5.4',
  springNight: 'hour=21&time=20&target=-32,6,-20&zoom=6.4',
  campNight: 'hour=21&time=20&target=-54,1,46&zoom=6',
  evening: 'hour=16.8&time=20',
  lamps: 'hour=21&time=20',
  asleep: 'hour=13&time=20&target=4,0,26&zoom=1.06',
  tail: 'hour=13&whale=wake&time=12.8',
  spout: 'hour=13&whale=wake&time=7.9',
  cruise: 'hour=13&whale=wake&time=50',
  dusk: 'hour=16.8&whale=wake&time=12.8',
}
fs.mkdirSync(output, { recursive: true })
const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
})
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
for (const [name, query] of Object.entries(views)) {
  if (only && !only.includes(name)) continue
  await page.goto(
    `http://127.0.0.1:${port}/theme-scene-preview.html?theme=whale-isle&freeze=1&${query}`,
    { waitUntil: 'load' },
  )
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.previewTime)
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${output}/${name}.png` })
}
await browser.close()
console.log(errors.length ? errors.slice(0, 6).join('\n').slice(0, 3000) : 'no errors')
if (errors.length) process.exitCode = 1
