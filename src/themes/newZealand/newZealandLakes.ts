import * as THREE from 'three'

import { CELL_SIZE, ORIGIN_WORLD_X, ORIGIN_WORLD_Z } from './newZealandGrid'

/**
 * South Island lakes as data: a centreline with a width profile, not a rectangle.
 *
 * Every inland water body used to be a rectangle of 2×2 boxes — a lake could only
 * be a rectangular pit with a staircase shore, and there was exactly one of them.
 * Here a lake is a smoothed centreline plus a half-width at each control point;
 * the outline gets a low-frequency wobble so the shore is never a clean ellipse.
 * The same polygon decides which grid cells are water and is what the world draws,
 * so the two cannot disagree the way a hand-typed rectangle and a scene could.
 *
 * Positions follow the real geography loosely, north to south: Pukaki lies at
 * Aoraki's foot with the mountain at its head, Tekapo sits to its east on the
 * plain, Wanaka further south, and long crooked Wakatipu at the tail.
 */
export interface LakeDef {
  id: string
  name: string
  /** Distinguishes the shore wobble of one lake from another. */
  seed: number
  /** Centreline control points: `[cellX, cellY, halfWidthInCells]`. */
  path: ReadonlyArray<readonly [number, number, number]>
}

export const LAKES: readonly LakeDef[] = [
  {
    id: 'lake-pukaki',
    name: '普卡基湖',
    seed: 1.3,
    path: [
      [43, 208, 2.6],
      [44, 213, 3.6],
      [45.5, 218, 3.4],
      [46, 222, 2.4],
    ],
  },
  {
    id: 'lake-tekapo',
    name: '蒂卡波湖',
    seed: 4.1,
    path: [
      [50, 228.5, 2.4],
      [56, 227.5, 3.4],
      [62, 228.5, 3.2],
      [67, 229.5, 2.2],
    ],
  },
  {
    id: 'lake-wanaka',
    name: '瓦纳卡湖',
    seed: 7.7,
    path: [
      [47, 244, 3.4],
      [50, 247, 4.6],
      [54, 249.5, 3.6],
    ],
  },
  {
    id: 'lake-wakatipu',
    name: '瓦卡蒂普湖',
    seed: 2.6,
    path: [
      [40, 259, 2.2],
      [39.5, 264, 2.8],
      [36, 269, 2.6],
      [31.5, 274, 2.2],
    ],
  },
]

export interface LakeOutline {
  /** Polygon in world `[x, z]`. */
  points: ReadonlyArray<readonly [number, number]>
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

const SAMPLES = 40
const CAP_POINTS = 6

/**
 * Builds a lake's outline.
 *
 * `scale` shrinks or grows the half-width (0.55 gives the deep-water core) and
 * `grow` adds a fixed margin in world units (the gravel shore ring).
 */
export function buildLakeOutline(lake: LakeDef, scale = 1, grow = 0): LakeOutline {
  const curve = new THREE.CatmullRomCurve3(
    lake.path.map(
      ([cellX, cellY]) =>
        new THREE.Vector3(
          ORIGIN_WORLD_X + (cellX + 0.5) * CELL_SIZE,
          0,
          ORIGIN_WORLD_Z + (cellY + 0.5) * CELL_SIZE,
        ),
    ),
    false,
    'catmullrom',
    0.5,
  )
  const halfWidthAt = (t: number): number => {
    const span = (lake.path.length - 1) * t
    const index = Math.min(lake.path.length - 2, Math.floor(span))
    const local = span - index
    const a = lake.path[index]![2]
    const b = lake.path[index + 1]![2]
    const base = (a + (b - a) * local) * CELL_SIZE
    // Two incommensurate waves: shore bays and headlands, never a clean ellipse.
    const wobble =
      1 + 0.14 * Math.sin(t * 19 + lake.seed) + 0.09 * Math.sin(t * 37 + lake.seed * 2.3)
    return Math.max(0.8, base * wobble * scale + grow)
  }

  const left: Array<[number, number]> = []
  const right: Array<[number, number]> = []
  let endTangent = new THREE.Vector3()
  let startTangent = new THREE.Vector3()
  for (let step = 0; step <= SAMPLES; step += 1) {
    const t = step / SAMPLES
    const point = curve.getPointAt(t)
    const tangent = curve.getTangentAt(t)
    if (step === 0) startTangent = tangent.clone()
    if (step === SAMPLES) endTangent = tangent.clone()
    const half = halfWidthAt(t)
    // Rounded ends: taper the last few samples so the lake closes like a lake.
    const taper = Math.min(1, Math.sqrt(Math.min(t, 1 - t) * 14 + 0.04))
    const reach = half * (step === 0 || step === SAMPLES ? 0.35 : taper)
    left.push([point.x - tangent.z * reach, point.z + tangent.x * reach])
    right.push([point.x + tangent.z * reach, point.z - tangent.x * reach])
  }
  const cap = (
    from: [number, number],
    to: [number, number],
    tangent: THREE.Vector3,
    outward: number,
  ) => {
    const cx = (from[0] + to[0]) / 2
    const cz = (from[1] + to[1]) / 2
    const radius = Math.hypot(from[0] - to[0], from[1] - to[1]) / 2
    const result: Array<[number, number]> = []
    for (let index = 1; index < CAP_POINTS; index += 1) {
      const angle = (index / CAP_POINTS) * Math.PI
      // Sweep from `from` around the tip to `to`.
      const sideX = (from[0] - cx) / (radius || 1)
      const sideZ = (from[1] - cz) / (radius || 1)
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      result.push([
        cx + (sideX * cos + tangent.x * outward * sin) * radius,
        cz + (sideZ * cos + tangent.z * outward * sin) * radius,
      ])
    }
    return result
  }
  const endCap = cap(left[SAMPLES]!, right[SAMPLES]!, endTangent, 1)
  const startCap = cap(right[0]!, left[0]!, startTangent, -1)
  const points: Array<[number, number]> = [...left, ...endCap, ...[...right].reverse(), ...startCap]
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const [x, z] of points) {
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minZ = Math.min(minZ, z)
    maxZ = Math.max(maxZ, z)
  }
  return { points, minX, maxX, minZ, maxZ }
}

