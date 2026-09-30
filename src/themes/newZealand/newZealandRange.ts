import { CELL_SIZE, ORIGIN_WORLD_X, ORIGIN_WORLD_Z } from './newZealandGrid'
import { smoothstep } from '../shared/proceduralMath'

/**
 * The Southern Alps: a ridge line, not a scatter of cones.
 *
 * This is the same idea as `JADE_RIDGE`. The range used to be eight six-sided
 * cones stood on a 17×17-cell protected square — 266 triangles for the whole
 * spine of the island, with no ridge, no saddle and no far side. Here the spine is
 * a polyline of control points that carry a crest height and a half-width, and
 * the height field is derived from them; the mesh, the protected cells, the
 * plant scatter and the cloud anchors all read `rangeHeightAt`, so none of them
 * can drift away from the mountain the way hand-typed rectangles did.
 *
 * The ridge hugs the west coast, steep on the seaward side and long on the
 * inland side, and dips through saddles between five named-in-spirit peaks. The
 * tallest, Aoraki, is deliberately taller than Jade Peak's 48.
 *
 * Nodes are authored in cells and converted here, so they stay legible against
 * the grid the rest of the theme is written in.
 */

/** World-space point at the centre of a cell. */
function cellToWorld(cellX: number, cellY: number): { x: number; z: number } {
  return {
    x: ORIGIN_WORLD_X + (cellX + 0.5) * CELL_SIZE,
    z: ORIGIN_WORLD_Z + (cellY + 0.5) * CELL_SIZE,
  }
}

interface RidgeNode {
  cellX: number
  cellY: number
  /** Crest height above `groundSurfaceY`, world units. */
  height: number
  /** Half-width of the mountain at this node, world units. */
  width: number
}

const RIDGE_NODES: readonly RidgeNode[] = [
  { cellX: 27, cellY: 170, height: 26, width: 17 },
  { cellX: 27, cellY: 180, height: 46, width: 18 },
  { cellX: 27, cellY: 190, height: 36, width: 16 },
  { cellX: 28, cellY: 198, height: 60, width: 17 },
  // Aoraki.
  { cellX: 29, cellY: 206, height: 82, width: 20 },
  { cellX: 29, cellY: 214, height: 64, width: 18 },
  { cellX: 30, cellY: 224, height: 48, width: 15 },
  { cellX: 33, cellY: 232, height: 60, width: 15 },
  { cellX: 36, cellY: 240, height: 42, width: 14 },
  { cellX: 37, cellY: 248, height: 48, width: 14 },
  { cellX: 37, cellY: 256, height: 30, width: 13 },
]

export const RANGE_RIDGE: readonly { x: number; z: number; height: number; width: number }[] =
  RIDGE_NODES.map((node) => ({
    ...cellToWorld(node.cellX, node.cellY),
    height: node.height,
    width: node.width,
  }))

/** The summit node. Landmark placement and cloud anchors read this. */
export const AORAKI_SUMMIT = (() => {
  const top = RANGE_RIDGE.reduce((best, node) => (node.height > best.height ? node : best))
  return { x: top.x, z: top.z, height: top.height }
})()

/** The seaward (west) side is steeper than the inland side. */
const SEAWARD_SCALE = 0.68

interface RidgeSample {
  /** Height before gullies, world units. */
  base: number
  /** 0 on the axis, 1 at the foot. */
  d: number
  /** Arc length along the ridge to the nearest point. */
  arc: number
}

const SEGMENT_LENGTHS: number[] = []
const SEGMENT_STARTS: number[] = []
{
  let travelled = 0
  for (let index = 0; index < RANGE_RIDGE.length - 1; index += 1) {
    const a = RANGE_RIDGE[index]!
    const b = RANGE_RIDGE[index + 1]!
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    SEGMENT_STARTS.push(travelled)
    SEGMENT_LENGTHS.push(length)
    travelled += length
  }
}

