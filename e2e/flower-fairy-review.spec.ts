import { expect, test } from '@playwright/test'

test('flower fairy float: near views and combined gallery lifecycle', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto('/')
  const costs = await page.evaluate(async () => {
    const threePath = '/e2e/helpers/flowerFairyThree.ts'
    const THREE = (await import(threePath)) as typeof import('three')
    const modelPath = '/src/rendering/facilities/carnival/carnivalModels.ts'
    const { buildCarnivalModel } = (await import(
      modelPath
    )) as typeof import('../src/rendering/facilities/carnival/carnivalModels')
    const previewPath = '/src/tools/carnival/carnivalParadePreview.ts'
    const { buildCarnivalParadePreview } = (await import(
      previewPath
    )) as typeof import('../src/tools/carnival/carnivalParadePreview')
    document.body.innerHTML = ''
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    renderer.setSize(1400, 1000)
    renderer.setPixelRatio(1)
    renderer.setClearColor(0xe8e1d6)
    document.body.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8d9b80, 2.3))
    const sun = new THREE.DirectionalLight(0xfff4df, 3)
    sun.position.set(6, 10, 9)
    scene.add(sun)
    const camera = new THREE.OrthographicCamera(-7, 7, 5, -5, 0.1, 100)
    const model = buildCarnivalModel('star-moon-float')
    scene.add(model.group)
    model.update?.(0, 1, true)
    model.update?.(2, 1, true)
    const render = (view: string) => {
      if (view === 'side') camera.position.set(14, 6, 0)
      else if (view === 'front') camera.position.set(0, 5, 16)
      else camera.position.set(12, 9, 15)
      camera.lookAt(0, 2, 0)
      camera.updateProjectionMatrix()
      renderer.render(scene, camera)
    }
    render('quarter')
    const result = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }
    Object.assign(window, {
      flowerReview: {
        render,
        dispose: () => {
          model.dispose()
          renderer.dispose()
        },
        combined: () => {
          scene.remove(model.group)
          const preview = buildCarnivalParadePreview()
          scene.add(preview.group)
          camera.left = -18
          camera.right = 18
          camera.top = 13
          camera.bottom = -13
          camera.position.set(20, 22, 28)
          camera.lookAt(0, 0, 0)
          camera.updateProjectionMatrix()
          preview.update?.(0, 1, true)
          preview.update?.(8, 1, true)
          renderer.render(scene, camera)
          return preview
        },
      },
    })
    return result
  })
  expect(costs.calls).toBeLessThanOrEqual(5)
  expect(costs.triangles).toBeLessThanOrEqual(20000)
  console.log('flower float', costs)
  for (const view of ['quarter', 'side', 'front']) {
    await page.evaluate(
      (v) =>
        (window as unknown as { flowerReview: { render(v: string): void } }).flowerReview.render(v),
      view,
    )
    await page.screenshot({ path: `output/carnival/flower-fairy-${view}.png` })
  }
  await page.evaluate(() =>
    (window as unknown as { flowerReview: { combined(): unknown } }).flowerReview.combined(),
  )
  await page.screenshot({ path: 'output/carnival/flower-fairy-combined.png' })
})
