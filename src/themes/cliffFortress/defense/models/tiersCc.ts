import * as THREE from 'three'
import { box, paint, pole, hullGeometry } from './legacy'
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

/** Water-side geometry is contiguous after the land pad, so footprint excludes only the jetty. */
function dock(stage: 0 | 1 | 2): TierModel {
  const end = 4.8 + stage * 0.45,
    width = 1.3 + stage * 0.3
  const land = merge(foundation(2.6 + stage * 0.35, 2.5 + stage * 0.35, stage === 2))
  const landVertexCount = land.getAttribute('position').count
  const footprint = radius(land)
  const parts = [land]
  if (stage === 0) {
    for (let i = 0; i < 12; i++) {
      const step = (end - 0.7) / 12
      parts.push(
        box(step, 0.16, width, 0.7 + (i + 0.5) * step, 0.4, 0, i % 2 ? 0xa48756 : 0x96794e),
      )
    }
    parts.push(
      box(1.25, 1.3, 1.06, 3.72, 1.13, 0, 0xb09968),
      roof(1.55, 1.3, 3.72, 2.07, 0, 0x7b6546),
      gables(1.25, 1.06, 3.72, 1.74, 2.03, 0xb09968),
      box(0.06, 0.8, 0.46, 4.375, 0.98, 0, 0x5f5340),
    )
  } else {
    parts.push(box(end - 0.7, 0.32, width, (end + 0.7) / 2, 0.4, 0, stage === 1 ? STONE : 0x8e9b8d))
    for (const z of [-width / 2, width / 2])
      parts.push(
        box(end - 0.7, 0.13, 0.14, (end + 0.7) / 2, 0.62, z, stage === 1 ? 0x746c56 : STEEL),
      )
  }
  for (const x of [1.1, 2.8, end - 0.2])
    for (const side of [-1, 1]) {
      parts.push(
        pole(
          0.09,
          0.11,
          1.45,
          x,
          0.075,
          side * (width / 2 - 0.12),
          stage === 0 ? TIMBER : 0x687a71,
        ),
      )
      parts.push(pole(0.12, 0.12, 0.22, x, 0.89, side * (width / 2 - 0.12), 0x5a685b))
    }
  if (stage === 1) {
    for (const z of [-1.05, 1.05]) {
      parts.push(
        box(0.2, 3.0, 0.2, 2.65, 2.06, z, TIMBER),
        beam([1.8, 0.6, z], [2.65, 2.9, z], 0.09, 0xad9162),
      )
    }
    parts.push(
      box(0.24, 0.2, 2.6, 2.65, 3.65, 0, 0x9e7d50),
      pole(0.03, 0.03, 1.4, 2.65, 2.85, 0, 0x544d3c),
    )
    parts.push(box(2.8, 0.2, 1.2, 2.8, 0.72, 0, 0x6e6956))
    const boat = hullGeometry(
      2.7,
      0.48,
      [
        { u: 0, w: 0.75, sheer: 0.35, keel: -0.12 },
        { u: 0.25, w: 1, sheer: 0.4, keel: -0.22 },
        { u: 0.7, w: 0.85, sheer: 0.42, keel: -0.2 },
        { u: 1, w: 0, sheer: 0.6, keel: 0.12 },
      ],
      0.1,
      { hull: 0x8c6845, bottom: 0x61563e, trim: 0xc2a56d, deck: 0xb49a6f, inner: 0x90734e },
    )
    parts.push(boat.translate(2.8, 1.04, 0))
  }
  if (stage === 2) {
    parts.push(
      box(1.55, 2.4, 1.9, 1.4, 1.76, 0, 0x8a9c94),
      box(1.8, 0.18, 2.1, 1.4, 3.05, 0, 0x56736d),
    )
    for (const z of [-0.97, 0.97]) parts.push(box(1.3, 0.7, 0.055, 1.4, 2.35, z, 0x527d82))
    parts.push(
      box(0.055, 0.7, 1.55, 2.2, 2.35, 0, 0x6a9a9c),
      pole(0.12, 0.17, 3.3, 3.65, 2.1, -0.65, 0xb7a65b),
      beam([3.65, 3.73, -0.65], [5.1, 4.2, -0.65], 0.1, 0xc7b86b),
      pole(0.025, 0.025, 1.5, 5.1, 3.45, -0.65, 0x52675d),
      pole(0.055, 0.055, 0.5, 1.45, 3.4, 0, STEEL),
      paint(
        new THREE.CylinderGeometry(0.24, 0.28, 0.45, 8)
          .rotateZ(-Math.PI / 2)
          .translate(1.55, 3.7, 0),
        0x54695e,
      ),
      paint(
        new THREE.CircleGeometry(0.2, 8).rotateY(Math.PI / 2).translate(1.78, 3.7, 0),
        0xeee0a5,
      ),
    )
  }
  const base = merge(parts)
  base.userData.dock = { landVertexCount, launch: [end, 0, 0], deckY: stage === 0 ? 0.48 : 0.56 }
  return { base, head: null, headY: 0, muzzle: null, footprint }
}

export const CC_BUILDERS: Record<CcTierId, () => TierModel> = {
  shed,
  warehouse,
  logistics,
  pier: () => dock(0),
  shipyard: () => dock(1),
  portoffice: () => dock(2),
}
