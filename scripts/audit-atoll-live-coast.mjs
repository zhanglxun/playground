/* global console, document */
import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
const directory = 'docs/design/reviews/atoll-upgrade-assessment/completion'
await mkdir(directory, { recursive: true })
const browser = await chromium.launch({ headless: false })
const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: 1 })
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text())
})
await page.route('**/__atoll-water-audit', (route) =>
  route.fulfill({ contentType: 'text/html', body: '<html><body style="margin:0"></body></html>' }),
)
await page.goto('http://127.0.0.1:5182/__atoll-water-audit')
await page.evaluate(async () => {
  const THREE = await import('/node_modules/.vite/deps/three.js')
  const { ATOLL_LAGOON_THEME } = await import('/src/themes/atollLagoon/atollLagoonTheme.ts')
  const { createAtollLagoonWorld } =
    await import('/src/themes/atollLagoon/createAtollLagoonWorld.ts')
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setSize(1000, 800)
  renderer.setPixelRatio(1)
  renderer.toneMapping = THREE.NeutralToneMapping
  document.body.appendChild(renderer.domElement)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x116982)
  scene.add(new THREE.HemisphereLight(0xd9f1ff, 0x9d8b64, 2))
  const sun = new THREE.DirectionalLight(0xfff6df, 2)
  sun.position.set(50, 100, 40)
  scene.add(sun)
  const camera = new THREE.OrthographicCamera(-48, 48, 38.4, -38.4, 0.1, 500)
  camera.position.set(105, 100, 110)
  camera.lookAt(75, 0, 15)
  const create = (definition) => {
    const r = createAtollLagoonWorld(definition)
    scene.add(r.root)
    r.update(20)
    r.root.updateMatrixWorld(true)
    return r
  }
  let runtime = create(ATOLL_LAGOON_THEME.world)
  const render = () => renderer.render(scene, camera)
  const target = new THREE.WebGLRenderTarget(256, 256)
  const pixels = () => {
    renderer.setRenderTarget(target)
    render()
    const bytes = new Uint8Array(256 * 256 * 4)
    renderer.readRenderTargetPixels(target, 0, 0, 256, 256, bytes)
    renderer.setRenderTarget(null)
    return bytes
  }
  const waterPixels = () => {
    const visible = runtime.root.children.map((o) => o.visible)
    runtime.root.children.forEach((o) => {
      o.visible =
        ['atoll-open-ocean', 'atoll-lagoon-water'].includes(o.userData.sceneElementId) ||
        o.name === 'Continuous lagoon seabed'
    })
    const data = pixels()
    runtime.root.children.forEach((o, i) => {
      o.visible = visible[i]
    })
    return data
  }
  const before = waterPixels()
  render()
  globalThis.atollAudit = {
    move() {
      runtime.root.traverse((o) => {
        if (o.userData.sceneElementId === 'atoll-islet-east') {
          o.position.set(77, 0, 22)
          o.rotation.y = 0.7
          o.scale.setScalar(1.15)
        }
      })
      runtime.update(20)
      render()
      const after = waterPixels()
      let changed = 0
      before.forEach((v, i) => {
        if (Math.abs(v - after[i]) > 3) changed++
      })
      const moved = pixels()
      scene.remove(runtime.root)
      runtime.dispose()
      runtime = create({
        ...ATOLL_LAGOON_THEME.world,
        landmarks: ATOLL_LAGOON_THEME.world.landmarks.map((p) =>
          p.id === 'atoll-islet-east'
            ? { ...p, position: [77, 0, 22], rotationY: 0.7, scale: 1.15 }
            : p,
        ),
      })
      const rebuilt = pixels()
      let error = 0
      moved.forEach((v, i) => {
        error = Math.max(error, Math.abs(v - rebuilt[i]))
      })
      render()
      return {
        waterChannelsChanged: changed,
        maxRebuildPixelError: error,
        renderer: renderer.info.render,
      }
    },
  }
})
await page.screenshot({ path: `${directory}/live-coast-before.png` })
const result = await page.evaluate(() => globalThis.atollAudit.move())
await page.screenshot({ path: `${directory}/live-coast-moved-rebuilt.png` })
const report = { ...result, errors }
console.log(JSON.stringify(report))
await writeFile(`${directory}/live-coast-gpu-report.json`, JSON.stringify(report, null, 2))
await browser.close()
if (result.waterChannelsChanged < 500 || result.maxRebuildPixelError > 2 || errors.length)
  throw new Error('Live coast GPU regression')
