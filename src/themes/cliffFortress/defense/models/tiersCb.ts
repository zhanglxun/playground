import * as THREE from 'three'
import { barrel, boxYaw } from './legacy'
import {
  beam,
  box,
  paint,
  pole,
  merge,
  drum,
  emplacement,
  gunTube,
  missileRack,
  complete,
  signalPlinth,
  IRON,
  STONE,
  CONCRETE,
  WOOD,
  BRASS,
} from './tiersCbGeometry'
import type { TierModel } from './contract'

export type CbTierId =
  | 'ballista'
  | 'mortar'
  | 'coastal'
  | 'asm'
  | 'watch'
  | 'flak'
  | 'sam'
  | 'beacon'
  | 'lamp'
  | 'signal'
  | 'radar'
  | 'palisade'
  | 'stonewall'
  | 'bunker'
  | 'fortress'

function ballista(): TierModel {
  const { base, headY } = emplacement(0)
  const parts = [drum(0.65, 0.18, 0.09, WOOD), box(2.75, 0.32, 0.65, 0.1, 0.6, 0, WOOD)]
  for (const side of [-1, 1]) {
    parts.push(beam([-0.65, 0.15, side * 0.48], [0.1, 0.65, side * 0.48], 0.18, 0xb18a50))
    parts.push(beam([0.95, 0.7, 0], [0.65, 0.85, side * 1.15], 0.19, 0xa57a44))
    parts.push(beam([0.65, 0.85, side * 1.15], [0.2, 0.95, side * 1.65], 0.15, WOOD))
    parts.push(beam([-0.8, 0.86, 0], [0.2, 0.95, side * 1.65], 0.028, 0xd1be87))
    parts.push(box(0.7, 0.38, 0.14, -0.7, 0.6, side * 0.55, IRON))
  }
  parts.push(box(2.85, 0.07, 0.07, 0.85, 0.89, 0, 0xd8bb7b))
  parts.push(
    paint(
      new THREE.ConeGeometry(0.14, 0.45, 4).rotateZ(-Math.PI / 2).translate(2.48, 0.89, 0),
      IRON,
    ),
  )
  parts.push(barrel(0.1, 0.1, 1.35, -0.85, 0.52, 0, BRASS))
  const head = merge(parts)
  head.userData.barrelAxis = [1, 0, 0]
  return complete(base, head, headY, [2.705, 0.89, 0])
}

function mortar(): TierModel {
  const { base, headY } = emplacement(1)
  const tube = gunTube(1.95, 0.47, 0.62, [0.28, 1.12, 0], Math.PI / 3, 0x706242)
  const parts = [drum(0.78, 0.2, 0.1, IRON), tube.geometry]
  for (const z of [-0.68, 0.68]) parts.push(box(1.25, 0.85, 0.22, -0.1, 0.53, z, 0x66533c))
  parts.push(barrel(0.19, 0.19, 0.22, -0.65, 0.85, 0.82, BRASS))
  const head = merge(parts)
  head.userData.barrelAxis = tube.axis
  return complete(base, head, headY, tube.muzzle)
}

function coastal(): TierModel {
  const { base, headY } = emplacement(2)
  const tube = gunTube(3.65, 0.22, 0.35, [0.85, 0.95, 0], 0.12, 0x48554b)
  const parts = [
    drum(0.9, 0.23, 0.115, IRON),
    tube.geometry,
    box(1.8, 0.55, 1.25, -0.12, 0.48, 0, 0x6c785f),
  ]
  for (const z of [-0.7, 0.7]) {
    parts.push(box(0.22, 1.6, 0.65, 0.35, 1.2, z, 0x7a8572))
    parts.push(beam([-0.8, 0.35, z], [0.25, 1.25, z], 0.13, IRON))
  }
  parts.push(box(0.22, 0.5, 1.9, 0.35, 0.6, 0, 0x7a8572))
  const head = merge(parts)
  head.userData.barrelAxis = tube.axis
  return complete(base, head, headY, tube.muzzle)
}

function asm(): TierModel {
  const { base, headY } = emplacement(3),
    rack = missileRack(Math.PI / 6, false)
  rack.head.userData.barrelAxis = rack.axis
  return complete(base, rack.head, headY, rack.muzzle)
}

