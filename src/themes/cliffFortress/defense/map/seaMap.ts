import { createLoopRoute } from '../../../shared/boatNavigation'
import { containsPoint, distanceToPolygon, distanceToSegment } from '../../../shared/polygonField'
import { ISLANDS, cliffHeightAt, islandAt } from '../../cliffFortressLand'
import { HARBOR, harborObstacles } from '../../cliffFortressBay'
import { collectReefs, reefFootprints } from '../../cliffFortressReefs'
import { CLIFF_LAYOUT } from '../../cliffFortressTerrain'
import { DEFENSE_LAYOUT, type DefenseLayout } from '../defenseLayout'

/**
 * 海防战役的海图（1.18.0 A0.2）：母船环线、登陆口、每个登陆口的接近走廊。
 *
 * **走廊与母船环线从地形推导**（登陆口、环线控制点可在 `defenseLayout.ts` 里手摆），纯几何、确定性、无 three.js。
 *
 * - 「障碍」= 三座岛的轮廓 + 露出水面的礁石 + 桥中岩柱 + 石桥（小船不能从桥下穿过去，桥洞本身就是
 *   一个登陆口）。`clearance(x, z)` 是到最近障碍的距离。
 * - **母船环线**：从群岛中心每 5° 发一条射线，找「这个方向上离障碍还不到 `RING_OFFSET` 的最远点」，
 *   再往外让一点；半径沿圈平滑（只抬不降，保证离岸距离），最后用 `createLoopRoute` 画闭合曲线。
 *   这样环线贴着群岛最外缘走，凹进去的海湾被跨过去。
 * - **登陆口**：海湾沙滩、东岸浅滩、要塞城门下、灯塔下的小码头；位置在 `defenseLayout.ts`（编辑器里手摆），
 *   渲染在每个登陆口画一片浅滩沙洲。不要摆在桥墩、桥洞下。
 * - **接近走廊**：在 2 单位的水面格网上，从每个登陆口做一次 Dijkstra（离岸越近代价越高，船会走水道中间），
 *   每个环线采样点都能顺着距离场走回登陆口；每个登陆口挑 3 条入口方向差得开的路，抽稀成折线。
 */

export type XZ = readonly [number, number]
export type GateId = 'beach' | 'shoal' | 'fortGate' | 'lighthouse'

export interface LandingGate {
  id: GateId
  name: string
  /** 船停靠洗劫的位置（水面上）。登陆口摆在陆地上时，是自动算出的泊位（见 `LOW_SHORE_Y`）。 */
  x: number
  z: number
  /** 布局里摆的位置（人想登陆的地方）；摆在水里时与 `x, z` 相同。 */
  objective: XZ
  /** 泊位到这个登陆目标点是不是岸上（陆地）摆位：true = 目标在陆地，船停到别处的低岸。 */
  inland: boolean
  /** 泊位旁边的岸是不是低岸（海滩缓坡，人爬得上去）；false = 崖脚，海盗上不来。 */
  lowShore: boolean
  /** 从第几幕起开放。 */
  act: 1 | 2 | 3
}

export interface Corridor {
  id: string
  gate: GateId
  /** 从环线入口到登陆口的折线（首点在环线上，末点是登陆口）。 */
  points: readonly XZ[]
  /** 入口在环线上的弧长位置。 */
  ringS: number
  length: number
}

