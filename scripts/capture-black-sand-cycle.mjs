/* global console, document, window, CustomEvent */
// Deterministic sampled animation evidence, not a realtime performance benchmark.
import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
import process from 'node:process'
const output = `art/Black-Sand-Beach/previews/${process.argv[2] ?? 'cycle'}`
const view =
  process.env.VIEW === 'rocky-coast'
    ? 'pos=-170,70,15&target=-101,2,-28&zoom=5'
    : 'pos=30,120,215&target=-6,0,86&zoom=5.2'
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1152, height: 768 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
await page.goto(
  `http://127.0.0.1:${process.env.PORT ?? 5173}/theme-scene-preview.html?theme=black-sand-coast&hour=15&time=0&freeze=1&${view}`,
  { waitUntil: 'networkidle' },
)
const times = [...Array.from({ length: 37 }, (_, i) => i / 4), 35.9, 36, 39.15, 44.9, 45, 45.1]
for (const [i, time] of times.entries()) {
  await page.evaluate(
    (time) => window.dispatchEvent(new CustomEvent('theme-preview-seek', { detail: time })),
    time,
  )
  await page.waitForFunction(
    (time) => document.querySelector('canvas')?.dataset.previewTime === String(time),
    time,
  )
  await page.screenshot({ path: `${output}/frame-${String(i).padStart(3, '0')}.png` })
}
await browser.close()
console.log({ frames: times.length, times, errors })
if (errors.length) process.exitCode = 1