function watch(): TierModel {
  const parts = [drum(1.55, 0.24, 0.12, STONE)]
  for (const x of [-0.83, 0.83])
    for (const z of [-0.83, 0.83]) parts.push(box(0.21, 3.15, 0.21, x, 1.815, z, WOOD))
  for (const z of [-0.84, 0.84])
    for (const side of [-1, 1])
      parts.push(
        beam(
          [-0.83, 0.45 + (side === 1 ? 0 : 1.3), z],
          [0.83, 1.75 + (side === 1 ? 0 : -1.3), z],
          0.13,
          0xa68250,
        ),
      )
  parts.push(box(2.15, 0.18, 2.15, 0, 3.25, 0, 0xb28a54))
  for (const side of [-1, 1]) {
    parts.push(box(2.05, 0.12, 0.12, 0, 3.9, side, WOOD))
    parts.push(box(0.12, 0.12, 2.05, side, 3.9, 0, WOOD))
    for (const x of [-0.9, 0.9]) parts.push(box(0.12, 1.1, 0.12, x, 3.85, side * 0.9, WOOD))
  }
  // A broad tent roof, with the platform visibly open underneath.
  parts.push(
    paint(
      new THREE.ConeGeometry(1.7, 0.65, 4).rotateY(Math.PI / 4).translate(0, 4.45, 0),
      0x907446,
    ),
  )
  for (let i = 0; i < 7; i++) parts.push(box(0.7, 0.075, 0.1, 0, 0.6 + i * 0.38, -0.9, 0xb28a54))
  for (const x of [-0.35, 0.35]) parts.push(box(0.08, 2.65, 0.08, x, 1.85, -0.9, WOOD))
  const base = merge(parts)
  const bow = beam([-0.45, 0.15, 0], [0.9, 1.5, 0], 0.16, WOOD)
  const head = merge([bow, beam([0.25, 0.85, -0.8], [0.25, 0.85, 0.8], 0.12, WOOD),
    beam([0.1, 0.7, 0], [1.02, 1.62, 0], 0.05, BRASS)])
  head.userData.barrelAxis = [Math.SQRT1_2, Math.SQRT1_2, 0]
  return complete(base, head, 4.8, [1.02, 1.62, 0])
}

function flak(): TierModel {
  const { base: foundation, headY } = emplacement(2, true)
  const parts = [foundation]
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6
    parts.push(
      boxYaw(
        0.63,
        0.34,
        0.38,
        Math.cos(a) * 1.65,
        0.52,
        Math.sin(a) * 1.65,
        i % 2 ? 0x9c9d77 : 0xb1aa82,
        Math.PI / 2 - a,
      ),
    )
  }
  const tube = gunTube(3.45, 0.14, 0.23, [0.35, 1.95, 0], Math.PI / 3, IRON)
  const head = merge([
    drum(0.8, 0.2, 0.1, IRON),
    tube.geometry,
    box(1.15, 0.8, 1.25, -0.15, 0.6, 0, 0x6b7c61),
    box(0.18, 1.05, 1.75, 0.35, 0.8, 0, 0x849078),
    pole(0.22, 0.22, 0.2, -0.75, 0.4, -0.65, 0x514f40),
  ])
  head.userData.barrelAxis = tube.axis
  return complete(merge(parts), head, headY, tube.muzzle)
}

function sam(): TierModel {
  const { base, headY } = emplacement(3, true),
    rack = missileRack((70 * Math.PI) / 180, true)
  rack.head.userData.barrelAxis = rack.axis
  return complete(base, rack.head, headY, rack.muzzle)
}

function beacon(): TierModel {
  const parts = signalPlinth(1.55, 0x937450)
  parts.push(paint(new THREE.CylinderGeometry(1.05, 1.3, 2.35, 8).translate(0, 1.715, 0), 0x9b7d58))
  parts.push(drum(1.22, 0.18, 2.98, 0x76644c), drum(0.7, 0.25, 3.18, IRON))
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2
    parts.push(
      beam(
        [Math.cos(a) * 0.5, 3.25, Math.sin(a) * 0.5],
        [Math.cos(a + Math.PI) * 0.5, 3.3, Math.sin(a + Math.PI) * 0.5],
        0.16,
        WOOD,
      ),
    )
    parts.push(
      paint(
        new THREE.ConeGeometry(0.24, 0.65 + i * 0.08, 5).translate(
          Math.cos(a) * 0.28,
          3.58,
          Math.sin(a) * 0.28,
        ),
        i % 2 ? 0xf0bd50 : 0xd87332,
      ),
    )
  }
  parts.push(box(0.05, 0.95, 0.42, 1.26, 1.28, 0, 0x514332))
  return complete(merge(parts))
}

