import { ECONOMY, type PadDef, type XZ } from './defenseData'
import { drivePath } from './defenseRoads'
import { buildRoute, type Route } from './routes'
import { distanceToSegment, outwardNormals } from '../../shared/polygonField'
import { CLIFF_LAYOUT, containsPoint, shoreDistance, terrainAt } from '../cliffFortressTerrain'

/**
 * 岛上经济系统用到的、**从地形推导**的点位与路线（1.18.0 E1）：不手写坐标，地形挪动后自动跟着变。
 *
 * - `patrolLoop()`：巡逻车的闭合路线——主岛轮廓向内缩 `ECONOMY.car.inset` 得到；
 * - `groundCandidates()`：可建造地面（`terrainAt` 的 'buildable' 格）上的候选点；
 * - `spreadPick()`：确定性的最远点采样（按候选顺序贪心，保证互相间距）；
 * - `packSlots()`：补给包位（落在巡逻路线 3.8 以内的可建造地面上，路过的车一定够得着）。
 */

const MAIN = CLIFF_LAYOUT.main as readonly (readonly number[])[]
const LIGHTHOUSE = CLIFF_LAYOUT.lighthouse as readonly number[]
const VILLAGE = CLIFF_LAYOUT.village as readonly number[]
const RUNWAY = CLIFF_LAYOUT.runway as readonly number[]

/** 要避开的地标：到点的距离门槛。跑道是一条线段（与 `terrainAt` 的保留区同一段）。 */
export function landmarkClearance(x: number, z: number): number {
  return Math.min(
    Math.hypot(x - LIGHTHOUSE[0]!, z - LIGHTHOUSE[1]!) - 12,
    Math.hypot(x - VILLAGE[0]!, z - VILLAGE[1]!) - 14,
    distanceToSegment(x, z, [RUNWAY[0]!, RUNWAY[1]! - 22], [RUNWAY[0]!, RUNWAY[1]! + 22]) - 8,
  )
}

export interface PatrolLoop {
  /** 闭合折线（末点回到首点），弧长参数化。 */
  route: Route
  /** 到折线的最近距离。 */
  distance(x: number, z: number): number
  /** 离 (x, z) 最近的折线弧长位置与该点。 */
  nearest(x: number, z: number): { s: number; x: number; z: number }
}

let cachedLoop: PatrolLoop | null = null
/** 巡逻车路线：主岛轮廓内缩，落在陆地上且离岸够远的点按 ~5 间距重采样、首尾相接。 */
export function patrolLoop(): PatrolLoop {
  if (cachedLoop) return cachedLoop
  const inset = ECONOMY.car.inset
  const normals = outwardNormals(MAIN)
  const raw: XZ[] = []
  MAIN.forEach((p, i) => {
    const x = p[0]! - normals[i]![0] * inset,
      z = p[1]! - normals[i]![1] * inset
    if (containsPoint(x, z, MAIN) && shoreDistance(x, z) > inset - 2) raw.push([x, z])
  })
  const pts: XZ[] = []
  for (const p of raw) {
    const last = pts.at(-1)
    if (!last || Math.hypot(last[0] - p[0], last[1] - p[1]) >= 5) pts.push(p)
  }
  const route = buildRoute('patrol', [...pts, pts[0]!])
  const segs = route.points
  const nearest = (x: number, z: number) => {
    let best = { s: 0, x: segs[0]![0], z: segs[0]![1] },
      bestD = Infinity
    for (let i = 1; i < segs.length; i++) {
      const a = segs[i - 1]!,
        b = segs[i]!
      const dx = b[0] - a[0],
        dz = b[1] - a[1]
      const l2 = dx * dx + dz * dz || 1
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2))
      const px = a[0] + dx * t,
        pz = a[1] + dz * t
      const d = Math.hypot(x - px, z - pz)
      if (d < bestD) {
        bestD = d
        best = { s: route.cumulative[i - 1]! + Math.sqrt(l2) * t, x: px, z: pz }
      }
    }
    return best
  }
  cachedLoop = {
    route,
    nearest,
    distance: (x, z) => Math.hypot(x - nearest(x, z).x, z - nearest(x, z).z),
  }
  return cachedLoop
}

/** 可建造地面（2×2 格心）上的候选点，按 (x, z) 扫描顺序。 */
export function groundCandidates(filter: (x: number, z: number) => boolean): XZ[] {
  const out: XZ[] = []
  for (let x = -30; x < 34; x += 2)
    for (let z = -64; z < 100; z += 2)
      if (terrainAt(x, z) === 'buildable' && filter(x, z)) out.push([x, z])
  return out
}

/** 贪心取点：按顺序，与已选点（以及 `avoid`）的距离都 ≥ `spacing` 才选，最多 `count` 个。 */
export function spreadPick(
  candidates: readonly XZ[],
  spacing: number,
  count: number,
  avoid: readonly XZ[] = [],
  avoidSpacing = spacing,
): XZ[] {
  const picked: XZ[] = []
  for (const c of candidates) {
    if (picked.length >= count) break
    if (picked.some((p) => Math.hypot(p[0] - c[0], p[1] - c[1]) < spacing)) continue
    if (avoid.some((p) => Math.hypot(p[0] - c[0], p[1] - c[1]) < avoidSpacing)) continue
    picked.push(c)
  }
  return picked
}

/** 最远点采样：从 `first` 起，每次选离已选点最远的候选（候选个数少时用）。 */
export function farthestPick(
  candidates: readonly XZ[],
  count: number,
  first: XZ,
  avoid: readonly XZ[] = [],
): XZ[] {
  const picked: XZ[] = [first]
  while (picked.length < count) {
    let best: XZ | null = null,
      bestD = -1
    for (const c of candidates) {
      const d = Math.min(...[...picked, ...avoid].map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])))
      if (d > bestD + 1e-9) {
        bestD = d
        best = c
      }
    }
    if (!best) break
    picked.push(best)
  }
  return picked
}

export interface PackSlot {
  id: number
  x: number
  z: number
}

const slotCache = new WeakMap<readonly PadDef[], readonly PackSlot[]>()
/** 补给包位：巡逻路线 3.8 以内、补给车开得到的可建造地面，离每个炮位 ≥ 5（地标周围本来就是保留区），间距 `ECONOMY.pack.spacing`。 */
export function packSlots(pads: readonly PadDef[]): readonly PackSlot[] {
  const hit = slotCache.get(pads)
  if (hit) return hit
  const loop = patrolLoop()
  // 车要开得到：每座补给站位都有行车路线才算（被跑道保留带 / 村落隔开的孤立地块不放包）。
  const depots = pads.filter((p) => p.site === 'depot')
  const candidates = groundCandidates(
    (x, z) =>
      loop.distance(x, z) <= 3.8 &&
      landmarkClearance(x, z) >= -6 &&
      depots.every((d) => drivePath([d.x, d.z], [x, z]) !== null),
  )
  const picked = spreadPick(
    candidates,
    ECONOMY.pack.spacing,
    64,
    pads.map((p) => [p.x, p.z] as XZ),
    5,
  )
  const slots = picked.map(([x, z], id) => ({ id, x, z }))
  slotCache.set(pads, slots)
  return slots
}
