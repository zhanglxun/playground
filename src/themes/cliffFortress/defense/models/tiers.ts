import * as THREE from 'three'
import { barrel, box, boxYaw, paint, pole } from './legacy'
import { createTowerModel, merge } from './towers'
import type { TierModel, TowerLevel } from './contract'
import { CB_BUILDERS, type CbTierId } from './tiersCb'
import { CC_BUILDERS, type CcTierId } from './tiersCc'

export type TierId =
  | 'arrow'
  | 'repeater'
  | 'musket'
  | 'machinegun'
  | 'trebuchet'
  | 'bronze'
  | 'cannon'
  | 'rocket'
  | CbTierId
  | CcTierId

/** Reuse one existing level while releasing every unselected geometry. */
function oldLevel(kind: 'arrow' | 'cannon' | 'machinegun', level: 0 | 1 | 2): TowerLevel {
  const model = createTowerModel(kind)
  model.levels.forEach((entry, i) => {
    if (i !== level) {
      entry.base.dispose()
      entry.head.dispose()
    }
  })
  return model.levels[level]
}
function arrow(): TierModel {
  const model = oldLevel('arrow', 0)
  model.base.scale(0.85, 1, 0.85)
  return { ...model, footprint: 2.125 }
}
function repeater(): TierModel {
  const parts = [box(2.6, 0.3, 2.6, 0, 0.15, 0, 0x9c8b70)]
  for (const x of [-1.1, 1.1])
    for (const z of [-1.1, 1.1]) {
      parts.push(box(0.27, 4.4, 0.27, x, 2.5, z, 0x5f3f29))
      parts.push(boxYaw(0.11, 1.8, 0.11, x, 1.5, z, 0x97714e, 0, 0.45))
    }
  parts.push(box(2.7, 0.22, 2.7, 0, 2.3, 0, 0x9e754a), box(2.9, 0.22, 2.9, 0, 4.55, 0, 0xb18954))
  for (const z of [-1.3, 1.3]) parts.push(box(2.65, 0.55, 0.12, 0, 4.85, z, 0x795237))
  const old = oldLevel('arrow', 1)
  old.base.dispose()
  const head = merge([
    old.head,
    box(0.75, 0.7, 0.75, -0.45, 1.1, 0, 0x6c4c31),
    box(0.8, 0.12, 0.8, -0.45, 1.5, 0, 0xad8151),
  ])
  return { base: merge(parts), head, headY: 4.65, muzzle: [1.65, 0.85, 0], footprint: 2.1 }
}
function musket(): TierModel {
  const parts = [
    paint(new THREE.CylinderGeometry(1.55, 1.85, 0.35, 8).translate(0, 0.175, 0), 0x988874),
    paint(new THREE.CylinderGeometry(1.35, 1.6, 5.0, 8).translate(0, 2.85, 0), 0xafa18b),
    paint(new THREE.CylinderGeometry(1.72, 1.5, 0.25, 8).translate(0, 5.35, 0), 0x7d7063),
  ]
  // Tall firing slits, masonry bands and merlons make this a fortified tower.
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4,
      x = Math.cos(a),
      z = Math.sin(a)
    parts.push(boxYaw(0.33, 0.7, 0.08, x * 1.51, 2.75, z * 1.51, 0x332e2b, Math.PI / 2 - a))
    parts.push(boxYaw(0.45, 0.45, 0.32, x * 1.5, 5.65, z * 1.5, 0x827768, Math.PI / 2 - a))
  }
  const head = merge([
    paint(new THREE.CylinderGeometry(0.75, 0.88, 0.25, 8).translate(0, 0.125, 0), 0x51463d),
    box(0.2, 0.95, 1.4, 0.35, 0.65, 0, 0x746d5f),
    box(1.5, 0.28, 0.33, 0.35, 0.63, 0, 0x705036),
    barrel(0.1, 0.13, 1.9, 0.9, 0.75, 0, 0x303033),
  ])
  return { base: merge(parts), head, headY: 5.48, muzzle: [1.85, 0.75, 0], footprint: 1.85 }
}
function machinegun(): TierModel {
  const model = oldLevel('machinegun', 1)
  model.base.scale(1.25, 1.22, 1.25).translate(0, 4.6, 0)
  const support = [
    paint(new THREE.CylinderGeometry(1.65, 1.9, 4.6, 8).translate(0, 2.3, 0), 0x59645b),
    paint(new THREE.CylinderGeometry(1.9, 2.1, 0.3, 8).translate(0, 0.15, 0), 0x7d8477),
  ]
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    support.push(
      boxYaw(0.3, 1, 0.08, Math.cos(a) * 1.78, 2.7, Math.sin(a) * 1.78, 0x343f39, Math.PI / 2 - a),
    )
  }
  return {
    ...model,
    base: merge([...support, model.base]),
    headY: model.headY * 1.22 + 4.6,
    footprint: model.footprint * 1.25,
  }
}
function trebuchet(): TierModel {
  const parts = [box(2.8, 0.28, 2.8, 0, 0.14, 0, 0x806044)]
  for (const side of [-1, 1]) {
    parts.push(box(0.25, 2.25, 0.24, 0, 1.25, side * 0.95, 0x68472e))
    for (const sign of [-1, 1]) {
      const brace = box(0.17, 2.6, 0.17, 0, 0, 0, 0x97744a)
      brace.rotateZ(sign * 0.54).translate(0, 1.2, side * 0.95)
      parts.push(brace)
    }
  }
  const arm = box(3.4, 0.25, 0.25, 0.35, 0.58, 0, 0x67442b)
  arm.rotateZ(0.2)
  const head = merge([
    pole(0.35, 0.35, 0.25, 0, 0.12, 0, 0x4f4436),
    arm,
    box(0.65, 0.72, 0.75, -1.2, 0.2, 0, 0x51483b),
    box(0.55, 0.25, 0.7, 2.1, 1.05, 0, 0x7d5b3e),
    paint(new THREE.DodecahedronGeometry(0.35, 0).translate(2.2, 1.3, 0), 0x777064),
  ])
  return { base: merge(parts), head, headY: 2.25, muzzle: [2.52, 1.3, 0], footprint: 2.0 }
}
function bronze(): TierModel {
  const base = merge([
    paint(new THREE.CylinderGeometry(1.65, 1.8, 0.4, 8).translate(0, 0.2, 0), 0x96836a),
    box(2.6, 0.6, 2.5, 0, 0.7, 0, 0x68503b),
    box(2.8, 0.2, 2.7, 0, 1.05, 0, 0x917557),
  ])
  const head = merge([
    paint(new THREE.CylinderGeometry(0.9, 1.0, 0.22, 8).translate(0, 0.11, 0), 0x4d4032),
    box(1.7, 0.48, 0.8, 0, 0.5, 0, 0x725030),
    barrel(0.25, 0.36, 2.3, 0.95, 0.85, 0, 0x9f7a3d),
    barrel(0.31, 0.31, 0.18, 2.05, 0.85, 0, 0xc09a51),
  ])
  base.scale(1, 2.35, 1)
  return { base, head, headY: 1.15 * 2.35, muzzle: [2.14, 0.85, 0], footprint: 1.95 }
}
function cannon(): TierModel {
  const model = oldLevel('cannon', 2)
  model.base.scale(1, 1.2, 1)
  model.head.scale(1, 1.2, 1)
  return {
    ...model,
    headY: model.headY * 1.2,
    muzzle: [model.muzzle[0], model.muzzle[1] * 1.2, model.muzzle[2]],
  }
}
function rocket(): TierModel {
  const base = merge([
    paint(new THREE.CylinderGeometry(1.9, 2.08, 0.36, 10).translate(0, 0.18, 0), 0x77796a),
    paint(new THREE.CylinderGeometry(1.55, 1.68, 0.6, 10).translate(0, 0.66, 0), 0x57645a),
    box(2.4, 0.35, 2.5, 0, 1.1, 0, 0x4a5b4e),
  ])
  base.scale(1.04, 2.4, 1.04)
  const parts = [
    paint(new THREE.CylinderGeometry(1.05, 1.1, 0.22, 8).translate(0, 0.11, 0), 0x38483e),
    box(1.9, 0.4, 1.8, 0, 0.45, 0, 0x566b57),
    box(0.18, 1.15, 2, 0.25, 0.8, 0, 0x3b4f43),
  ]
  const angle = -Math.PI / 2 + 0.25
  for (const z of [-0.65, 0, 0.65]) {
    const tube = new THREE.CylinderGeometry(0.19, 0.19, 2.4, 8)
      .rotateZ(angle)
      .translate(0.8, 0.8, z)
    parts.push(paint(tube, 0x8e9e86))
    const nose = new THREE.CylinderGeometry(0, 0.19, 0.4, 8)
      .rotateZ(angle)
      .translate(0.8 + 1.4 * Math.cos(0.25), 0.8 + 1.4 * Math.sin(0.25), z)
    parts.push(paint(nose, 0xd0d1b6))
  }
  return {
    base,
    head: merge(parts),
    headY: 1.28 * 2.4,
    muzzle: [0.8 + 1.6 * Math.cos(0.25), 0.8 + 1.6 * Math.sin(0.25), 0],
    footprint: 2.08 * 1.04,
  }
}

const BUILDERS: Record<TierId, () => TierModel> = {
  arrow,
  repeater,
  musket,
  machinegun,
  trebuchet,
  bronze,
  cannon,
  rocket,
  ...CB_BUILDERS,
  ...CC_BUILDERS,
}
export const createTierModel = (id: TierId): TierModel => BUILDERS[id]()