function lamp(): TierModel {
  const parts = signalPlinth(1.7, 0x8e7350)
  parts.push(paint(new THREE.CylinderGeometry(0.68, 1.12, 3.6, 12).translate(0, 2.34, 0), 0xd2c6a4))
  for (const y of [1.4, 2.7]) parts.push(drum(1.14 - (y - 0.54) * 0.12, 0.13, y, BRASS))
  parts.push(
    drum(0.95, 0.16, 4.17, 0x6c6656),
    drum(0.77, 0.95, 4.725, 0xc3b977),
    drum(0.96, 0.12, 5.26, IRON),
  )
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    parts.push(box(0.1, 1.08, 0.1, Math.cos(a) * 0.78, 4.75, Math.sin(a) * 0.78, WOOD))
  }
  parts.push(paint(new THREE.ConeGeometry(1.03, 0.65, 8).translate(0, 5.64, 0), 0x705b42))
  parts.push(box(0.07, 0.9, 0.42, 1.03, 1.03, 0, 0x6a5944))
  return complete(merge(parts))
}

function signal(): TierModel {
  const parts = signalPlinth(1.86, IRON)
  const bottom = 0.95,
    top = 0.38
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      parts.push(beam([sx * bottom, 0.54, sz * bottom], [sx * top, 5.8, sz * top], 0.14, 0x6d7567))
  for (let level = 0; level < 4; level++) {
    const y = 0.65 + level * 1.22,
      r0 = 0.94 - level * 0.135,
      r1 = r0 - 0.135
    for (const side of [-1, 1]) {
      parts.push(beam([-r0, y, side * r0], [r1, y + 1.22, side * r1], 0.08, BRASS))
      parts.push(beam([r0, y, side * r0], [-r1, y + 1.22, side * r1], 0.08, 0x828979))
      parts.push(beam([side * r0, y, -r0], [side * r1, y + 1.22, r1], 0.08, 0x828979))
    }
  }
  parts.push(
    box(1.45, 0.16, 1.45, 0, 5.85, 0, 0x687568),
    pole(0.065, 0.065, 1.65, 0, 6.35, 0, IRON),
  )
  for (const [y, color] of [
    [6.15, 0xc94f39],
    [6.65, 0xc4b57b],
  ] as const) {
    parts.push(
      box(0.62, 0.34, 0.055, 0.34, y, 0, color),
      box(0.2, 0.34, 0.055, 0.75, y, 0, 0xe8debd),
    )
  }
  parts.push(box(0.3, 0.4, 0.3, 0, 7.08, 0, 0xd1a34e))
  return complete(merge(parts))
}

function radar(): TierModel {
  const parts = signalPlinth(2.03, CONCRETE)
  parts.push(box(2.25, 2.1, 2.1, 0, 1.59, 0, CONCRETE), box(2.5, 0.18, 2.35, 0, 2.73, 0, 0x5d6d5d))
  for (const side of [-1, 1])
    for (let i = 0; i < 3; i++)
      parts.push(box(0.055, 0.16, 0.55, side * 1.15, 1.3 + i * 0.27, 0, IRON))
  parts.push(pole(0.23, 0.35, 3.1, 0, 4.37, 0, 0x697d6b), drum(0.75, 0.2, 5.99, 0x495b4d))
  const antenna = [beam([0, 6.05, 0], [0.1, 6.65, 0], 0.19, IRON)]
  // Curved slotted array: several shallow panels, with visible gaps rather than a solid box.
  for (let i = -4; i <= 4; i++) {
    const z = i * 0.32,
      x = 0.26 - z * z * 0.15
    antenna.push(box(0.1, 1.25, 0.22, x, 6.75, z, i % 2 ? 0xa0ad91 : 0x7c9079))
    antenna.push(beam([-0.35, 6.3, 0], [x, 6.75, z], 0.06, IRON))
  }
  const rotor = merge(antenna),
    start = parts.reduce((sum, p) => sum + p.getAttribute('position').count, 0)
  const count = rotor.getAttribute('position').count
  const base = merge([...parts, rotor])
  // The current renderer draws this statically. A future renderer can extract this range.
  base.userData.spinRange = { start, count }
  return { ...complete(base), spin: { pivot: [0, 6.05, 0], axis: 'y', speed: 0.45 } }
}