function sampleRidge(x: number, z: number): RidgeSample {
  let best: RidgeSample = { base: 0, d: 1, arc: 0 }
  for (let index = 0; index < RANGE_RIDGE.length - 1; index += 1) {
    const a = RANGE_RIDGE[index]!
    const b = RANGE_RIDGE[index + 1]!
    const dx = b.x - a.x
    const dz = b.z - a.z
    const length = SEGMENT_LENGTHS[index]!
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (length * length)))
    const rx = x - (a.x + dx * t)
    const rz = z - (a.z + dz * t)
    // Sign of the cross product says which side of the axis this is: the ridge
    // runs roughly north–south, so a negative side is the western, seaward one.
    const side = (dx * rz - dz * rx) / length
    const halfWidth = (a.width + (b.width - a.width) * t) * (side > 0 ? SEAWARD_SCALE : 1)
    const d = Math.min(1, Math.hypot(rx, rz) / halfWidth)
    const crest = a.height + (b.height - a.height) * t
    // A pointed crown rather than a dome: `(1 − d)^1.45` climbs almost linearly
    // toward the axis, then meets zero at the foot with zero slope so the range
    // melts into the plain instead of standing on it.
    const base = crest * Math.pow(1 - d, 1.45)
    if (base > best.base) best = { base, d, arc: SEGMENT_STARTS[index]! + length * t }
  }
  return best
}

/**
 * Erosion gullies running down the flanks, perpendicular to the ridge.
 *
 * Alternating sharp ribs and rounded troughs are what give a mountain a lit face
 * and a shaded face from directly above — the one angle the game camera has.
 * Masked to zero at the summit line and at the foot, so heights there are
 * exactly the ridge profile's.
 */
function gullies(sample: RidgeSample): number {
  const mask =
    smoothstep(sample.d, 0.12, 0.4) *
    (1 - smoothstep(sample.d, 0.78, 1)) *
    smoothstep(sample.base, 4, 17)
  if (mask <= 0) return 0
  const phase = sample.arc * 0.52 + Math.sin(sample.arc * 0.19) * 1.7
  const fine = Math.sin(sample.arc * 1.31 + sample.d * 5)
  const rib = Math.pow(Math.abs(Math.sin(phase)), 0.85) - 0.62
  return mask * (rib * 7.4 + fine * 1.0)
}

/** Vertical spacing of the schist ledges, world units. Uneven per point so the bands do not read as a stair. */
export const STRATA_STEP = 3.4

/**
 * Bedding planes: on the steep middle flanks the smooth `(1 − d)^1.45` profile is
 * pulled toward a terraced one — a short riser, then a shelf — so the mountainside
 * carries the horizontal ledges real schist has. Masked to nothing at the crown,
 * the foot and the low ground, so the summit height, the protected footprint and
 * the plain's edge are exactly the ridge profile's.
 */
function strata(sample: RidgeSample, x: number, z: number): number {
  const mask =
    smoothstep(sample.d, 0.2, 0.42) *
    (1 - smoothstep(sample.d, 0.72, 0.9)) *
    smoothstep(sample.base, 12, 22)
  if (mask <= 0) return 0
  // The bed spacing drifts slowly with position so neighbouring gullies do not stack.
  const step = STRATA_STEP * (1 + 0.22 * Math.sin(x * 0.11 + z * 0.07))
  const level = sample.base / step
  const shelf = Math.floor(level) + smoothstep(level - Math.floor(level), 0.5, 0.92)
  return mask * (shelf * step - sample.base) * 0.62
}

/** Height of the range above `groundSurfaceY` at a world-space point. 0 off the range. */
export function rangeHeightAt(x: number, z: number): number {
  const sample = sampleRidge(x, z)
  if (sample.base <= 0) return 0
  return Math.max(0, sample.base + gullies(sample) + strata(sample, x, z))
}

/** Foot slope, for colouring: how far off flat a point on the range is. */
export function rangeGullyDepth(x: number, z: number): number {
  const sample = sampleRidge(x, z)
  return sample.base <= 0 ? 0 : gullies(sample)
}

/** Cells whose centre stands on the range are scenery ground, not building sites. */
export const RANGE_PROTECTED_HEIGHT = 0.6
