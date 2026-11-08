import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { barrel, box, boxYaw, paint, pole, towerBaseGeometry, towerHeadGeometry } from './legacy'
import { TOWER_ANCHORS } from './anchors'
import type { TowerLevel, TowerModel } from './contract'

type Kind = keyof typeof TOWER_ANCHORS
export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts)!
  parts.forEach((p) => p.dispose())
  return merged
}

/** An open timber watchtower with cross braces: a tall silhouette distinct from the cannon. */
function timberBase(level: number, height: number): THREE.BufferGeometry {
  const parts = [box(3.5, 0.28, 3.5, 0, 0.14, 0, 0x9c8b70)]
  for (const x of [-1.25, 1.25])
    for (const z of [-1.25, 1.25]) {
      parts.push(box(0.28 + level * 0.04, height - 0.3, 0.28, x, height / 2, z, 0x64452c))
    }
  for (const z of [-1.25, 1.25])
    for (const sign of [-1, 1]) {
      const brace = box(0.15, height * 0.95, 0.15, 0, 0, 0, 0x9c7047)
      brace.rotateZ(sign * 0.65).translate(0, height / 2, z)
      parts.push(brace)
    }
  parts.push(box(3.3, 0.25, 3.3, 0, height - 0.12, 0, 0xad8051))
  for (const z of [-1.5, 1.5])
    parts.push(box(3.2, 0.6 + level * 0.1, 0.18, 0, height + 0.2, z, 0x795334))
  if (level >= 2)
    for (const x of [-1.55, 1.55]) parts.push(box(0.13, 1.1, 2.5, x, height * 0.5, 0, 0x3d5559))
  if (level === 3)
    parts.push(
      pole(0.05, 0.05, 1.6, -1.3, height + 0.8, -1.3, 0xc6aa66),
      box(0.75, 0.45, 0.05, -0.95, height + 1.4, -1.3, 0x236577),
    )
  return merge(parts)
}

function bowHead(level: number, heavy: boolean): THREE.BufferGeometry {
  const parts = [
    paint(new THREE.CylinderGeometry(0.55, 0.65, 0.25, 8).translate(0, 0.12, 0), 0x56452f),
  ]
  // Bow limbs and taut string, viewed from above. Upgrades add crossbows, never gun barrels.
  const count = heavy ? level : level === 3 ? 3 : level
  for (let i = 0; i < count; i++) {
    const z = (i - (count - 1) / 2) * (heavy ? 0.62 : 0.68)
    parts.push(box(heavy ? 2.7 : 2.1, 0.2, 0.2, 0.45, 0.75, z, 0x946039))
    for (const side of [-1, 1]) {
      parts.push(
        boxYaw(0.15, 0.22, heavy ? 1.5 : 1.0, 0.9, 0.78, z + side * 0.55, 0xd0b784, side * -0.4),
      )
      parts.push(boxYaw(1.3, 0.045, 0.045, 0.1, 0.85, z + side * 0.45, 0xe5d8b4, side * -0.6))
    }
    parts.push(box(heavy ? 3.0 : 2.2, 0.06, 0.06, heavy ? 0.6 : 0.55, 0.85, z, 0xd8cead))
  }
  return merge(parts)
}

export function createTowerModel(kind: Kind): TowerModel {
  const levels = [1, 2, 3].map((level) => {
    let base: THREE.BufferGeometry
    let head: THREE.BufferGeometry
    if (kind === 'cannon') {
      base = towerBaseGeometry()
      const parts = [towerHeadGeometry()]
      if (level >= 2) parts.push(box(0.22, 1.3, 1.9, 0.45, 1.1, 0, 0x414e5c))
      if (level === 3)
        for (const z of [-0.48, 0.48]) parts.push(barrel(0.18, 0.24, 2.1, 1.25, 0.85, z, 0x293139))
      head = merge(parts)
    } else if (kind === 'machinegun') {
      const parts = [
        paint(new THREE.CylinderGeometry(1.4, 1.5, 0.25, 10).translate(0, 0.125, 0), 0x6e7564),
      ]
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5
        parts.push(
          boxYaw(0.85, 0.45, 0.5, Math.sin(a) * 1.25, 0.55, Math.cos(a) * 1.25, 0x9c9770, a),
        )
      }
      parts.push(pole(0.3, 0.5, 1.0, 0, 0.6, 0, 0x49594e))
      base = merge(parts)
      const gun = [
        box(1.1, 0.55, 0.65, 0, 0.6, 0, 0x485b4b),
        box(0.12, 1, 1.5, 0.35, 0.65, 0, 0x60775e),
      ]
      for (let i = 0; i < level; i++)
        gun.push(barrel(0.075, 0.11, 1.6, 0.9, 0.7, (i - (level - 1) / 2) * 0.27, 0x242c2a))
      gun.push(box(0.55, 0.5, 0.4, -0.2, 0.55, -0.6, 0x9c874b))
      head = merge(gun)
    } else {
      base = timberBase(level, TOWER_ANCHORS[kind].headY)
      head = bowHead(level, kind === 'ballista')
    }
    return {
      base,
      head,
      ...TOWER_ANCHORS[kind],
      footprint: kind === 'cannon' ? 2.2 : kind === 'machinegun' ? 1.7 : 2.5,
    } satisfies TowerLevel
  })
  return { levels: levels as unknown as TowerModel['levels'] }
}