export interface SeaMap {
  ring: { points: readonly { x: number; z: number }[]; length: number }
  gates: readonly LandingGate[]
  corridors: readonly Corridor[]
  /** 到最近障碍的距离（含湾头码头台：巡逻艇与打捞选址用；海盗走廊用的是不含码头台的场）。 */
  clearance(x: number, z: number): number
  /** 环线上弧长 s 处的位置（s 可越界，按圈取模）。 */
  ringPoint(s: number): { x: number; z: number }
  /** 离 (x, z) 最近的环线弧长。 */
  nearestRingS(x: number, z: number): number
  /** 离 (x, z) 最近的、净空够小船走的水格中心（`maxDist` 内没有则 null）。巡逻艇从码头下水用。 */
  nearestWater(x: number, z: number, maxDist?: number): XZ | null
  /**
   * 码头位的下水点：湾头码头台沿台子朝向往外找第一处够宽的水（与栈桥同向，不受格网对齐影响）；
   * 其他位置同 `nearestWater`。
   */
  launchWater(x: number, z: number, maxDist?: number): XZ | null
  /**
   * 水面寻路（与走廊同一张格网与代价）：`from`、`to` 各自吸附到最近的水格，返回拉直后的折线（首点 = 吸附后的起点）；
   * 两点不连通或附近没有水格时为 null。结果带缓存，确定性。
   */
  waterPath(from: XZ, to: XZ): XZ[] | null
  /**
   * 从 `from` 出发的水路距离场（只算几何距离，不加离岸代价，一次 Dijkstra）：返回「到 (x, z) 的水路长度」，
   * 不连通为 null。选址时批量判断可达与远近用，比逐点 `waterPath` 快两个数量级。
   */
  waterReach(from: XZ): (x: number, z: number) => number | null
}

/** 母船中心离障碍至少这么远（半船长 18 + 余量）：环线尽量贴着群岛最外缘。 */
export const RING_OFFSET = 22
/** 走廊上每一点离障碍至少这么远（小船半宽 + 余量）。 */
export const CORRIDOR_CLEARANCE = 2.5
const CELL = 2
const CORRIDORS_PER_GATE = 3
/** 同一个登陆口的走廊，入口方向（从群岛中心看）至少差这么多。 */
const MIN_ENTRY_SPREAD = (40 * Math.PI) / 180

type Disc = readonly [number, number, number]

/**
 * 障碍场（到最近障碍的距离，陆地里为负）。`harbor` 为 true 时再加上湾头码头台与护脚乱石：
 * 巡逻艇寻路（下水点、水路）与海盗走廊要绕开台子；
 * 海盗的环线与登陆泊位用不含码头台的场。
 */
function obstacleField(harbor = false) {
  const reefs: Disc[] = reefFootprints(collectReefs())
  const discs: Disc[] = harbor ? [...reefs, ...harborObstacles()] : [...reefs]
  const bridge = CLIFF_LAYOUT.bridge as readonly (readonly number[])[]
  return (x: number, z: number): number => {
    let d = Infinity
    for (const island of ISLANDS) {
      const e = distanceToPolygon(x, z, island.outline)
      // 岛内为负：往外推的时候才知道还在陆地上。
      d = Math.min(d, containsPoint(x, z, island.outline) ? -e : e)
    }
    for (const [cx, cz, r] of discs) d = Math.min(d, Math.hypot(x - cx, z - cz) - r)
    for (let i = 0; i < bridge.length - 1; i++)
      d = Math.min(d, distanceToSegment(x, z, bridge[i]!, bridge[i + 1]!) - 1.4)
    return d
  }
}

/** 低于这个高度的岸才算能登陆（海滩缓坡约 0.7 到 3；平顶 12）。 */
export const LOW_SHORE_Y = 4

/** 一个水格旁边的岸是不是低岸：朝 8 个方向探到第一块陆地，看那里的地形高度。 */
function lowShoreNear(clearance: (x: number, z: number) => number, x: number, z: number): boolean {
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2
    for (let r = 1; r <= 9; r += 1) {
      const px = x + Math.cos(a) * r,
        pz = z + Math.sin(a) * r
      if (clearance(px, pz) < 0) {
        // 礁石、桥墩不算岸（人上不去）：只有岛的轮廓里才是能走的陆地。
        if (islandAt(px, pz) && cliffHeightAt(px, pz) <= LOW_SHORE_Y) return true
        break
      }
    }
  }
  return false
}

