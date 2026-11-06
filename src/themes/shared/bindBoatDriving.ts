import * as THREE from 'three'
import type { BoatNavigation } from './boatNavigation'
import type { GamepadBoatInput } from './bindGamepad'

/**
 * 小艇的标准游戏输入（主题无关，从珊瑚秘湾 `bindCoveDriving` 提升）。
 *
 * 按住右键驶向鼠标；W/S/A/D；Space 刹停；建造/铺路/装饰编辑时让出输入，失焦清空。
 * 指标按 `navigation.metricPrefix` 记：珊瑚秘湾仍是 `cove:driven` / `cove:stopped`。
 *
 * 仅对开了对应能力的航行对象生效的两项：
 * - 有泊位时，Enter 在泊位附近停靠（记 `:docked`）；
 * - `followCamera` 时维护「镜头是否该跟船」：开船跟上，左键拖动镜头即脱离，
 *   重新开船或 `recall()`（「回到小艇」）再跟上。真正驱动镜头的是 `Game`。
 */
export function bindBoatDriving(
  canvas: HTMLCanvasElement,
  camera: THREE.Camera,
  navigation: BoatNavigation,
  enabled: () => boolean,
  record: (metric: string) => void,
  /** 手柄（规划 1.13.0 T9）：每帧读一次，和键盘按位合并。 */
  external: () => GamepadBoatInput | null = () => null,
) {
  const keys = new Set<string>()
  const ray = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  const sea = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const hit = new THREE.Vector3()
  const prefix = navigation.metricPrefix
  let held = false,
    stopping = false,
    driven = false,
    reportedDrive = false,
    reportedStop = false,
    reportedDock = false,
    dockRequested = false,
    detached = false,
    recalled = false
  const oldTabIndex = canvas.tabIndex
  canvas.tabIndex = 0
  navigation.reset()
  navigation.active = true
  const detach = () => {
    detached = true
    recalled = false
  }
  const clear = () => {
    held = false
    stopping = false
    dockRequested = false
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
    // 左键是平移镜头：玩家要自己看别处，镜头不再跟船。
    if (event.button === 0) detach()
    if (event.button !== 2) return
    held = true
    stopping = false
    detached = false
    move(event)
    // Capture before OrbitControls: right-drag drives without panning the view.
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  const up = (event: PointerEvent) => {
    if (event.button === 2) held = false
  }
  const keyDown = (event: KeyboardEvent) => {
    if (!enabled() || document.activeElement !== canvas) return
    if (event.code === 'Enter' && navigation.berths.length) {
      event.preventDefault()
      dockRequested = true
      return
    }
    // Shift 只是加速：不改变镜头跟随、不打断停船，单独记一下。
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
      keys.add(event.code)
      return
    }
    if (!['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space'].includes(event.code)) return
    event.preventDefault()
    keys.add(event.code)
    if (event.code !== 'Space') detached = false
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
      const pad = external()
      if (pad && (pad.forward || pad.reverse || pad.left || pad.right)) detached = false
      if (pad?.stop) held = false
      const target = held && ray.ray.intersectPlane(sea, hit) ? { x: hit.x, z: hit.z } : undefined
      navigation.setInput({
        forward: keys.has('KeyW') || Boolean(pad?.forward),
        reverse: keys.has('KeyS') || Boolean(pad?.reverse),
        left: keys.has('KeyA') || Boolean(pad?.left),
        right: keys.has('KeyD') || Boolean(pad?.right),
        stop: stopping || keys.has('Space') || Boolean(pad?.stop),
        mouseHeld: held,
        target,
        dock: dockRequested || (Boolean(pad?.dock) && navigation.berths.length > 0),
        boost: keys.has('ShiftLeft') || keys.has('ShiftRight') || Boolean(pad?.boost),
      })
      dockRequested = false
      if (navigation.mode === 'manual' && Math.abs(navigation.pose.speed) > 0.3) driven = true
      if (driven && !reportedDrive) {
        reportedDrive = true
        record(`${prefix}:driven`)
      }
      if (
        driven &&
        navigation.mode === 'manual' &&
        Math.abs(navigation.pose.speed) < 0.05 &&
        !reportedStop
      ) {
        reportedStop = true
        record(`${prefix}:stopped`)
      }
      if (navigation.mode === 'docked' && !reportedDock) {
        reportedDock = true
        record(`${prefix}:docked`)
      }
      if (stopping && !keys.has('Space') && Math.abs(navigation.pose.speed) < 0.05) stopping = false
    },
    /**
     * 镜头此刻是否该跟船：玩家在开（或刚停靠）、没有拖走镜头。闲置回到巡游就不跟——
     * 否则玩家一松手，镜头会被自动巡游的小艇带着满海跑。
     */
    wantsCameraFollow(): boolean {
      return navigation.followCamera && !detached && (navigation.mode !== 'cruise' || recalled)
    },
    /** 「回到小艇」：重新跟上，不管小艇此刻是否在巡游，直到玩家再拖走镜头。 */
    recall() {
      detached = false
      recalled = true
    },
    /** 镜头被别的操作接管（如「回到公园中心」）：不再跟船，直到重新开船或回到小艇。 */
    detach,
    isDetached() {
      return detached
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

export type BoatDrivingBinding = ReturnType<typeof bindBoatDriving>
