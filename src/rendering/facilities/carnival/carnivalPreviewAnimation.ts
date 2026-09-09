import type * as THREE from 'three'

/** Data-only component motions shared by the gallery and formal RideAnimation runtime. */
export type CarnivalPreviewMotion =
  | { kind: 'flag'; object: THREE.Object3D; phase: number }
  | { kind: 'ball-toss'; object: THREE.Object3D; x: number }
  | { kind: 'ring-toss'; object: THREE.Object3D }
  | {
      kind:
        | 'popcorn-burst'
        | 'balloon-sway'
        | 'ticket-feed'
        | 'trapeze-swing'
        | 'princess-body'
        | 'princess-greeting'
        | 'princess-singing'
      object: THREE.Object3D
    }
  | { kind: 'candy-turn'; object: THREE.Object3D; direction: number }

export function applyCarnivalPreviewMotion(
  motions: readonly CarnivalPreviewMotion[],
  time: number,
): void {
  for (const motion of motions) {
    if (motion.kind === 'flag') motion.object.rotation.y = Math.sin(time * 2 + motion.phase) * 0.12
    else if (motion.kind === 'ball-toss') {
      const u = (time * 0.42) % 1
      motion.object.position.set(
        motion.x,
        1.05 + u * 0.5 + Math.sin(u * Math.PI) * 0.42,
        0.4 - u * 1.3,
      )
    } else if (motion.kind === 'ring-toss') {
      const u = (time * 0.32) % 1
      motion.object.position.set(0, 0.98 + Math.sin(u * Math.PI) * 0.75, 0.35 - u)
      motion.object.rotation.x = -Math.PI / 2 + Math.sin(u * Math.PI) * 0.5
    } else if (motion.kind === 'popcorn-burst') {
      motion.object.position.y = Math.abs(Math.sin(time * 2.8)) * 0.14
    } else if (motion.kind === 'balloon-sway') {
      motion.object.rotation.z = Math.sin(time * 1.1) * 0.025
      motion.object.rotation.x = Math.sin(time * 0.8) * 0.018
    } else if (motion.kind === 'candy-turn') {
      motion.object.rotation.z = time * 0.7 * motion.direction
    } else if (motion.kind === 'ticket-feed') {
      motion.object.position.z = 0.72 + Math.sin(time * 1.5) ** 2 * 0.3
    } else if (motion.kind === 'trapeze-swing') {
      motion.object.rotation.x = Math.sin(time * 1.8) * 0.25
    } else if (motion.kind === 'princess-body') {
      const phase = (time * Math.PI) / 4
      motion.object.rotation.y = Math.sin(phase) * 0.3
      motion.object.rotation.z = Math.sin(phase * 2) * 0.025
    } else if (motion.kind === 'princess-greeting') {
      const phase = (time * Math.PI) / 4
      motion.object.rotation.z = -0.8 - (Math.sin(phase) * 0.5 + 0.5) * 0.8
      motion.object.rotation.x = -0.25 + Math.sin(phase * 2) * 0.18
    } else if (motion.kind === 'princess-singing') {
      motion.object.rotation.z = 0.22 + Math.sin((time * Math.PI) / 2) * 0.06
      motion.object.rotation.x = -0.28
    }
  }
}
