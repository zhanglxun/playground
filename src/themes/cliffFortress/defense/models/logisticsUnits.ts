import * as THREE from 'three'
import { box, paint, pole, hullGeometry } from './legacy'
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
 * 一只波纹集装箱（长边沿 x，门在 +x 端）：八道竖肋、四根角柱、顶面一条亮带，
 * 俯视角和斜 45° 下都比旧木箱大一圈、轮廓长条形，一眼认出是“货”。
 * `cy` 是箱体中心高度，`color` 箱色，`band` 顶面亮带 / 门框色。
 */
function containerParts(
  length: number,
  width: number,
  height: number,
  cy: number,
  color: number,
  band: number,
) {
  const shade = (hex: number, k: number) => {
    const c = new THREE.Color(hex).multiplyScalar(k)
    return c.getHex()
  }
  const dark = shade(color, 0.72)
  const parts = [
    box(length, height, width, 0, cy, 0, color),
    // 顶面亮带：从上往下看，一条亮色长带是最强的识别特征。
    box(length * 0.82, 0.04, width * 0.46, 0, cy + height / 2 + 0.01, 0, band),
  ]
  // 三道竖肋（两侧）+ 门：够在斜 45° 下读出“波纹集装箱”，又守得住小件面数预算。
  for (const x of [-0.7, 0, 0.7].map((k) => k * (length / 2.4)))
    for (const side of [-1, 1])
      parts.push(box(0.12, height - 0.16, 0.05, x, cy, side * (width / 2 + 0.01), dark))
  parts.push(
    box(0.04, height - 0.14, width - 0.14, length / 2 + 0.01, cy, 0, dark),
    box(0.05, height - 0.1, 0.04, length / 2 + 0.03, cy, 0, band),
  )
  return parts
}

/**
 * 补给包：地面上的橙色集装箱（≈ 2.4 × 1.0 × 0.98），顶面一条奶白亮带，一角立小旗。
 * 落在地面上，总高 ≈ 1.0。
 */
function pack(): UnitModel {
  const parts = [
    ...containerParts(2.4, 1.0, 0.94, 0.47, 0xe0822c, 0xf6edd2),
    // 顶角小旗：俯视角下也有个亮点。
    pole(0.025, 0.025, 0.26, -0.95, 0.9, -0.34, 0x5b4a30),
  ]
  return unit(merge(parts))
}

/**
 * 战利品箱：半沉在水里的红色集装箱（吃水 0.3，露出 0.6），顶面黄带 + 一枚金币，
 * 箱头插一面橙旗方便在浪里找。艇上货物复用（缩小后码在前甲板）。
 */
function lootcrate(): UnitModel {
  const parts = [
    ...containerParts(2.4, 1.0, 0.9, 0.15, 0xc23f33, 0xf2c84b),
    paint(
      new THREE.CylinderGeometry(0.22, 0.22, 0.05, 8).rotateZ(0.12).translate(0.1, 0.64, 0),
      0xf1c850,
    ),
    pole(0.025, 0.025, 0.8, -1.05, 0.8, 0.3, 0x5b4a30),
    box(0.34, 0.2, 0.025, -0.88, 1.08, 0.3, 0xf28b2a),
  ]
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
