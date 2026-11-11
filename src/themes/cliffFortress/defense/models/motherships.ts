import * as THREE from 'three'
import { barrel, box, paint, pole } from './legacy'
import { merge } from './towers'
import { beam, cabin, cleanHull, mast, sail, skullFlag } from './shipGeometry'
import type { CrewSlot, MothershipModel, Point } from './contract'
import { createPolyforkMothership } from './polyforkMothership'

const DECK = 2.4
const GOLD = 0xb59251
const DARK = 0x302a27

function slots(): {
  deckSlots: Point[]
  crewSlots: CrewSlot[]
  davits: { pivot: Point; drop: Point }[]
  broadside: Point[]
} {
  const deckSlots: Point[] = []
  for (const x of [-6.5, -2.2, 2.2, 6.5])
    for (const z of [-2, 0, 2]) deckSlots.push([x, DECK + 0.06, z])
  const crewSlots: CrewSlot[] = []
  for (const x of [-9, -5, -1, 3, 7, 11])
    for (const side of [-1, 1])
      crewSlots.push({
        at: [x, DECK + 0.08, side * 3.25],
        facing: (side * Math.PI) / 2,
        pose: crewSlots.length % 3,
      })
  for (const side of [-1, 1]) {
    crewSlots.push({
      at: [-14, 5.08, side * 2.1],
      facing: (side * Math.PI) / 2,
      pose: side === 1 ? 0 : 1,
    })
    crewSlots.push({ at: [13, DECK + 0.08, side * 1.9], facing: 0, pose: 2 })
  }
  const broadside: Point[] = []
  for (const side of [-1, 1])
    for (const x of [-8, -4, 0, 4, 8]) broadside.push([x, 1.5, side * 4.08])
  return {
    deckSlots,
    crewSlots,
    davits: [-1, 1].map((side) => ({ pivot: [-14, 4, side * 3.6], drop: [-14, 0, side * 4] })),
    broadside,
  }
}

/** Shared castle/davits keep the crew/deck anchor geometry consistent across all eras. */
function shipHull(act: 1 | 2 | 3): THREE.BufferGeometry {
  const kind = act === 1 ? 'junk' : act === 2 ? 'galleon' : 'freighter'
  const parts = [cleanHull(36, 8, kind)]
  const castle = act === 1 ? 0x75442f : act === 2 ? 0x4d352b : 0x64716d
  // Submerged intersections avoid coincident roof/deck surfaces.
  parts.push(cabin(-14, DECK, 6.0, 5.4, 2.7, castle))
  parts.push(box(6.2, 0.2, 5.6, -14, 4.92, 0, act === 3 ? 0x7b8580 : 0x96704a))
  parts.push(
    box(6.1, 0.15, 0.15, -14, 5.3, -2.65, act === 3 ? 0x858c85 : GOLD),
    box(6.1, 0.15, 0.15, -14, 5.3, 2.65, act === 3 ? 0x858c85 : GOLD),
  )
  for (const side of [-1, 1]) {
    for (const x of [-15.5, -13.8, -12.1]) {
      parts.push(box(0.9, 0.56, 0.1, x, 3.8, side * 2.76, act === 3 ? 0x7eb3c4 : 0xe3b96c))
      parts.push(pole(0.06, 0.06, 0.7, x, 5.2, side * 2.6, GOLD))
    }
    // Features are offset from the hull side: no coplanar decals or stripes.
    for (const x of [-8, -4, 0, 4, 8]) {
      parts.push(box(1.05, 0.52, 0.12, x, 1.48, side * 4.07, DARK))
      if (act === 2) parts.push(box(0.85, 0.38, 0.12, x, 2.18, side * 4.07, DARK))
    }
    parts.push(beam([-15, 3.3, side * 3.35], [-15, 4.2, side * 3.7], 0.12, castle))
    parts.push(beam([-13, 3.3, side * 3.35], [-13, 4.2, side * 3.7], 0.12, castle))
    if (act === 1) {
      // Ship eyes on raised bow, white disk with dark pupil, both proud of the wood.
      const eye = new THREE.CylinderGeometry(0.52, 0.52, 0.09, 10)
        .rotateX(Math.PI / 2)
        .translate(15.1, 2.9, side * 2.88)
      const pupil = new THREE.CylinderGeometry(0.2, 0.2, 0.1, 8)
        .rotateX(Math.PI / 2)
        .translate(15.1, 2.9, side * 2.96)
      parts.push(paint(eye, 0xeee0b5), paint(pupil, 0x202020))
    }
  }
  if (act === 1) {
    // Broad flat stern and raised forecastle are characteristic of a Fujian junk.
    parts.push(box(2.2, 0.5, 4.0, -16.5, 5.15, 0, 0x74382f))
    parts.push(box(1.4, 0.24, 2.0, 16.3, 3.92, 0, 0x984b32))
  } else if (act === 2) {
    parts.push(beam([15, 3.5, 0], [18.2, 4.1, 0], 0.18, 0x71543b))
    parts.push(paint(new THREE.DodecahedronGeometry(0.55, 0).translate(17.65, 3.8, 0), GOLD))
  } else {
    parts.push(cabin(-14, 5.0, 3.7, 4.8, 1.1, 0x798984))
    parts.push(box(2.3, 1.6, 1.8, 10.1, 3.12, 0, 0x86553e))
    parts.push(box(2.3, 1.2, 1.8, 10.1, 4.46, 0, 0x617579))
    parts.push(
      paint(new THREE.CylinderGeometry(0.36, 0.48, 1.2, 8).translate(15.1, 3.05, 0), 0x626b64),
    )
    parts.push(barrel(0.18, 0.25, 1.5, 15.8, 3.65, 0, 0x2b3333))
  }
  return merge(parts)
}

