/* global console */
// 珊瑚群岛阶段截图：`node scripts/capture-coral-archipelago.mjs A`（需先 `npm run dev`）。
// 默认 / 全景 / 低角度 / 布景岛近景；另出珊瑚秘湾与环礁潟湖的同类机位作对照。
import { chromium } from 'playwright'
import fs from 'node:fs'
import process from 'node:process'
const output = 'art/coral-archipelago/previews'
const stage = process.argv[2] ?? 'A'
fs.mkdirSync(output, { recursive: true })
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
// 显式机位：主题里的 initialPosition 会被 min/maxPolarAngle 夹取，框不准。
// 方向与珊瑚秘湾默认镜头一致（从 +x, +z 看过去）。
// 布局 2026-10-27 选定散列（链式已删除）。
const candidates = [['archipelago', 'coral-archipelago', [-22, 39], [5, -14]]]
const PARK_FACILITIES =
  'roller-coaster,ferris-wheel,water-ride,carousel,drop-tower,harbour-cafe,jet-ski,parasail-tow,seaplane'
const shots = []
for (const [name, theme, build, centre] of candidates) {
  const views = [
    [
      'default',
      `pos=${build[0] + 94.5},111,${build[1] + 138.5}&target=${build[0]},0,${build[1]}&zoom=1`,
    ],
    [
      'overview',
      `pos=${centre[0] + 94.5},111,${centre[1] + 138.5}&target=${centre[0]},0,${centre[1]}&zoom=0.45`,
    ],
    // 俯角上限 65° 处的低机位。
    [
      'low',
      `pos=${centre[0] + 105},85,${centre[1] + 154}&target=${centre[0]},0,${centre[1]}&zoom=0.6`,
    ],
    // 布景岛与珊瑚秘湾主岛同一缩放（画幅 60 × 0.8 ≈ 75 × 0.64），直接比尺寸。
    ['satellites', `pos=${40 + 94.5},111,${-60 + 138.5}&target=40,0,-60&zoom=0.64`],
    // 阶段 B：真实设施摆进建造岛（走游戏同一套放置校验），看比例与快艇远足航线。
    [
      'park',
      `pos=${build[0] + 94.5},111,${build[1] + 138.5}&target=${build[0]},0,${build[1]}&zoom=0.85&time=24&facilities=${PARK_FACILITIES}`,
    ],
    [
      'park-wide',
      `pos=${build[0] + 94.5},111,${build[1] + 138.5}&target=${build[0]},0,${build[1] - 20}&zoom=0.5&time=24&facilities=${PARK_FACILITIES}`,
    ],
  ]
  for (const [view, query] of views) shots.push([`${name}-${view}`, theme, query])
}
// 对照：珊瑚秘湾（风格基准）与环礁潟湖（要避开的「一主三副」）。
shots.push(['ref-coral-cove', 'coral-cove', 'pos=41,68,72.5&target=-17,0,-12.5&zoom=0.8'])
shots.push(['ref-atoll-lagoon', 'atoll-lagoon', ''])
// 阶段 C：驾驶档（2.0，`Game.recallBoat`）对准巡游中的小艇，看船身、尾迹在群岛画幅里的尺度。
await page.goto('http://127.0.0.1:5173/theme-scene-preview.html?theme=coral-archipelago')
const boat = await page.evaluate(async () => {
  const { ARCHIPELAGO_CRUISE, CRUISE_SPEED } =
    await import('/src/themes/coralArchipelago/archipelagoNavigation.ts')
  return ARCHIPELAGO_CRUISE.poseAt(60, CRUISE_SPEED)
})
shots.push([
  'archipelago-boat',
  'coral-archipelago',
  `pos=${boat.x + 94.5},111,${boat.z + 138.5}&target=${boat.x},0,${boat.z}&zoom=2&time=60&freeze=1`,
])
for (const [name, theme, query] of shots) {
  await page.goto(
    `http://127.0.0.1:5173/theme-scene-preview.html?theme=${theme}&hour=13&${query}`,
    { waitUntil: 'networkidle' },
  )
  await page.waitForTimeout(1200)
  await page.screenshot({ path: `${output}/stage${stage}-${name}.png` })
}
const cost = await page.evaluate(async () => {
  const { CORAL_ARCHIPELAGO_THEME: theme } =
    await import('/src/themes/coralArchipelago/coralArchipelagoTheme.ts')
  const { summarizeSceneCost } = await import('/src/rendering/sceneCost.ts')
  const world = theme.createWorld(theme.world)
  const result = summarizeSceneCost(world.root)
  world.dispose()
  return result
})
fs.writeFileSync(
  `${output}/stage${stage}-report.json`,
  JSON.stringify({ errors, cost, shots }, null, 2) + '\n',
)
console.log({ errors, cost })
await browser.close()
if (errors.length) process.exitCode = 1
