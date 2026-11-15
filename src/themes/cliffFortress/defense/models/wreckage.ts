import * as THREE from 'three'
import { box, paint } from './legacy'
import { merge } from './towers'
import { unit } from './logisticsGeometry'
import type { UnitModel } from './contract'

/** Floating hull fragments around the waterline; ownership belongs to the caller. */
export function createWreckage(): UnitModel {
  const parts = [
    box(2.8, 0.22, 0.45, 0, 0.03, -0.55, 0x65432f),
    box(2.3, 0.18, 0.42, -0.25, -0.02, 0.08, 0x876145).rotateY(0.12),
    box(1.8, 0.2, 0.38, 0.3, 0.04, 0.58, 0x5d3c2d).rotateY(-0.17),
    box(0.25, 0.4, 1.65, -0.65, 0.05, 0, 0x4a3024),
    box(0.18, 0.3, 1.4, 0.8, 0.02, 0, 0x4a3024),
    paint(new THREE.CylinderGeometry(0.29, 0.29, 0.65, 6).rotateZ(Math.PI / 2).translate(-0.8, 0.18, 0.6), 0x8a6039),
    box(1.3, 0.12, 0.12, 0.4, 0.32, -0.4, 0x9a805c).rotateZ(0.23),
  ]
  return unit(merge(parts))
}
