import * as THREE from 'three'
import { barrel, box, pole } from './legacy'
import { merge } from './towers'
import { beam, cabin, cleanHull, mast, sail, skullFlag } from './shipGeometry'
import type { BoatModel } from './contract'
import { createPolyforkEscort } from './polyforkEscort'

export function createProceduralEscort(act: 1 | 2 | 3): BoatModel {
  const kind = act === 1 ? 'junk' : act === 2 ? 'galleon' : 'freighter'
  const parts: THREE.BufferGeometry[] = [cleanHull(11.5, 3.4, kind)]
  const deck = (2.4 * 11.5) / 36
  parts.push(
    cabin(
      -4.0,
      deck,
      2.0,
      2.0,
      act === 3 ? 1.5 : 0.8,
      act === 1 ? 0x744330 : act === 2 ? 0x604537 : 0x75827e,
    ),
  )
  let flagY: number, flagX: number
  if (act === 1) {
    flagX = 0
    flagY = 6.0
    parts.push(mast(0, flagY, deck), sail(0.07, 2.0, 5.4, 1.35, 0xd6b37d, 'junk'))
    for (let i = 0; i < 5; i++)
      parts.push(beam([0, 2 + i * 0.85, -1.0], [0, 2 + i * 0.85, 1.5], 0.04, 0x8c6742))
  } else if (act === 2) {
    flagX = -1.8
    flagY = 6.2
    for (const [x, top] of [
      [-1.8, 6.2],
      [2, 5.2],
    ] as const) {
      parts.push(mast(x, top, deck), sail(x, 1.9, top - 0.65, 2.2, 0xd9cdb6, 'foreaft'))
      parts.push(beam([x, 2.1, 0], [x + 2.0, 2.1, 0], 0.08, 0x664a35))
    }
    parts.push(barrel(0.08, 0.12, 0.9, 4.3, 1.4, 0, 0x292a29))
  } else {
    flagX = -2.9
    flagY = 5.1
    parts.push(mast(flagX, flagY, 2.3), box(0.1, 0.1, 1.8, flagX, 4.7, 0, 0xb0b4a8))
    parts.push(box(0.8, 1.2, 0.7, -4.2, 3, 0, 0x353e40), box(1.5, 0.45, 1.5, -4, 3.8, 0, 0x8f9890))
    parts.push(
      barrel(0.1, 0.15, 1.0, 4.3, 1.5, 0, 0x303a37),
      pole(0.23, 0.3, 0.6, 3.9, 1.0, 0, 0x68776b),
    )
  }
  const guns: BoatModel['guns'] = [[2.1, 0.8, -1.65], [2.1, 0.8, 1.65]]
  if (act === 2) for (const side of [-1, 1])
    parts.push(box(0.25, 0.25, 0.65, 2.1, 0.8, side * 1.35, 0x292a29))
  const flag = skullFlag(0.7)
  flag.translate(flagX, flagY, 0)
  parts.push(flag)
  const geometry = merge(parts)
  geometry.computeBoundingBox()
  const b = geometry.boundingBox!
  return {
    geometry,
    guns,
    length: 2 * Math.max(Math.abs(b.min.x), Math.abs(b.max.x)),
    width: 2 * Math.max(Math.abs(b.min.z), Math.abs(b.max.z)),
    mast: [flagX, b.max.y + 0.2, 0],
    wakeAnchor: [b.min.x, 0, 0],
  }
}

export function createEscort(act: 1 | 2 | 3): BoatModel {
  return act === 3 ? createPolyforkEscort() : createProceduralEscort(act)
}
