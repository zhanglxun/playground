import * as THREE from 'three'

import type { DefenseController } from './defenseController'

/**
 * 点击拾取炮位：屏幕射线按各炮位的台面高度求交，取最近的炮位。
 * 拖动镜头不算点击：按下与抬起的位置相差超过 6 像素就忽略。返回解绑函数。
 */
export function bindDefensePicking(
  canvas: HTMLCanvasElement,
  getCamera: () => THREE.Camera,
  defense: DefenseController,
  enabled: () => boolean,
): () => void {
  const raycaster = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  let down: { x: number; y: number } | null = null
  const onDown = (event: PointerEvent) => {
    down = event.button === 0 ? { x: event.clientX, y: event.clientY } : null
  }
  const onUp = (event: PointerEvent) => {
    const start = down
    down = null
    if (!start || event.button !== 0 || !enabled()) return
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) return
    const rect = canvas.getBoundingClientRect()
    ndc.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    )
    raycaster.setFromCamera(ndc, getCamera())
    defense.select(defense.pickPad(raycaster.ray))
  }
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointerup', onUp)
  return () => {
    canvas.removeEventListener('pointerdown', onDown)
    canvas.removeEventListener('pointerup', onUp)
  }
}
