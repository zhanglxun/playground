import * as THREE from 'three'
import { box, paint, pole, hullGeometry, barrel } from './legacy'
import { merge } from './towers'
import { beam } from './tiersCbGeometry'
import { unit } from './logisticsGeometry'
import type { BoatModel, UnitModel } from './contract'

export type LogisticsUnitId = 'patrolcar' | 'pack' | 'lootcrate' | 'buoy'

function patrolcar(): UnitModel {
  const parts = [
    box(2.7, 0.22, 1.2, 0, 0.42, 0, 0x485c4d),
    box(1.25, 0.35, 1.25, 0.72, 0.7, 0, 0xa59c6e),
    box(0.15, 0.16, 1.38, 1.425, 0.48, 0, 0x4a5145),
    box(0.15, 0.16, 1.38, -1.425, 0.48, 0, 0x4a5145),
    box(1.15, 0.12, 1.25, -0.73, 0.62, 0, 0x988965),
    box(0.12, 0.4, 1.2, -1.22, 0.8, 0, 0x7a825f),
    box(0.15, 0.45, 1.1, -0.45, 0.84, 0, 0x695a40),
    box(0.065, 0.35, 1.12, 0.2, 1.05, 0, 0x799996),
    box(0.4, 0.34, 0.5, -0.88, 0.85, 0, 0xc69a48),
  ]
  for (const x of [-0.92, 0.92])
    for (const side of [-1, 1]) {
      parts.push(
        paint(
          new THREE.CylinderGeometry(0.32, 0.32, 0.22, 8)
            .rotateX(Math.PI / 2)
            .translate(x, 0.32, side * 0.68),
          0x303c34,
        ),
      )
      parts.push(
        paint(
          new THREE.CylinderGeometry(0.13, 0.13, 0.025, 6)
            .rotateX(Math.PI / 2)
            .translate(x, 0.32, side * 0.8),
          0xa8ad91,
        ),
      )
    }
  for (const z of [-0.42, 0.42]) parts.push(box(0.04, 0.14, 0.2, 1.37, 0.75, z, 0xe1c77a))
  parts.push(
    pole(0.025, 0.025, 0.65, -0.82, 1.255, 0, 0x69664f),
    box(0.36, 0.22, 0.035, -0.62, 1.46, 0, 0x3a8e98),
  )
  return unit(merge(parts))
}

/**
 * 补给包：俯视角下要一眼认出来——木箱顶面一个红十字（白底），两道麻绳，
 * 一角插小旗，旁边靠一只帆布粮袋。总高 ≈ 0.95，落在地面上。
 */
function pack(): UnitModel {
  const parts = [
    // 箱身与盖
    box(1.0, 0.6, 1.0, 0, 0.3, 0, 0xc99a4a),
    box(1.08, 0.08, 1.08, 0, 0.64, 0, 0xe0b560),
    // 麻绳
    box(1.04, 0.05, 0.07, 0, 0.45, 0, 0xcdb78a),
    box(0.07, 0.05, 1.04, 0, 0.45, 0, 0xcdb78a),
    // 盖面红十字（白底）
    box(0.5, 0.03, 0.5, 0, 0.695, 0, 0xf4f0e2),
    box(0.4, 0.04, 0.12, 0, 0.71, 0, 0xd2402f),
    box(0.12, 0.04, 0.4, 0, 0.71, 0, 0xd2402f),
    // 小旗
    pole(0.025, 0.025, 0.36, 0.44, 0.82, -0.44, 0x5b4a30),
    box(0.3, 0.16, 0.025, 0.6, 0.88, -0.44, 0xd2402f),
    // 帆布粮袋
    paint(
      new THREE.IcosahedronGeometry(0.3, 0).scale(1, 0.8, 0.9).translate(-0.62, 0.24, 0.42),
      0xd9cba2,
    ),
  ]
  return unit(merge(parts))
}