const OUTLINES = new Map<string, LakeOutline>()

/** Cached outline at the base scale: what decides which cells are water. */
export function lakeOutline(lake: LakeDef): LakeOutline {
  let cached = OUTLINES.get(lake.id)
  if (!cached) {
    cached = buildLakeOutline(lake)
    OUTLINES.set(lake.id, cached)
  }
  return cached
}

export function outlineContains(outline: LakeOutline, x: number, z: number): boolean {
  if (x < outline.minX || x > outline.maxX || z < outline.minZ || z > outline.maxZ) return false
  let inside = false
  const { points } = outline
  for (let index = 0, previous = points.length - 1; index < points.length; previous = index++) {
    const [xi, zi] = points[index]!
    const [xj, zj] = points[previous]!
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

export function lakeContains(lake: LakeDef, x: number, z: number): boolean {
  return outlineContains(lakeOutline(lake), x, z)
}

/**
 * Which lake, if any, claims this grid cell.
 *
 * A cell is water when the centre or any corner falls inside the outline, so the
 * water cells always cover the drawn lake. The other way round would leave a
 * sliver of lake painted over a cell the player can build on.
 */
export function lakeAtCell(cellX: number, cellY: number): LakeDef | undefined {
  const centreX = ORIGIN_WORLD_X + (cellX + 0.5) * CELL_SIZE
  const centreZ = ORIGIN_WORLD_Z + (cellY + 0.5) * CELL_SIZE
  const half = CELL_SIZE / 2
  for (const lake of LAKES) {
    const outline = lakeOutline(lake)
    if (
      centreX + half < outline.minX ||
      centreX - half > outline.maxX ||
      centreZ + half < outline.minZ ||
      centreZ - half > outline.maxZ
    ) {
      continue
    }
    for (const [dx, dz] of [
      [0, 0],
      [-half, -half],
      [half, -half],
      [-half, half],
      [half, half],
    ] as const) {
      if (outlineContains(outline, centreX + dx, centreZ + dz)) return lake
    }
  }
  return undefined
}

/** A representative point inside the lake, for anchors and probes. */
export function lakeCentre(lake: LakeDef): { x: number; z: number } {
  const [cellX, cellY] = lake.path[Math.floor(lake.path.length / 2)]!
  return {
    x: ORIGIN_WORLD_X + (cellX + 0.5) * CELL_SIZE,
    z: ORIGIN_WORLD_Z + (cellY + 0.5) * CELL_SIZE,
  }
}
