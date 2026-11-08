import * as THREE from 'three'
import {
  barrel,
  box,
  boxYaw,
  hullGeometry,
  jollyRoger,
  legacyBoatGeometry,
  paint,
  pole,
} from './legacy'
import { merge } from './towers'
import type { BoatModel } from './contract'

type Kind = 'skiff' | 'longboat' | 'gunboat' | 'raider' | 'transport'
export function createBoatModel(kind: Kind): BoatModel {
  let geometry: THREE.BufferGeometry
  if (kind === 'skiff' || kind === 'gunboat')
    geometry = legacyBoatGeometry(kind, kind === 'skiff' ? 3 : 5)
  else {
    const L = kind === 'transport' ? 7 : kind === 'raider' ? 3.4 : 4.6
    const beam = kind === 'raider' ? 0.48 : kind === 'transport' ? 1.35 : 0.8
    const parts = [
      hullGeometry(
        L,
        beam,
        [
          { u: 0, w: 0.8, sheer: 0.65, keel: -0.16 },
          { u: 0.22, w: 1, sheer: 0.6, keel: -0.25 },
          { u: 0.65, w: 1, sheer: 0.65, keel: -0.25 },
          { u: 0.87, w: 0.55, sheer: 0.8, keel: -0.08 },
          { u: 1, w: 0, sheer: 1.05, keel: 0.25 },
        ],
        0.2,
        {
          hull: kind === 'raider' ? 0xc44e2c : 0x635444,
          bottom: 0x252a2c,
          trim: 0xc7a776,
          deck: 0x9c794f,
          inner: 0x674c36,
        },
      ),
    ]
    if (kind === 'longboat') {
      // Round shields and a bow rack identify the ancient archer boat; no firearms.
      for (const side of [-1, 1])
        for (const x of [-1.2, 0, 1.2]) {
          const shield = new THREE.CylinderGeometry(0.38, 0.38, 0.1, 8)
          shield.rotateX(Math.PI / 2).translate(x, 0.8, side * beam)
          parts.push(paint(shield, 0xa84932))
        }
      parts.push(box(1.8, 0.15, 0.15, 0.5, 1.0, 0, 0xd3b77b))
      for (const side of [-1, 1])
        parts.push(boxYaw(0.12, 0.18, 1.2, 0.9, 1.0, side * 0.5, 0xc8ae73, side * -0.4))
    } else if (kind === 'transport') {
      for (const side of [-1, 1]) parts.push(box(4.4, 0.9, 0.16, -0.1, 0.8, side * beam, 0x66736b))
      parts.push(
        box(2.0, 0.65, 1.9, -0.6, 0.8, 0, 0x6f6551),
        box(1.4, 1.3, 1.9, -2.0, 1.1, 0, 0x4c5b57),
      )
      parts.push(barrel(0.16, 0.24, 1.6, 2.0, 0.95, 0, 0x29312f))
    } else {
      parts.push(boxYaw(0.45, 0.4, 0.8, -0.3, 0.7, 0, 0x85bec3, 0, -0.25))
      parts.push(
        box(0.5, 0.45, 0.5, -1.2, 0.4, 0, 0x2b3436),
        barrel(0.07, 0.1, 0.85, 0.8, 0.8, 0, 0x303c3b),
      )
    }
    parts.push(pole(0.04, 0.05, 1.8, -0.6, 1.4, 0, 0x34302b))
    jollyRoger(-0.6, 2.3, 0.42, parts)
    geometry = merge(parts)
  }
  geometry.computeBoundingBox()
  const b = geometry.boundingBox!
  return {
    geometry,
    length: 2 * Math.max(Math.abs(b.min.x), Math.abs(b.max.x)),
    width: 2 * Math.max(Math.abs(b.min.z), Math.abs(b.max.z)),
    mast: [0, b.max.y + 0.4, 0],
    wakeAnchor: [b.min.x, 0, 0],
  }
}