/** 登陆口的名字与代码里的固定顺序（位置与开放幕次来自 `DefenseLayout`，在编辑器里摆）。 */
const GATE_NAMES: readonly (readonly [GateId, string])[] = [
  ['beach', '海湾沙滩'],
  ['shoal', '东岸浅滩'],
  ['fortGate', '要塞城门'],
  ['lighthouse', '灯塔码头'],
]

function buildGates(layout: DefenseLayout): LandingGate[] {
  return GATE_NAMES.flatMap(([id, name]) => {
    const g = layout.gates[id]
    return g.act > 3
      ? []
      : [
          {
            id,
            name,
            x: g.x,
            z: g.z,
            objective: [g.x, g.z] as XZ,
            inland: false,
            lowShore: true,
            act: g.act as 1 | 2 | 3,
          },
        ]
  })
}

function islandCentre(): XZ {
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity
  for (const island of ISLANDS)
    for (const p of island.outline) {
      x0 = Math.min(x0, p[0]!)
      x1 = Math.max(x1, p[0]!)
      z0 = Math.min(z0, p[p.length - 1]!)
      z1 = Math.max(z1, p[p.length - 1]!)
    }
  return [(x0 + x1) / 2, (z0 + z1) / 2]
}

/** 从地形推导的环线路点（每 5° 一个）。 */
export function derivedRingWaypoints(
  clearance: (x: number, z: number) => number,
  centre: XZ,
): [number, number][] {
  const DIRS = 72
  const raw: number[] = []
  for (let i = 0; i < DIRS; i++) {
    const a = (i / DIRS) * Math.PI * 2
    let far = 0
    for (let r = 0; r < 260; r += 1)
      if (clearance(centre[0] + Math.cos(a) * r, centre[1] + Math.sin(a) * r) < RING_OFFSET) far = r
    raw.push(far + 2)
  }
  // 平滑：圆周上取 ±3 个方向的最大值再做平均——只抬不降，离岸距离只会更大。
  const lifted = raw.map((_, i) =>
    Math.max(...[-3, -2, -1, 0, 1, 2, 3].map((k) => raw[(i + k + DIRS) % DIRS]!)),
  )
  const smooth = lifted.map(
    (_, i) => [-2, -1, 0, 1, 2].reduce((sum, k) => sum + lifted[(i + k + DIRS) % DIRS]!, 0) / 5,
  )
  const radii = smooth.map((r, i) => Math.max(r, raw[i]!))
  return radii.map((r, i) => {
    const a = (i / DIRS) * Math.PI * 2
    return [centre[0] + Math.cos(a) * r, centre[1] + Math.sin(a) * r] as [number, number]
  })
}

function buildRing(
  clearance: (x: number, z: number) => number,
  centre: XZ,
  layout: DefenseLayout,
) {
  return createLoopRoute(layout.ring ?? derivedRingWaypoints(clearance, centre), 2)
}

/** 小顶堆（按 cost）。 */
class Heap {
  private items: { i: number; c: number }[] = []
  get size() {
    return this.items.length
  }
  push(i: number, c: number) {
    const a = this.items
    a.push({ i, c })
    let k = a.length - 1
    while (k > 0) {
      const p = (k - 1) >> 1
      if (a[p]!.c <= a[k]!.c) break
      ;[a[p], a[k]] = [a[k]!, a[p]!]
      k = p
    }
  }
  pop() {
    const a = this.items
    const top = a[0]!
    const last = a.pop()!
    if (a.length) {
      a[0] = last
      let k = 0
      for (;;) {
        const l = k * 2 + 1,
          r = l + 1
        let m = k
        if (l < a.length && a[l]!.c < a[m]!.c) m = l
        if (r < a.length && a[r]!.c < a[m]!.c) m = r
        if (m === k) break
        ;[a[m], a[k]] = [a[k]!, a[m]!]
        k = m
      }
    }
    return top
  }
}

/** 拉直：从当前点直接连到最远的、整段都离障碍够远的后续点（消掉格网的锯齿与回折）。 */
function stringPull(points: XZ[], ok: (a: XZ, b: XZ) => boolean): XZ[] {
  const out: XZ[] = [points[0]!]
  let i = 0
  while (i < points.length - 1) {
    let j = points.length - 1
    while (j > i + 1 && !ok(points[i]!, points[j]!)) j--
    out.push(points[j]!)
    i = j
  }
  return out
}

