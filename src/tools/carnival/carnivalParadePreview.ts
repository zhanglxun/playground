import * as THREE from 'three'
import { buildCarnivalModel, type CarnivalModelInstance } from './carnivalModels'

/** Gallery-only motion. The park uses ParadeRenderer and never imports this adapter. */
export function buildCarnivalParadePreview(): CarnivalModelInstance {
  const gate = buildCarnivalModel('parade-base')
  const vehicle = buildCarnivalModel('star-moon-float')
  const group = new THREE.Group()
  group.name = '花仙子花车 · 起点门与车体组合预览'
  group.add(gate.group, vehicle.group)
  let previous: number | null = null
  let time = 0
  let disposed = false
  const pose = () => {
    const angle = time * 0.09
    vehicle.group.position.set(7 * Math.cos(angle), 0, 8 * Math.sin(angle))
    vehicle.group.rotation.y = Math.atan2(-7 * Math.sin(angle), 8 * Math.cos(angle))
  }
  pose()
  // Stable framing includes the entire orbit, even when the display is paused.
  for (const x of [-11.5, 11.5])
    for (const z of [-12.5, 12.5]) {
      const anchor = new THREE.Mesh(
        new THREE.BoxGeometry(0.001, 0.001, 0.001),
        new THREE.MeshBasicMaterial(),
      )
      anchor.visible = false
      anchor.position.set(x, 0, z)
      group.add(anchor)
    }
  return {
    group,
    frontAnchor: gate.frontAnchor,
    update(elapsed, daylight, running = true) {
      if (disposed) return
      if (running && previous !== null) time += Math.max(0, elapsed - previous)
      previous = elapsed
      gate.update?.(elapsed, daylight, running)
      vehicle.update?.(elapsed, daylight, running)
      pose()
    },
    dispose() {
      if (disposed) return
      disposed = true
      gate.dispose()
      vehicle.dispose()
      for (const child of group.children)
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose()
          ;(child.material as THREE.Material).dispose()
        }
    },
  }
}
