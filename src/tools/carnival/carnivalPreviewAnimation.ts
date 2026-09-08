import type * as THREE from 'three'

/** Gallery preview data only. Formal FacilityModelParts/RideAnimation integration is pending. */
export type CarnivalPreviewMotion =
  | { kind: 'flag'; object: THREE.Object3D; phase: number }
  | { kind: 'ball-toss'; object: THREE.Object3D; x: number }
  | { kind: 'ring-toss'; object: THREE.Object3D }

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
    } else {
      const u = (time * 0.32) % 1
      motion.object.position.set(0, 0.98 + Math.sin(u * Math.PI) * 0.75, 0.35 - u)
      motion.object.rotation.x = -Math.PI / 2 + Math.sin(u * Math.PI) * 0.5
    }
  }
}