function palisade(): TierModel {
  const parts = [box(0.65, 0.12, 4.05, 0, 0.06, 0, 0x786449)]
  for (let i = 0; i < 10; i++) {
    const z = -1.8 + i * 0.4,
      h = i % 2 ? 1.4 : 1.55
    parts.push(pole(0.16, 0.19, h, 0, h / 2 + 0.12, z, i % 2 ? WOOD : 0x967049))
    parts.push(paint(new THREE.ConeGeometry(0.16, 0.36, 6).translate(0, h + 0.3, z), 0xb7945e))
  }
  for (const y of [0.5, 1.1]) parts.push(box(0.12, 0.17, 3.95, -0.24, y, 0, WOOD))
  for (const z of [-1.6, 1.6]) parts.push(beam([-0.5, 0.14, z], [-0.15, 1.15, z], 0.13, 0x7c5938))
  return complete(merge(parts))
}

function stonewall(): TierModel {
  const parts = [box(0.88, 0.18, 4.1, 0, 0.09, 0, 0x756c5d)]
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 6; i++)
      parts.push(
        box(
          0.74,
          0.43,
          0.64,
          0,
          0.41 + row * 0.44,
          -1.65 + i * 0.66,
          (row + i) % 2 ? 0xa0927c : 0x8d826e,
        ),
      )
  parts.push(box(0.84, 0.15, 4.08, 0, 1.56, 0, 0xb4a68a))
  for (let i = 0; i < 5; i++) parts.push(box(0.8, 0.48, 0.43, 0, 1.86, -1.7 + i * 0.85, 0x938873))
  return complete(merge(parts))
}

function bunker(): TierModel {
  const parts = [
    box(1.55, 0.2, 4, 0, 0.1, 0, 0x756f61),
    paint(
      new THREE.CylinderGeometry(1.35, 1.42, 1.28, 12, 1, false, 0, Math.PI).translate(0, 0.84, 0),
      0x989887,
    ),
    box(1.05, 1.28, 2.7, -0.525, 0.84, 0, 0x878d7f),
    box(0.08, 0.95, 0.65, -1.075, 0.68, 0, 0x3b453d),
    drum(1.48, 0.15, 1.52, 0x6e786b),
  ]
  for (const z of [-1.65, 1.65]) parts.push(box(1.3, 0.4, 0.36, 0, 0.4, z, 0x99977c))
  const tube = gunTube(1.65, 0.08, 0.11, [1.18, 0.4, 0], 0, IRON)
  const head = merge([
    drum(1.03, 0.54, 0.27, 0x727e6a),
    tube.geometry,
    box(0.09, 0.25, 0.72, 1.015, 0.4, 0, 0x242e29),
    box(1.5, 0.15, 1.5, 0, 0.62, 0, 0xadb09b),
  ])
  head.userData.barrelAxis = tube.axis
  return complete(merge(parts), head, 1.59, tube.muzzle)
}

function fortress(): TierModel {
  const parts = [
    box(2.45, 0.25, 3.6, 0, 0.125, 0, 0x73796e),
    box(2.25, 1.15, 3.3, 0, 0.825, 0, 0x8d9688),
    box(2.4, 0.18, 3.5, 0, 1.49, 0, 0x5a685b),
    box(1.8, 0.75, 2.65, 0, 1.955, 0, 0x9ca391),
    box(2.05, 0.18, 2.9, 0, 2.42, 0, 0x667562),
  ]
  for (const z of [-1.25, 0, 1.25]) parts.push(box(0.06, 0.26, 0.64, 1.15, 0.94, z, 0x293930))
  for (const side of [-1, 1])
    for (let i = 0; i < 3; i++)
      parts.push(box(0.52, 0.18, 0.06, -0.6 + i * 0.6, 1.99, side * 1.34, 0x3f4f43))
  const guns = [-0.3, 0.3].map((z) => gunTube(1.9, 0.095, 0.14, [1.1, 0.56, z], 0, IRON))
  const head = merge([
    drum(0.95, 0.55, 0.275, 0x485e4a),
    ...guns.map((g) => g.geometry),
    box(0.16, 0.75, 1.55, 0.45, 0.52, 0, 0x667d60),
    box(0.8, 0.3, 1.15, -0.2, 0.7, 0, 0x7e8f70),
  ])
  head.userData.barrelAxis = [1, 0, 0]
  return complete(merge(parts), head, 2.51, guns[0]!.muzzle)
}

export const CB_BUILDERS: Record<CbTierId, () => TierModel> = {
  ballista,
  mortar,
  coastal,
  asm,
  watch,
  flak,
  sam,
  beacon,
  lamp,
  signal,
  radar,
  palisade,
  stonewall,
  bunker,
  fortress,
}