function lootcrate(): UnitModel {
  const parts = [box(1.1, 0.12, 1, 0, -0.04, 0, 0x7e623c)]
  for (const side of [-1, 1]) {
    parts.push(
      box(0.12, 0.55, 1, side * 0.5, 0.22, 0, 0xa78043),
      box(1.1, 0.55, 0.12, 0, 0.22, side * 0.44, 0xb18a4f),
      barrel(0.25, 0.25, 1.6, 0, -0.05, side * 0.58, 0x517f80, 4),
    )
  }
  parts.push(
    box(0.12, 0.05, 1.68, 0, 0.05, 0, 0x71583a),
    paint(
      new THREE.IcosahedronGeometry(0.4, 0).scale(1, 0.5, 0.8).translate(-0.08, 0.37, 0),
      0xc9a041,
    ),
    paint(
      new THREE.CylinderGeometry(0.22, 0.22, 0.06, 6).rotateZ(0.15).translate(0.12, 0.55, 0.05),
      0xf1c850,
    ),
  )
  return unit(merge(parts))
}

function buoy(): UnitModel {
  const parts = [
    paint(new THREE.CylinderGeometry(0.55, 0.42, 0.5, 6).translate(0, -0.25, 0), 0x9a4939),
    paint(new THREE.CylinderGeometry(0.3, 0.55, 0.75, 6).translate(0, 0.375, 0), 0xbf4d3b),
    paint(new THREE.CylinderGeometry(0.25, 0.3, 0.3, 6).translate(0, 0.9, 0), 0xe6dec0),
    pole(0.055, 0.09, 1.7, 0, 1.9, 0, 0xb64835),
    beam([-0.6, -0.35, -0.65], [-0.9, 1.45, -0.8], 0.065, 0x746249),
  ]
  const light = paint(new THREE.IcosahedronGeometry(0.16, 0).translate(0, 2.82, 0), 0xf5c65f)
  const start = parts.reduce((n, g) => n + g.getAttribute('position').count, 0)
  const count = light.getAttribute('position').count
  // Lamp is authored as one sphere; the merged vertex range remains available for flashing.
  const geometry = merge([...parts, light])
  geometry.userData.light = { start, count, at: [0, 2.82, 0] }
  return unit(geometry)
}

export const LOGISTICS_UNIT_BUILDERS: Record<LogisticsUnitId, () => UnitModel> = {
  patrolcar,
  pack,
  lootcrate,
  buoy,
}

export function createPatrolBoat(): BoatModel {
  const parts = [
    hullGeometry(
      6,
      1,
      [
        { u: 0, w: 0.75, sheer: 0.43, keel: -0.22 },
        { u: 0.2, w: 1, sheer: 0.48, keel: -0.38 },
        { u: 0.68, w: 1, sheer: 0.52, keel: -0.38 },
        { u: 0.88, w: 0.58, sheer: 0.66, keel: -0.12 },
        { u: 1, w: 0, sheer: 0.82, keel: 0.22 },
      ],
      0.19,
      { hull: 0x668e8c, bottom: 0x364e50, trim: 0xc4bc91, deck: 0x9d9271, inner: 0x7a826f },
    ),
  ]
  parts.push(
    box(1.2, 0.65, 1.15, 0.1, 0.63, 0, 0xaeb79f),
    box(0.07, 0.37, 0.95, 0.73, 0.92, 0, 0x587f81),
    box(1.36, 0.11, 1.28, 0.1, 1.02, 0, 0xd7ccb0),
    box(0.7, 0.16, 1.0, -1.2, 0.45, 0, 0x8d825f),
  )
  parts.push(
    beam([-1.85, 0.35, 0], [-2.1, 1.7, 0], 0.07, 0xb69a59),
    beam([-2.1, 1.7, 0], [-2.8, 1.3, 0], 0.065, 0xb69a59),
    pole(0.025, 0.025, 0.7, -2.8, 0.98, 0, 0x515c51),
    pole(0.035, 0.035, 1.15, 2.15, 1.15, 0, 0x6c725b),
    box(0.45, 0.25, 0.035, 2.4, 1.55, 0, 0x3a8e98),
  )
  const geometry = merge(parts)
  geometry.computeBoundingBox()
  const b = geometry.boundingBox!
  return {
    geometry,
    length: 2 * Math.max(Math.abs(b.min.x), Math.abs(b.max.x)),
    width: 2 * Math.max(Math.abs(b.min.z), Math.abs(b.max.z)),
    mast: [2.15, b.max.y + 0.2, 0],
    wakeAnchor: [b.min.x, 0, 0],
  }
}