function shipRig(act: 1 | 2 | 3): { rig: THREE.BufferGeometry; sails?: THREE.BufferGeometry; flagPivot: Point } {
  const parts: THREE.BufferGeometry[] = []
  const sails: THREE.BufferGeometry[] = []
  if (act === 3) {
    parts.push(box(2.1, 2.8, 1.8, -15, 7.2, 0, 0x414b4c))
    parts.push(box(2.2, 0.4, 1.9, -15, 8.8, 0, 0x2f3334))
    parts.push(mast(-12, 12.2, 5.9))
    parts.push(box(0.12, 0.16, 3.0, -12, 10.8, 0, 0x999c90))
    parts.push(box(0.4, 0.2, 2, -12, 12.0, 0, 0xb6bab0))
    parts.push(
      beam([8, 2.5, 0], [6, 6.3, 0], 0.15, 0xc2a14e),
      beam([6, 6.3, 0], [12, 5.0, 0], 0.14, 0xc2a14e),
    )
    return { rig: merge(parts), flagPivot: [-12, 12.2, 0] }
  }
  const masts: readonly (readonly [number, number, number, number])[] = [
    [-10, 14.4, 5.6, 2.9],
    [0, 17.5, 5.0, 3.4],
    [10, 13.6, 5.1, 2.7],
  ]
  for (const [x, top, bottom, width] of masts) {
    parts.push(mast(x, top, DECK))
    sails.push(
      sail(
        x + 0.1,
        bottom,
        top - 0.8,
        width,
        act === 1 ? 0xd5b17b : 0xd8cdb5,
        act === 1 ? 'junk' : 'square',
      ),
    )
    // The junk's multiple bamboo battens form its distinctive fan-like silhouette.
    const count = act === 1 ? 6 : 2
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1)
      const y = bottom + t * (top - bottom - 0.8)
      const span = act === 1 ? width * (0.65 + 0.35 * t) : width * (0.82 + 0.18 * t)
      parts.push(
        beam(
          [x - 0.02, y, -span * 0.72],
          [x - 0.02, y, span * 1.28],
          act === 1 ? 0.075 : 0.1,
          act === 1 ? 0x8c6842 : 0x705338,
        ),
      )
    }
    for (const side of [-1, 1])
      parts.push(beam([x, top - 1, 0], [x + 1.4, 2.9, side * 3.3], 0.035, 0xa4916f))
  }
  return { rig: merge(parts), sails: merge(sails), flagPivot: [0, 17.5, 0] }
}
/** Original lightweight models remain available for future distant LODs. */
export function createProceduralEraMothership(act: 1 | 2 | 3): MothershipModel {
  const anchor = slots(),
    { rig, sails, flagPivot } = shipRig(act)
  if (act === 3)
    for (const crew of anchor.crewSlots) {
      if (crew.at[0] === -14) crew.at = [crew.at[0], 6.08, crew.at[2]]
    }
  return {
    hull: shipHull(act),
    rig,
    sails,
    missiles: act === 3 ? [[10.8, 5.1, -0.55], [10.8, 5.1, 0.55]] : undefined,
    flag: skullFlag(2.3),
    flagPivot,
    addons: [null, null, null],
    ...anchor,
    bossDeck: [-14, act === 3 ? 6.08 : 5.08, 0],
    length: 36,
    width: 8,
    deckY: DECK,
  }
}

export function createEraMothership(act: 1 | 2 | 3): MothershipModel {
  return act === 2 ? createPolyforkMothership() : createProceduralEraMothership(act)
}
