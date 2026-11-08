import * as THREE from 'three'
import { box, boxYaw, hullGeometry, jollyRoger, paint, pole } from './legacy'
import { merge } from './towers'
import type { MothershipModel, Point } from './contract'

const WOOD = 0x302b29
const GOLD = 0xb99748
const IRON = 0x1b1c1f
const DECK = 0x73543b
const deckY = 2.4

/** Double-sided curved sail panels with deliberately missing triangles for real tears. */
function tornSail(x: number, bottom: number, top: number, halfWidth: number): THREE.BufferGeometry {
  const positions: number[] = []
  const point = (col: number, row: number): [number, number, number] => {
    const u = col / 6,
      v = row / 4
    const z = (u * 2 - 1) * halfWidth * (0.78 + 0.22 * v)
    const y = bottom + v * (top - bottom) - (1 - (u * 2 - 1) ** 2) * (1 - v) * 0.3
    const billow = 0.38 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v)
    return [x + billow, y, z]
  }
  const triangle = (a: number[], b: number[], c: number[]) => {
    positions.push(...a, ...b, ...c, ...c, ...b, ...a)
  }
  for (let row = 0; row < 4; row++)
    for (let col = 0; col < 6; col++) {
      const a = point(col, row),
        b = point(col + 1, row),
        c = point(col + 1, row + 1),
        d = point(col, row + 1)
      // Omitted surface pieces read as ragged holes and a frayed hem from both sides.
      if (!(row === 0 && (col === 1 || col === 4))) triangle(a, b, c)
      if (!(row === 1 && col === 3)) triangle(a, c, d)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  return paint(g, 0x242428)
}

/** Three-masted pirate flagship, +x bow and y=0 waterline. Caller owns all geometries. */
export function createMothershipModel(): MothershipModel {
  const hullParts: THREE.BufferGeometry[] = [
    hullGeometry(
      36,
      4,
      [
        { u: 0, w: 0.7, sheer: 2.8, keel: -0.8 },
        { u: 0.1, w: 0.87, sheer: 2.8, keel: -1.6 },
        { u: 0.25, w: 1, sheer: 2.8, keel: -1.9 },
        { u: 0.68, w: 1, sheer: 2.8, keel: -1.9 },
        { u: 0.82, w: 0.75, sheer: 3.1, keel: -1.3 },
        { u: 0.94, w: 0.4, sheer: 3.8, keel: -0.3 },
        { u: 1, w: 0, sheer: 4.2, keel: 1.0 },
      ],
      0.4,
      { hull: 0x272527, bottom: 0x352221, trim: GOLD, deck: DECK, inner: WOOD },
    ),
    // Sterncastle steps up, leaving the central deck unobstructed for the boat inventory.
    box(6.4, 2.2, 6.1, -13.2, 3.5, 0, 0x39302a),
    box(6.8, 0.3, 6.6, -13.1, 4.75, 0, DECK),
    box(3.6, 1.0, 5.8, -14.5, 5.4, 0, 0x49362e),
    box(3.8, 0.18, 6.0, -14.5, 5.98, 0, GOLD),
    // Curved silhouette at the bow and a simple gilded figurehead.
    boxYaw(2.4, 0.35, 0.5, 16.3, 3.9, 0, GOLD, 0, -0.2),
    paint(new THREE.DodecahedronGeometry(0.65, 0).translate(17.65, 4.2, 0), 0xc5a958),
  ]
  for (const side of [-1, 1]) {
    // Gold moulding and red waterline run along the straight midships section.
    hullParts.push(box(18, 0.12, 0.1, 0, 2.4, side * 3.99, GOLD))
    hullParts.push(box(18, 0.13, 0.11, 0, 0.25, side * 4.0, 0x8d3029))
    for (const x of [-8, -4, 0, 4, 8]) {
      hullParts.push(box(1.35, 0.75, 0.1, x, 1.62, side * 4.01, GOLD))
      hullParts.push(box(1.08, 0.54, 0.12, x, 1.62, side * 4.07, IRON))
    }
    // A pair of sterncastle lights and static davit brackets (not the later animation).
    for (const x of [-14.4, -12.4])
      hullParts.push(box(1.1, 0.65, 0.09, x, 3.65, side * 3.06, 0xdba958))
    for (const x of [-16, -12]) {
      hullParts.push(box(0.24, 1.7, 0.24, x, 3.25, side * 3.2, WOOD))
      hullParts.push(boxYaw(0.25, 0.22, 1.1, x, 4.0, side * 3.6, GOLD, side * 0.15))
    }
    for (const x of [-15.8, -13.4, -11.0])
      hullParts.push(box(0.12, 0.8, 0.12, x, 5.18, side * 3.0, GOLD))
    hullParts.push(box(5.3, 0.12, 0.12, -13.4, 5.52, side * 3.0, GOLD))
  }
  const rigParts: THREE.BufferGeometry[] = []
  for (const [x, height, bottom, halfWidth] of [
    [-10, 14.2, 5.2, 3.0],
    [0, 17.5, 5.0, 3.5],
    [10, 13.5, 5.3, 2.8],
  ] as const) {
    rigParts.push(pole(0.16, 0.3, height - deckY, x, (height + deckY) / 2, 0, 0x59402d))
    rigParts.push(box(0.16, 0.18, halfWidth * 2.05, x, height - 1, 0, 0x75573a))
    rigParts.push(box(0.13, 0.14, halfWidth * 1.7, x, bottom, 0, 0x75573a))
    rigParts.push(tornSail(x + 0.05, bottom, height - 1.05, halfWidth))
    // Shrouds slope out to each gunwale; the straps are geometry, not textures.
    for (const side of [-1, 1]) {
      const a = new THREE.Vector3(x, height - 1, 0),
        b = new THREE.Vector3(x + 1.8, deckY + 0.3, side * 3.5)
      const beam = new THREE.CylinderGeometry(0.045, 0.045, a.distanceTo(b), 5)
      rigParts.push(
        paint(
          beam
            .applyQuaternion(
              new THREE.Quaternion().setFromUnitVectors(
                new THREE.Vector3(0, 1, 0),
                b.clone().sub(a).normalize(),
              ),
            )
            .translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2),
          0x9a8360,
        ),
      )
    }
  }
  const flagParts: THREE.BufferGeometry[] = []
  jollyRoger(0, 0, 2.3, flagParts)
  const deckSlots: Point[] = []
  for (const x of [-6.5, -2.2, 2.2, 6.5])
    for (const z of [-2, 0, 2]) deckSlots.push([x, deckY + 0.06, z])
  const broadside: Point[] = []
  for (const side of [-1, 1])
    for (const x of [-8, -4, 0, 4, 8]) broadside.push([x, 1.62, side * 4.12])
  return {
    hull: merge(hullParts),
    rig: merge(rigParts),
    flag: merge(flagParts),
    flagPivot: [0, 17.5, 0],
    addons: [null, null, null],
    deckSlots,
    davits: [-1, 1].map((side) => ({ pivot: [-14, 4, side * 3.6], drop: [-14, 0, side * 4.0] })),
    bossDeck: [-14.5, 6.08, 0],
    broadside,
    length: 36,
    width: 8,
    deckY,
  }
}
