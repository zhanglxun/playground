import * as THREE from 'three'
import { box, paint, pole } from './legacy'
import { harborDock } from './harborDock'
import { merge } from './towers'
import { beam } from './tiersCbGeometry'
import { crate, roof, radius, gables } from './logisticsGeometry'
import type { TierModel } from './contract'

export type CcTierId = 'shed' | 'warehouse' | 'logistics' | 'pier' | 'shipyard' | 'portoffice'
const TIMBER = 0x806044,
  STONE = 0x9b917c,
  STEEL = 0x647e78

function passive(base: THREE.BufferGeometry): TierModel {
  return { base, head: null, headY: 0, muzzle: null, footprint: radius(base) }
}

function foundation(width: number, depth: number, modern = false) {
  return [
    box(width, 0.2, depth, 0, 0.1, 0, modern ? 0x8d9b8e : STONE),
    box(width - 0.12, 0.1, depth - 0.12, 0, 0.25, 0, modern ? STEEL : 0x9d8055),
  ]
}

function shed(): TierModel {
  const parts = foundation(2.9, 2.55)
  for (const x of [-1.18, 1.18])
    for (const z of [-1.0, 1.0]) parts.push(box(0.16, 2.0, 0.16, x, 1.3, z, TIMBER))
  for (const z of [-1, 1]) parts.push(beam([-1.18, 1.45, z], [-0.45, 2.3, z], 0.07, 0xb39460))
  parts.push(
    roof(3.1, 2.7, 0, 2.7, 0, 0x997649),
    crate(-0.65, 0.3, -0.45, 0.7),
    crate(0.2, 0.3, -0.45, 0.65),
    crate(-0.62, 1, -0.45, 0.55),
    paint(
      new THREE.IcosahedronGeometry(0.36, 0).scale(1, 0.8, 0.85).translate(0.5, 0.59, 0.5),
      0xb8a578,
    ),
    pole(0.025, 0.025, 2.7, 1.7, 1.65, 0.9, 0x7d6947),
    box(0.38, 0.25, 0.035, 1.49, 2.85, 0.9, 0xd4a347),
  )
  return passive(merge(parts))
}

function warehouse(): TierModel {
  const parts = foundation(3.4, 3.0)
  parts.push(
    box(2.65, 2.2, 2.6, -0.25, 1.4, 0, 0xa89b7d),
    roof(3.5, 3.1, -0.05, 3.0, 0, 0x876c4c),
    gables(2.65, 2.6, -0.25, 2.45, 2.97, 0xa89b7d),
  )
  for (const side of [-1, 1]) {
    parts.push(
      box(0.09, 1.75, 0.7, 1.125, 1.175, side * 0.37, 0x76563a),
      box(0.1, 0.09, 0.7, 1.14, 0.82, side * 0.37, 0xc0a775),
      box(0.1, 0.09, 0.7, 1.14, 1.52, side * 0.37, 0xc0a775),
    )
    parts.push(box(2.7, 0.13, 0.08, -0.25, 1.45, side * 1.34, 0x897d66))
  }
  parts.push(
    crate(1.35, 0.3, -1.02, 0.58),
    crate(1.35, 0.3, 0.98, 0.58),
    box(0.09, 0.3, 0.9, 1.13, 2.23, 0, 0xc8b271),
  )
  return passive(merge(parts))
}

function logistics(): TierModel {
  const parts = foundation(3.7, 3.4, true)
  for (const x of [-1.4, 0.7])
    for (const z of [-1.3, 0.35]) parts.push(box(0.15, 3.05, 0.15, x, 1.825, z, STEEL))
  parts.push(roof(3.75, 2.3, -0.05, 3.65, -0.45, 0x78918a))
  for (const z of [-1.22, -0.25]) {
    parts.push(box(1.65, 1.25, 0.8, -0.5, 0.925, z, z < -1 ? 0xa76e47 : 0x537d80))
    for (let i = 0; i < 5; i++)
      parts.push(box(0.06, 1.13, 0.04, -1.15 + i * 0.32, 0.925, z + 0.42, 0xb2b49a))
  }
  parts.push(
    box(0.55, 0.4, 0.55, 0.98, 0.5, 1.04, 0x6d7a68),
    pole(0.09, 0.13, 3.8, 0.98, 2.35, 1.04, 0xb19d57),
    beam([0.98, 4.18, 1.04], [-0.4, 3.9, 1.04], 0.1, 0xc1ae66),
    pole(0.025, 0.025, 1.6, -0.4, 3.1, 1.04, 0x485b53),
    crate(0.6, 0.3, 0.87, 0.65),
    crate(-0.65, 0.3, 0.9, 0.6),
  )
  return passive(merge(parts))
}

export const CC_BUILDERS: Record<CcTierId, () => TierModel> = {
  shed,
  warehouse,
  logistics,
  // 码头链三级在 `harborDock.ts`（湾头东角码头台上的小码头 → 船坞 → 港务站）。
  pier: () => harborDock(0),
  shipyard: () => harborDock(1),
  portoffice: () => harborDock(2),
}
