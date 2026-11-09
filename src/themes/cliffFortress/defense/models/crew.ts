import * as THREE from 'three'
import { box, paint } from './legacy'
import { merge } from './towers'
import type { CrewModel } from './contract'

/** Fixed-pose silhouettes, origin at the soles, +x forward; no self-driven animation. */
function figure(pose: 0 | 1 | 2): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    box(0.3, 0.3, 0.21, 0, 0.15, -0.14, 0x3a3029),
    box(0.3, 0.3, 0.21, 0, 0.15, 0.14, 0x3a3029),
    box(0.42, 0.53, 0.56, 0, 0.74, 0, 0xd6c2a1),
    box(0.43, 0.12, 0.57, 0, 0.53, 0, 0x743a2f),
    box(0.35, 0.4, 0.38, 0.03, 1.21, 0, 0xc88c67),
    box(0.42, 0.13, 0.5, 0, 1.45, 0, 0x942f2a),
    box(0.3, 0.12, 0.36, -0.03, 1.56, 0, 0x672d2a),
    box(0.07, 0.08, 0.1, 0.23, 1.24, -0.07, 0x332723),
  ]
  for (const side of [-1, 1]) {
    const arm = box(0.15, 0.48, 0.15, 0, 0, 0, 0xd6c2a1)
    if (pose === 2) {
      // Both hands reach the transverse rope.
      arm.rotateZ(-Math.PI / 2).translate(0.2, 0.93, side * 0.37)
    } else if (side === 1 && pose === 1) {
      // The raised hand meets the sword grip.
      arm.rotateZ(-0.85).translate(0.15, 1.16, side * 0.37)
    } else if (side === 1) {
      // A hand raised to the brow reads as a lookout.
      arm.rotateZ(-0.78).translate(0.1, 1.14, side * 0.37)
    } else {
      arm.rotateZ(0.15).translate(0, 0.89, side * 0.37)
    }
    parts.push(arm)
  }
  if (pose === 1) {
    const blade = box(0.1, 0.65, 0.05, 0, 0, 0, 0xd3d7d1).rotateZ(-0.5).translate(0.5, 1.58, 0.37)
    parts.push(blade)
  } else if (pose === 2) {
    const rope = new THREE.CylinderGeometry(0.035, 0.035, 0.75, 4)
      .rotateX(Math.PI / 2)
      .translate(0.43, 0.93, 0)
    parts.push(paint(rope, 0x8c6845))
  }
  return merge(parts)
}
export function createPirateCrew(): CrewModel {
  return { figures: [figure(0), figure(1), figure(2)], height: 1.62 }
}
