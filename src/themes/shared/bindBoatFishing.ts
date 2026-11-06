import type { FishingInput, FishingInputDevice } from './boatFishing'

/**
 * 钓鱼的键盘输入：F 抛竿/提竿/按住收线，Q 放弃，A/← 与 D/→ 鱼冲时往反方向拉竿，空格开箱（规划 1.15.0）。
 * （A/D 也是开船键：钓鱼时小艇不驾驶，两边不打架。）和开船同样的规矩——只在画布有焦点、
 * 没在建造时生效，失焦清空。面板上的按钮走 `press` / `release` / `cancel`，鼠标也能钓。
 *
 * 「按下」是边沿：每帧 `consume()` 取走一次，按住不放不会连发抛竿。
 */
export function bindBoatFishing(canvas: HTMLCanvasElement, enabled: () => boolean) {
  let held = false,
    pressed = false,
    cancelled = false,
    opened = false,
    left = false,
    right = false
  // 最近一次「按下」来自哪里：只给挥杆日志用。
  let device: FishingInputDevice = 'keyboard'
  const clear = () => {
    held = false
    pressed = false
    cancelled = false
    opened = false
    left = false
    right = false
  }
  const keyDown = (event: KeyboardEvent) => {
    if (!enabled() || document.activeElement !== canvas) return
    if (event.code === 'KeyF') {
      event.preventDefault()
      if (!event.repeat) pressed = true
      held = true
      device = 'keyboard'
    } else if (event.code === 'Space') {
      // 空格只开箱（规划 1.15.0）；它同时也是开船的刹停（`bindBoatDriving`），不拦。
      if (!event.repeat) opened = true
    } else if (event.code === 'KeyQ') {
      event.preventDefault()
      if (!event.repeat) cancelled = true
    } else if (event.code === 'KeyA' || event.code === 'ArrowLeft') left = true
    else if (event.code === 'KeyD' || event.code === 'ArrowRight') right = true
  }
  const keyUp = (event: KeyboardEvent) => {
    if (event.code === 'KeyF') held = false
    else if (event.code === 'KeyA' || event.code === 'ArrowLeft') left = false
    else if (event.code === 'KeyD' || event.code === 'ArrowRight') right = false
  }
  const visibility = () => {
    if (document.hidden) clear()
  }
  window.addEventListener('keydown', keyDown)
  window.addEventListener('keyup', keyUp)
  window.addEventListener('blur', clear)
  canvas.addEventListener('blur', clear)
  document.addEventListener('visibilitychange', visibility)
  return {
    consume(): FishingInput {
      if (!enabled()) clear()
      const input: FishingInput = {
        action: held,
        actionPressed: pressed,
        cancelPressed: cancelled,
        steer: ((right ? 1 : 0) - (left ? 1 : 0)) as -1 | 0 | 1,
        device,
        ...(opened ? { openPressed: true } : {}),
      }
      pressed = false
      cancelled = false
      opened = false
      return input
    },
    /** 面板按钮：按下（抛竿、提竿、开始收线）。 */
    press() {
      pressed = true
      held = true
      device = 'panel'
    },
    release() {
      held = false
    },
    cancel() {
      cancelled = true
      held = false
    },
    /** 面板上的「开箱」按钮。 */
    open() {
      opened = true
      device = 'panel'
    },
    /** 面板上的左右拉竿按钮：按住拉，松开停。 */
    steer(direction: -1 | 1, active: boolean) {
      if (direction < 0) left = active
      else right = active
    },
    dispose() {
      clear()
      window.removeEventListener('keydown', keyDown)
      window.removeEventListener('keyup', keyUp)
      window.removeEventListener('blur', clear)
      canvas.removeEventListener('blur', clear)
      document.removeEventListener('visibilitychange', visibility)
    },
  }
}

export type BoatFishingBinding = ReturnType<typeof bindBoatFishing>
