import { afterEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { bindBoatDriving } from './bindBoatDriving'
import { createBoatNavigation, type BoatNavigationOptions } from './boatNavigation'
import type { GamepadBoatInput } from './bindGamepad'

afterEach(() => vi.unstubAllGlobals())

/** 与珊瑚秘湾 `bindCoveDriving.test.ts` 同一套假 DOM。 */
function harness(
  options: Partial<BoatNavigationOptions> = {},
  pad: () => GamepadBoatInput | null = () => null,
) {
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
  camera.position.set(0, 40, 35)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  const nav = createBoatNavigation({
    isNavigable: () => true,
    initial: { x: 0, z: 0, heading: 0, speed: 0 },
    route: [
      { x: 0, z: 40 },
      { x: 40, z: 0 },
    ],
    withinSearch: () => true,
    metricPrefix: 'test',
    followCamera: true,
    berths: [{ id: 'b', name: '码头', x: 2, z: 0, heading: 0 }],
    ...options,
  })
  const record = vi.fn()
  const binding = bindBoatDriving(
    canvas as unknown as HTMLCanvasElement,
    camera,
    nav,
    () => true,
    record,
    pad,
  )
  const tick = (frames: number) => {
    for (let i = 0; i < frames; i++) {
      binding.update()
      nav.update(1 / 60)
    }
  }
  const pointer = (button: number) =>
    canvas.dispatchEvent(
      Object.assign(new Event('pointerdown', { cancelable: true }), {
        button,
        clientX: 400,
        clientY: 300,
      }),
    )
  const key = (code: string, type: 'keydown' | 'keyup') =>
    win.dispatchEvent(Object.assign(new Event(type), { code }))
  return { nav, binding, record, tick, pointer, key }
}

it('docks with Enter near a berth and records the metric under the theme prefix', () => {
  const { nav, binding, record, tick, pointer, key } = harness()
  pointer(0) // 让画布拿到焦点（左键）
  tick(1)
  expect(nav.nearbyBerth?.name).toBe('码头')
  key('Enter', 'keydown')
  // 停靠在航行模型更新里发生，指标由下一帧的绑定记下（游戏每帧都更新绑定）。
  tick(2)
  expect(nav.mode).toBe('docked')
  expect(record).toHaveBeenCalledWith('test:docked')
  binding.dispose()
})

it('follows while driving, lets go when the player pans, and catches up on recall', () => {
  const { nav, binding, tick, pointer, key } = harness()
  // 巡游中不跟：玩家没在开船，镜头不该被自动巡游带着跑。
  expect(binding.wantsCameraFollow()).toBe(false)
  pointer(0)
  key('KeyW', 'keydown')
  tick(30)
  expect(nav.mode).toBe('manual')
  expect(binding.wantsCameraFollow()).toBe(true)
  // 左键拖动镜头 = 想看别处。
  pointer(0)
  expect(binding.wantsCameraFollow()).toBe(false)
  // 再按一次前进键 = 重新开船，镜头跟上。
  key('KeyW', 'keyup')
  key('KeyW', 'keydown')
  expect(binding.wantsCameraFollow()).toBe(true)
  // 「回到公园中心」之类接管镜头。
  binding.detach()
  expect(binding.wantsCameraFollow()).toBe(false)
  // 「回到小艇」：即使小艇已回到巡游也跟上，直到玩家再拖走。
  key('KeyW', 'keyup')
  tick(60 * 9)
  expect(nav.mode).toBe('cruise')
  binding.recall()
  expect(binding.wantsCameraFollow()).toBe(true)
  pointer(0)
  expect(binding.wantsCameraFollow()).toBe(false)
  binding.dispose()
})

it('never asks for the camera on a theme that did not opt in (Coral Cove)', () => {
  const { binding, tick, pointer, key } = harness({ followCamera: false, berths: [] })
  pointer(0)
  key('KeyW', 'keydown')
  tick(30)
  expect(binding.wantsCameraFollow()).toBe(false)
  binding.dispose()
})

it('turns to the boat’s own left on A and its own right on D', () => {
  // 船头朝 -z（离开默认镜头、往画面上方开）：船的左手边是 -x，右手边是 +x。
  const steer = (code: 'KeyA' | 'KeyD') => {
    const { nav, binding, tick, pointer, key } = harness({
      initial: { x: 0, z: 0, heading: Math.PI, speed: 0 },
      berths: [],
    })
    pointer(0)
    key('KeyW', 'keydown')
    key(code, 'keydown')
    tick(120)
    binding.dispose()
    return nav.pose.x
  }
  expect(steer('KeyA')).toBeLessThan(-0.5)
  expect(steer('KeyD')).toBeGreaterThan(0.5)
})

it('drives from a gamepad too, merged with the keyboard, and re-follows the camera', () => {
  let input: GamepadBoatInput | null = null
  const h = harness({}, () => input)
  input = { forward: true, reverse: false, left: false, right: false, stop: false, dock: false }
  h.tick(60)
  expect(h.nav.mode).toBe('manual')
  expect(h.nav.pose.speed).toBeGreaterThan(0.3)
  expect(h.binding.wantsCameraFollow()).toBe(true)
  input = { forward: false, reverse: false, left: false, right: false, stop: true, dock: false }
  h.tick(240)
  expect(Math.abs(h.nav.pose.speed)).toBeLessThan(0.05)
})
