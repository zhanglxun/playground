import * as THREE from 'three'
import type { CoveNavigation } from './coveNavigation'

/** Optional theme input, not a second camera/weather/game host. */
export function bindCoveDriving(
  canvas: HTMLCanvasElement,
  camera: THREE.Camera,
  navigation: CoveNavigation,
  enabled: () => boolean,
  record: (metric: string) => void,
) {
  const keys = new Set<string>()
  const ray = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  const sea = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const hit = new THREE.Vector3()
  let held = false,
    stopping = false,
    driven = false,
    reportedDrive = false,
    reportedStop = false
  const oldTabIndex = canvas.tabIndex
  canvas.tabIndex = 0
  navigation.reset()
  navigation.active = true
  const clear = () => {
    held = false
    stopping = false
    keys.clear()
    navigation.clearInput()
  }
  const move = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect()
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((event.clientY - rect.top) / rect.height) * 2,
    )
  }
  const down = (event: PointerEvent) => {
    if (!enabled()) return
    canvas.focus({ preventScroll: true })
    if (event.button !== 2) return
    held = true
    stopping = false
    move(event)
    // Capture before OrbitControls: right-drag drives without panning the view.
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  const up = (event: PointerEvent) => {
    if (event.button === 2) held = false
  }
  const keyDown = (event: KeyboardEvent) => {
    if (
      !enabled() ||
      document.activeElement !== canvas ||
      !['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space'].includes(event.code)
    )
      return
    event.preventDefault()
    keys.add(event.code)
    stopping = event.code === 'Space'
    if (stopping) held = false
  }
  const keyUp = (event: KeyboardEvent) => {
    keys.delete(event.code)
  }
  const visibility = () => {
    if (document.hidden) clear()
  }
  canvas.addEventListener('pointerdown', down, true)
  canvas.addEventListener('blur', clear)
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', clear)
  window.addEventListener('blur', clear)
  window.addEventListener('keydown', keyDown)
  window.addEventListener('keyup', keyUp)
  document.addEventListener('visibilitychange', visibility)
  return {
    update() {
      if (!enabled()) {
        clear()
        navigation.setInput({ stop: true })
        return
      }
      ray.setFromCamera(pointer, camera)
      const target = held && ray.ray.intersectPlane(sea, hit) ? { x: hit.x, z: hit.z } : undefined
      navigation.setInput({
        forward: keys.has('KeyW'),
        reverse: keys.has('KeyS'),
        left: keys.has('KeyA'),
        right: keys.has('KeyD'),
        stop: stopping || keys.has('Space'),
        mouseHeld: held,
        target,
      })
      if (navigation.mode === 'manual' && Math.abs(navigation.pose.speed) > 0.3) driven = true
      if (driven && !reportedDrive) {
        reportedDrive = true
        record('cove:driven')
      }
      if (
        driven &&
        navigation.mode === 'manual' &&
        Math.abs(navigation.pose.speed) < 0.05 &&
        !reportedStop
      ) {
        reportedStop = true
        record('cove:stopped')
      }
      if (stopping && !keys.has('Space') && Math.abs(navigation.pose.speed) < 0.05) stopping = false
    },
    dispose() {
      clear()
      navigation.active = false
      canvas.tabIndex = oldTabIndex
      canvas.removeEventListener('pointerdown', down, true)
      canvas.removeEventListener('blur', clear)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', clear)
      window.removeEventListener('blur', clear)
      window.removeEventListener('keydown', keyDown)
      window.removeEventListener('keyup', keyUp)
      document.removeEventListener('visibilitychange', visibility)
    },
  }
}