/** Douglas–Peucker 抽稀，但每一段都要校验离障碍够远，不够就保留中间点。 */
function simplify(points: XZ[], ok: (a: XZ, b: XZ) => boolean, tolerance = 1.5): XZ[] {
  if (points.length <= 2) return points
  const a = points[0]!,
    b = points[points.length - 1]!
  let worst = 0,
    index = 0
  for (let i = 1; i < points.length - 1; i++) {
    const d = distanceToSegment(points[i]![0], points[i]![1], a, b)
    if (d > worst) {
      worst = d
      index = i
    }
  }
  if (worst <= tolerance && ok(a, b)) return [a, b]
  if (index === 0) index = points.length >> 1
  const left = simplify(points.slice(0, index + 1), ok, tolerance)
  const right = simplify(points.slice(index), ok, tolerance)
  return [...left.slice(0, -1), ...right]
}

/** 编辑器要的：障碍场、群岛中心与推导出的环线路点（初始控制点）。 */
export function seaMapTerrain() {
  const clearance = obstacleField()
  const centre = islandCentre()
  return { clearance, centre, ringWaypoints: derivedRingWaypoints(clearance, centre) }
}

export function buildSeaMap(layout: DefenseLayout = DEFENSE_LAYOUT): SeaMap {
  // 海盗航线（环线、泊位、走廊）用 `clearance`；巡逻艇（下水点、水路、对外的 `clearance`）用 `boatClearance`。
  const clearance = obstacleField()
  const boatClearance = obstacleField(true)
  const centre = islandCentre()
  const ring = buildRing(clearance, centre, layout)
  const ringPts = ring.points
  const ringCum = [0]
  for (let i = 1; i < ringPts.length; i++)
    ringCum.push(
      ringCum[i - 1]! +
        Math.hypot(ringPts[i]!.x - ringPts[i - 1]!.x, ringPts[i]!.z - ringPts[i - 1]!.z),
    )
  const ringPoint = (s: number) => {
    const L = ring.length
    const d = ((s % L) + L) % L
    let i = 0
    while (i < ringCum.length - 1 && ringCum[i + 1]! <= d) i++
    const p = ringPts[i]!,
      q = ringPts[(i + 1) % ringPts.length]!
    const seg = (i + 1 < ringCum.length ? ringCum[i + 1]! : L) - ringCum[i]!
    const t = seg > 0 ? (d - ringCum[i]!) / seg : 0
    return { x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t }
  }
  const nearestRingS = (x: number, z: number) => {
    let best = 0,
      bestD = Infinity
    ringPts.forEach((p, i) => {
      const d = Math.hypot(p.x - x, p.z - z)
      if (d < bestD) {
        bestD = d
        best = ringCum[i]!
      }
    })
    return best
  }
  const placed = buildGates(layout)

  // 水面格网：覆盖环线外包框。
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity
  for (const p of ringPts) {
    x0 = Math.min(x0, p.x)
    x1 = Math.max(x1, p.x)
    z0 = Math.min(z0, p.z)
    z1 = Math.max(z1, p.z)
  }
  x0 -= 6
  z0 -= 6
  const cols = Math.ceil((x1 + 6 - x0) / CELL) + 1
  const rows = Math.ceil((z1 + 6 - z0) / CELL) + 1
  const cx = (i: number) => x0 + (i % cols) * CELL
  const cz = (i: number) => z0 + Math.floor(i / cols) * CELL
  const clear = new Float32Array(cols * rows)
  for (let i = 0; i < clear.length; i++) clear[i] = clearance(cx(i), cz(i))
  const boatClear = new Float32Array(cols * rows)
  for (let i = 0; i < boatClear.length; i++) boatClear[i] = boatClearance(cx(i), cz(i))
  const cellOf = (x: number, z: number) =>
    Math.round((z - z0) / CELL) * cols + Math.round((x - x0) / CELL)
  const segmentClearIn = (field: (x: number, z: number) => number) => (a: XZ, b: XZ) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5))
    for (let k = 0; k <= n; k++) {
      const t = k / n
      if (field(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) < CORRIDOR_CLEARANCE)
        return false
    }
    return true
  }
  const boatSegmentClear = segmentClearIn(boatClearance)

  // 登陆口摆在陆地（或贴岸不够停船）上时，船不能往岸上开：停到「离它最近、旁边是低岸、
  // 且能走水路通到外海」的泊位。先从环线起点泛洪出连通的水格，再挑泊位。
  const connected = new Uint8Array(cols * rows)
  {
    const open = [cellOf(ringPts[0]!.x, ringPts[0]!.z)]
    connected[open[0]!] = 1
    while (open.length) {
      const i = open.pop()!
      const c = i % cols
      for (const j of [i + 1, i - 1, i + cols, i - cols]) {
        if (j < 0 || j >= clear.length || connected[j] || clear[j]! < CORRIDOR_CLEARANCE) continue
        if (Math.abs((j % cols) - c) > 1) continue
        connected[j] = 1
        open.push(j)
      }
    }
  }
  const lowCache = new Map<number, boolean>()
  const lowAt = (i: number) => {
    let v = lowCache.get(i)
    if (v === undefined) {
      v = lowShoreNear(clearance, cx(i), cz(i))
      lowCache.set(i, v)
    }
    return v
  }
  const gates: LandingGate[] = placed.map((gate) => {
    if (clearance(gate.x, gate.z) >= CORRIDOR_CLEARANCE) {
      const near = cellOf(gate.x, gate.z)
      return { ...gate, lowShore: lowShoreNear(clearance, gate.x, gate.z) || (near >= 0 && lowAt(near)) }
    }
    let best = -1,
      bestD = Infinity,
      fallback = -1,
      fallbackD = Infinity
    for (let i = 0; i < clear.length; i++) {
      if (!connected[i] || clear[i]! > 8) continue
      const d = Math.hypot(cx(i) - gate.x, cz(i) - gate.z)
      if (d < fallbackD) {
        fallbackD = d
        fallback = i
      }
      if (d < bestD && lowAt(i)) {
        bestD = d
        best = i
      }
    }
    const pick = best >= 0 ? best : fallback
    if (pick < 0) return { ...gate, inland: true, lowShore: false }
    return { ...gate, x: cx(pick), z: cz(pick), inland: true, lowShore: best >= 0 }
  })

  const corridors: Corridor[] = []
  const step = [1, -1, cols, -cols, cols + 1, cols - 1, -cols + 1, -cols - 1]
  // 走廊用含码头台的场（2026-11-13：海湾沙滩挪到湾头后，登陆泊位就在码头台旁边；
  // 不含台子的场会让走廊从台子与栈桥上斜穿过去）。环线与登陆泊位仍用不含台子的场。
  for (const gate of gates) {
    // 必须是 Float64：存成 Float32 会把代价舍入得比入堆时小，出堆时 `c > dist[i]` 误判为过期，
    // 那一格就永远不展开——海湾整片被「封死」过一次。
    const dist = new Float64Array(cols * rows).fill(Infinity)
    const from = new Int32Array(cols * rows).fill(-1)
    // 起点：离登陆口最近、本身够宽的格子（登陆口贴着崖脚，四舍五入的那一格可能太窄）。
    let start = cellOf(gate.x, gate.z),
      startD = Infinity
    for (let i = 0; i < clear.length; i++) {
      if (boatClear[i]! < CORRIDOR_CLEARANCE) continue
      const d = Math.hypot(cx(i) - gate.x, cz(i) - gate.z)
      if (d < startD) {
        startD = d
        start = i
      }
    }
    const heap = new Heap()
    dist[start] = 0
    heap.push(start, 0)
    while (heap.size) {
      const { i, c } = heap.pop()
      if (c > dist[i]!) continue
      const col = i % cols
      for (const d of step) {
        const j = i + d
        if (j < 0 || j >= dist.length) continue
        const jc = j % cols
        if (Math.abs(jc - col) > 1) continue
        if (boatClear[j]! < CORRIDOR_CLEARANCE) continue
        // 离岸越近越贵：船走水道中间，而不是擦着崖脚。
        const w = Math.hypot(jc - col, Math.floor(j / cols) - Math.floor(i / cols)) * CELL
        const nc = c + w * (1 + 6 / Math.max(1, boatClear[j]!))
        if (nc < dist[j]!) {
          dist[j] = nc
          from[j] = i
          heap.push(j, nc)
        }
      }
    }
    // 每个环线采样点（每 6 单位一个）走回登陆口的代价。
    const candidates: { s: number; cost: number; angle: number; cell: number }[] = []
    for (let s = 0; s < ring.length; s += 6) {
      const p = ringPoint(s)
      const cell = cellOf(p.x, p.z)
      if (!(dist[cell]! < Infinity)) continue
      candidates.push({
        s,
        cost: dist[cell]!,
        angle: Math.atan2(p.z - centre[1], p.x - centre[0]),
        cell,
      })
    }
    candidates.sort((p, q) => p.cost - q.cost)
    const picked: typeof candidates = []
    for (const c of candidates) {
      if (picked.length >= CORRIDORS_PER_GATE) break
      if (c.cost > candidates[0]!.cost * 3) break
      const spread = picked.every(
        (p) =>
          Math.abs(Math.atan2(Math.sin(p.angle - c.angle), Math.cos(p.angle - c.angle))) >=
          MIN_ENTRY_SPREAD,
      )
      if (spread) picked.push(c)
    }
    picked.forEach((c, k) => {
      const path: XZ[] = []
      const entry = ringPoint(c.s)
      path.push([entry.x, entry.z])
      for (let i = c.cell; i !== -1; i = from[i]!) path.push([cx(i), cz(i)])
      path.push([gate.x, gate.z])
      const points = stringPull(simplify(path, boatSegmentClear), boatSegmentClear)
      let length = 0
      for (let i = 1; i < points.length; i++)
        length += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1])
      corridors.push({ id: `${gate.id}-${k + 1}`, gate: gate.id, points, ringS: c.s, length })
    })
  }

  const nearestWater = (x: number, z: number, maxDist = 14): XZ | null => {
    let best = -1,
      bestD = maxDist
    const r = Math.ceil(maxDist / CELL)
    const c0 = Math.round((x - x0) / CELL),
      r0 = Math.round((z - z0) / CELL)
    for (let dr = -r; dr <= r; dr++)
      for (let dc = -r; dc <= r; dc++) {
        const col = c0 + dc,
          row = r0 + dr
        if (col < 0 || col >= cols || row < 0 || row >= rows) continue
        const i = row * cols + col
        if (boatClear[i]! < CORRIDOR_CLEARANCE) continue
        const d = Math.hypot(cx(i) - x, cz(i) - z)
        if (d < bestD - 1e-9) {
          bestD = d
          best = i
        }
      }
    return best < 0 ? null : [cx(best), cz(best)]
  }

  const launchWater = (x: number, z: number, maxDist = 14): XZ | null => {
    if (Math.hypot(x - HARBOR.x, z - HARBOR.z) < 1.5) {
      const [hx, hz] = HARBOR.heading
      // 从栈桥尽头外（模型的下水点 ~5.4）开始找，艇不压在栈桥上。
      for (let d = 6; d <= maxDist; d += 0.25) {
        const px = x + hx * d,
          pz = z + hz * d
        if (boatClearance(px, pz) < CORRIDOR_CLEARANCE) continue
        const cell = cellOf(px, pz)
        if (cell >= 0 && cell < boatClear.length && boatClear[cell]! >= CORRIDOR_CLEARANCE)
          return [Math.round(px * 1000) / 1000, Math.round(pz * 1000) / 1000]
      }
    }
    return nearestWater(x, z, maxDist)
  }

  const pathCache = new Map<string, XZ[] | null>()
  const waterPath = (from: XZ, to: XZ): XZ[] | null => {
    const a = nearestWater(from[0], from[1], 12),
      b = nearestWater(to[0], to[1], 12)
    if (!a || !b) return null
    const start = cellOf(a[0], a[1]),
      goal = cellOf(b[0], b[1])
    const key = `${start}>${goal}`
    if (pathCache.has(key)) {
      const hit = pathCache.get(key)
      return hit ? hit.map((p) => [p[0], p[1]] as XZ) : null
    }
    let result: XZ[] | null = null
    if (start === goal) result = [a, b]
    else {
      // A*：代价与走廊 Dijkstra 相同（离岸越近越贵），启发函数取直线距离（代价 ≥ 距离，所以可采纳）。
      const g = new Float64Array(cols * rows).fill(Infinity)
      const prev = new Int32Array(cols * rows).fill(-1)
      const heap = new Heap()
      const h = (i: number) => Math.hypot(cx(i) - cx(goal), cz(i) - cz(goal))
      g[start] = 0
      heap.push(start, h(start))
      while (heap.size) {
        const { i, c } = heap.pop()
        if (i === goal) break
        if (c > g[i]! + h(i) + 1e-6) continue
        const col = i % cols
        for (const d of step) {
          const j = i + d
          if (j < 0 || j >= g.length) continue
          const jc = j % cols
          if (Math.abs(jc - col) > 1) continue
          if (boatClear[j]! < CORRIDOR_CLEARANCE) continue
          const w = Math.hypot(jc - col, Math.floor(j / cols) - Math.floor(i / cols)) * CELL
          const nc = g[i]! + w * (1 + 6 / Math.max(1, boatClear[j]!))
          if (nc < g[j]!) {
            g[j] = nc
            prev[j] = i
            heap.push(j, nc + h(j))
          }
        }
      }
      if (prev[goal] !== -1) {
        const raw: XZ[] = []
        for (let i = goal; i !== -1; i = prev[i]!) raw.push([cx(i), cz(i)])
        raw.reverse()
        result = stringPull(raw, boatSegmentClear)
      }
    }
    pathCache.set(key, result)
    return result ? result.map((p) => [p[0], p[1]] as XZ) : null
  }

  const waterReach = (from: XZ) => {
    const a = nearestWater(from[0], from[1], 12)
    const dist = new Float64Array(cols * rows).fill(Infinity)
    if (a) {
      const heap = new Heap()
      const start = cellOf(a[0], a[1])
      dist[start] = 0
      heap.push(start, 0)
      while (heap.size) {
        const { i, c } = heap.pop()
        if (c > dist[i]!) continue
        const col = i % cols
        for (const d of step) {
          const j = i + d
          if (j < 0 || j >= dist.length) continue
          const jc = j % cols
          if (Math.abs(jc - col) > 1) continue
          if (boatClear[j]! < CORRIDOR_CLEARANCE) continue
          const nc = c + Math.hypot(jc - col, Math.floor(j / cols) - Math.floor(i / cols)) * CELL
          if (nc < dist[j]!) {
            dist[j] = nc
            heap.push(j, nc)
          }
        }
      }
    }
    return (x: number, z: number): number | null => {
      const b = nearestWater(x, z, 12)
      if (!b) return null
      const d = dist[cellOf(b[0], b[1])]!
      return d < Infinity ? d : null
    }
  }

  return {
    ring,
    gates,
    corridors,
    clearance: boatClearance,
    ringPoint,
    nearestRingS,
    nearestWater,
    launchWater,
    waterPath,
    waterReach,
  }
}

let cached: SeaMap | null = null
/** 海图只算一次（模块级缓存）。 */
export function seaMap(): SeaMap {
  return (cached ??= buildSeaMap())
}
