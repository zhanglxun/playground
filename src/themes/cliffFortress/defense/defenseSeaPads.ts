import type { PadDef } from './defenseData'
import { DEFENSE_LAYOUT, type LayoutPoint } from './defenseLayout'
import type { Corridor, GateId, SeaMap } from './map/seaMap'
import { buildRoute, routePose } from './routes'

/**
 * 海位（1.18.3 R3）：海障链建在水面上的固定位。
 *
 * **位置由走廊推导**：每个登陆口的每条走廊各出一个位，取靠近登陆口的一段（`SEA_SPOT_FRACTION`，
 * 挤在一起就往外退），于是每个登陆口 3–4 个位，正好一条走廊一个。位落在走廊上，所以从这条走廊来的船一定会经过它；
 * 几条走廊在靠岸一段才并拢，所以位与位之间还留得出缝——玩家要覆盖整个登陆口就得把位都占上，
 * 这正是"要不要为一条冷门走廊花钱"的取舍。
 *
 * **手工覆盖**：`DEFENSE_LAYOUT.sea` 里给了点就用它（场景编辑器里拖动的结果），没给就按走廊推导。
 */

export interface SeaPadDef extends PadDef {
  site: 'sea'
  /** 障碍段横跨走廊的方向（弧度）。模型沿 +x 展开，要转到与走廊垂直。 */
  yaw: number
  /** 所属走廊（决定它挡的是哪条线）。 */
  corridor: string
  /** 所属登陆口（机器人按目标登陆口选海位用）。 */
  gate: GateId
}

/**
 * 位落在走廊的哪一段（0 = 环线入口，1 = 登陆口）：先试 `SEA_SPOT_FRACTION`，
 * 和已经排好的位挨得太近（几条走廊在靠岸段并拢）就沿走廊往外退，一次退 `SEA_SPOT_STEP`，最多退到 `SEA_SPOT_MIN`。
 */
export const SEA_SPOT_FRACTION = 0.8
const SEA_SPOT_STEP = 0.05
const SEA_SPOT_MIN = 0.5
/** 两个海位至少隔开多远（米）：小于它两个位的作用圈就叠成一团，也点不准。 */
export const SEA_SPOT_GAP = 12

/** 每个登陆口最多几个位（位太多就没法取舍了）。 */
const MAX_SPOTS_PER_GATE = 4

const GATE_IDS: readonly GateId[] = ['beach', 'shoal', 'fortGate', 'lighthouse']

interface Spot {
  x: number
  z: number
  /** 这个位挡的走廊。 */
  corridor: string
  /** 走廊在这个位上的航向（弧度，单位向量 (sin, cos)）。 */
  laneYaw: number
}

/** 航线在弧长 s 处的航向（弧度，单位向量 (sin yaw, cos yaw)）。 */
function laneYawAt(route: ReturnType<typeof buildRoute>, s: number): number {
  const a = routePose(route, Math.max(0, s - 1))
  const b = routePose(route, Math.min(route.length, s + 1))
  return Math.atan2(b.x - a.x, b.z - a.z)
}

/** 离 (x, z) 最近的走廊与它在那里的航向（手摆的位用：要知道它挡的是哪条线、障碍段怎么横）。 */
function nearestLane(corridors: readonly Corridor[], x: number, z: number): Spot {
  let best: Spot = { x, z, corridor: '', laneYaw: 0 }
  let bestD = Infinity
  for (const corridor of corridors) {
    const route = buildRoute(corridor.id, corridor.points)
    for (let s = 0; s <= route.length; s += 1) {
      const p = routePose(route, s)
      const d = Math.hypot(p.x - x, p.z - z)
      if (d < bestD) {
        bestD = d
        best = { x, z, corridor: corridor.id, laneYaw: laneYawAt(route, s) }
      }
    }
  }
  return best
}

/** 障碍段横跨走廊：模型沿 +x 展开，+x 要指向走廊方向的垂线。 */
function segmentYaw(laneYaw: number): number {
  // 走廊方向的单位向量是 (sin yaw, cos yaw)；垂线取 (-cos yaw, sin yaw)。
  // three.js 绕 Y 转 yaw 角后 +x 指向 (cos yaw, -sin yaw)，所以解出 yaw = atan2(-pz, px)。
  const px = -Math.cos(laneYaw)
  const pz = Math.sin(laneYaw)
  return Math.atan2(-pz, px)
}

function deriveSpots(map: SeaMap, gate: GateId): Spot[] {
  const spots: Spot[] = []
  for (const corridor of map.corridors.filter((c) => c.gate === gate)) {
    if (spots.length >= MAX_SPOTS_PER_GATE) break
    const route = buildRoute(corridor.id, corridor.points)
    for (let f = SEA_SPOT_FRACTION; f >= SEA_SPOT_MIN - 1e-9; f -= SEA_SPOT_STEP) {
      const s = route.length * f
      const p = routePose(route, s)
      if (spots.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < SEA_SPOT_GAP)) continue
      spots.push({ x: p.x, z: p.z, corridor: corridor.id, laneYaw: laneYawAt(route, s) })
      break
    }
  }
  return spots
}

/**
 * 按走廊推导每个登陆口的海位（编辑器的灰圈与"转为手摆海位"用这个）。
 */
export function deriveSeaSpots(map: SeaMap): Record<GateId, LayoutPoint[]> {
  const out = {} as Record<GateId, LayoutPoint[]>
  for (const id of GATE_IDS) out[id] = []
  for (const gate of map.gates) out[gate.id] = deriveSpots(map, gate.id).map((p) => [p.x, p.z])
  return out
}

/** 这个登陆口实际生效的海位：布局里有手摆的点就用它，否则按走廊推导。 */
function spotsFor(map: SeaMap, gate: GateId): Spot[] {
  const manual = DEFENSE_LAYOUT.sea[gate]
  if (!manual || manual.length === 0) return deriveSpots(map, gate)
  const corridors = map.corridors.filter((c) => c.gate === gate)
  return manual.map(([x, z]) => nearestLane(corridors, x, z))
}

/** 全部海位（按登陆口顺序）。 */
export function seaPads(map: SeaMap): SeaPadDef[] {
  const out: SeaPadDef[] = []
  for (const gate of map.gates) {
    spotsFor(map, gate.id).forEach((spot, i) => {
      out.push({
        id: `sea-${gate.id}-${i + 1}`,
        zone: 'sea',
        site: 'sea',
        label: `${gate.name}海位 ${i + 1}`,
        x: spot.x,
        z: spot.z,
        yaw: segmentYaw(spot.laneYaw),
        corridor: spot.corridor,
        gate: gate.id,
      })
    })
  }
  return out
}
