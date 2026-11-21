/* global console */
// 登录页静帧：珊瑚秘湾在晨/昼/昏/夜四个时段的同机位截图（实时 3D 场景淡入前的占位，也是降级形态）。
// 用法：先 `npm run dev`，再 `node scripts/bake-login-stills.mjs`。
import { chromium } from 'playwright'
import process from 'node:process'
const out = 'src/assets/login'
const shots = [
  ['day', 13],
  ['dusk', 17.2],
  ['night', 21.5],
  ['dawn', 6.6],
]
const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=metal', '--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
for (const [name, hour] of shots) {
  await page.goto(
    `http://127.0.0.1:5173/theme-scene-preview.html?theme=coral-cove&hour=${hour}&zoom=1.12&target=-6,0,-9&freeze=1&time=4`,
    { waitUntil: 'networkidle' },
  )
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${out}/${name}.png` })
}
console.log({ errors })
await browser.close()
if (errors.length) process.exitCode = 1
