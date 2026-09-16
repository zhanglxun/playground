import { afterEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { bindCoveDriving } from './bindCoveDriving'
import { createCoveNavigation } from './coveNavigation'

afterEach(() => vi.unstubAllGlobals())

it('captures right driving without moving the camera, yields to construction and cleans up', () => {
  const win = new EventTarget()
  const doc = Object.assign(new EventTarget(), { activeElement: null as unknown, hidden: false })
  const canvas = Object.assign(new EventTarget(), {
    tabIndex: -1,
    focus: () => {
      doc.activeElement = canvas
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  })
  vi.stubGlobal('window', win)
  vi.stubGlobal('document', doc)
  const camera = new THREE.PerspectiveCamera(50, 800 / 600, 0.1, 200)
  camera.position.set(9, 40, 35)
  camera.lookAt(9, 0, 14)
  camera.updateMatrixWorld()
  const original = camera.matrixWorld.clone()
  const nav = createCoveNavigation({ isNavigable: () => true })
  let enabled = true
  const record = vi.fn()
  const binding = bindCoveDriving(
    canvas as unknown as HTMLCanvasElement,
    camera,
    nav,
    () => enabled,
    record,
  )
  const cameraDown = vi.fn()
  for (let i = 0; i < 180; i++) {
    binding.update()
    nav.update(1 / 60)
  }
  expect(nav.mode).toBe('cruise')
  expect(record).not.toHaveBeenCalled()
  canvas.addEventListener('pointerdown', cameraDown)
  const pointer = () =>
    Object.assign(new Event('pointerdown', { cancelable: true }), {
      button: 2,
      clientX: 600,
      clientY: 300,
    })
  canvas.dispatchEvent(pointer())
  for (let i = 0; i < 120; i++) {
    binding.update()
    nav.update(1 / 60)
  }
  expect(nav.pose.speed).toBeGreaterThan(0)
  expect(cameraDown).not.toHaveBeenCalled()
  expect(camera.matrixWorld.equals(original)).toBe(true)
  expect(record).toHaveBeenCalledWith('cove:driven')
  win.dispatchEvent(Object.assign(new Event('keydown'), { code: 'Space' }))
  win.dispatchEvent(Object.assign(new Event('keyup'), { code: 'Space' }))
  for (let i = 0; i < 120; i++) {
    binding.update()
    nav.update(1 / 60)
  }
  expect(nav.pose.speed).toBe(0)
  expect(record).toHaveBeenCalledWith('cove:stopped')
  enabled = false
  binding.update()
  canvas.dispatchEvent(pointer())
  expect(cameraDown).toHaveBeenCalledTimes(1)
  binding.dispose()
  expect(nav.active).toBe(false)
  expect(canvas.tabIndex).toBe(-1)
  canvas.dispatchEvent(pointer())
  expect(cameraDown).toHaveBeenCalledTimes(2)
})
