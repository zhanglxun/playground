import type { ArchipelagoIslandId, ArchipelagoLayout } from './archipelagoGeometry'
import { jettyFor, toJettyLocal, type ArchipelagoJetty } from './archipelagoJetties'
import { isArchipelagoNavigable } from './archipelagoNavigation'

/**
 * 渡轮：把开放建造的礁石滩、瞭望岛和建造岛（入口所在）连起来，游客才走得过去。
 *
 * 渡轮停在码头的**另一侧**（小艇泊位在码头左侧，见 `archipelagoJetties.ts`），航线在
 * 可航行水面上用网格搜索找出来、再拉直成几段折线，不手写航点。船程 = 航线长度 / 船速，
 * 同一个数既给游客寻路（`FerryLink.seconds`），也给海上那条渡轮的往返节奏。
 */

/** 开放建造、有渡轮的岛（建造岛是另一头）。 */
export const FERRY_ISLANDS: readonly ArchipelagoIslandId[] = ['reef-rocks', 'lookout']

/** 渡轮船速（世界单位/秒）：比小艇巡游慢一点，看得清是一条渡船在走。 */
export const FERRY_SPEED = 4.5
/** 每头靠码头停多久（秒），上下客。 */
export const FERRY_DWELL = 5

/**
 * 渡轮停靠点：沿码头往外 3.2、码头局部 x = -2.6 那一侧。小艇泊位在 +2.6 那一侧
 * （码头架在泊位射线左边 2.6，反过来泊位就在码头局部 +x），两条船不停在一边。
 */
export function ferryDock(jetty: ArchipelagoJetty): [number, number] {
  const side = -2.6,
    along = 3.2
  const s = Math.sin(jetty.rotationY),
    c = Math.cos(jetty.rotationY)
  // 码头局部 (x, z) → 世界：x 轴是 (c, -s)，z 轴（伸向海里）是 (s, c)。
  return [jetty.x + c * side + s * along, jetty.z - s * side + c * along]
}

export interface ArchipelagoFerry {
  id: string
  island: ArchipelagoIslandId
  /** 从建造岛码头到这座岛码头的航线（世界 x, z）。 */
  route: readonly (readonly [number, number])[]
  length: number
  /** 单程船程（秒）。 */
  seconds: number
}

const GRID = 1.5

/**
 * 两点之间的水上航线：先在 1.5 的网格上做 8 邻接 A*（只走可航行的水面），再把相互
 * 看得见（中间全是可航行水面）的点拉直，剩几段直线。
 */
export function ferryRoute(
  layout: ArchipelagoLayout,
  from: readonly [number, number],
  to: readonly [number, number],
): [number, number][] {
  const navigable = (x: number, z: number) => isArchipelagoNavigable(layout, x, z)
  const key = (i: number, j: number) => `${i},${j}`
  const cell = (x: number, z: number) => [Math.round(x / GRID), Math.round(z / GRID)] as const
  const [si, sj] = cell(...from),
    [ti, tj] = cell(...to)
  const open: [number, number, number][] = [[si, sj, 0]]
  const cost = new Map([[key(si, sj), 0]])
  const came = new Map<string, string>()
  let found = false
  while (open.length) {
    open.sort((a, b) => a[2] - b[2])
    const [i, j] = open.shift()!
    if (i === ti && j === tj) {
      found = true
      break
    }
    for (let di = -1; di <= 1; di++)
      for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue
        const ni = i + di,
          nj = j + dj
        if (!navigable(ni * GRID, nj * GRID) && !(ni === ti && nj === tj)) continue
        const g = cost.get(key(i, j))! + Math.hypot(di, dj)
        if (g >= (cost.get(key(ni, nj)) ?? Infinity)) continue
        cost.set(key(ni, nj), g)
        came.set(key(ni, nj), key(i, j))
        open.push([ni, nj, g + Math.hypot(ti - ni, tj - nj)])
      }
  }
  if (!found) throw new Error('渡轮航线找不到水路')
  const cells: [number, number][] = []
  for (let k: string | undefined = key(ti, tj); k; k = came.get(k)) {
    const [i, j] = k.split(',').map(Number)
    cells.unshift([i! * GRID, j! * GRID])
  }
  cells[0] = [from[0], from[1]]
  cells[cells.length - 1] = [to[0], to[1]]
  // 拉直：从当前点往后找最远的、直线可达的点。
  const clear = (a: readonly [number, number], b: readonly [number, number]) => {
    const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.75)
    for (let k = 1; k < steps; k++)
      if (!navigable(a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps))
        return false
    return true
  }
  const route: [number, number][] = [cells[0]]
  let at = 0
  while (at < cells.length - 1) {
    let next = cells.length - 1
    while (next > at + 1 && !clear(cells[at]!, cells[next]!)) next--
    route.push(cells[next]!)
    at = next
  }
  return route
}

const cache = new WeakMap<ArchipelagoLayout, ArchipelagoFerry[]>()

export function archipelagoFerries(layout: ArchipelagoLayout): readonly ArchipelagoFerry[] {
  const cached = cache.get(layout)
  if (cached) return cached
  const home = ferryDock(jettyFor(layout, 'build')!)
  const ferries = FERRY_ISLANDS.map((island) => {
    const route = ferryRoute(layout, home, ferryDock(jettyFor(layout, island)!))
    let length = 0
    for (let i = 1; i < route.length; i++)
      length += Math.hypot(route[i]![0] - route[i - 1]![0], route[i]![1] - route[i - 1]![1])
    return { id: `ferry-${island}`, island, route, length, seconds: length / FERRY_SPEED }
  })
  cache.set(layout, ferries)
  return ferries
}

/** 渡轮此刻在航线上的位置与船头朝向：往返，两头各停 `FERRY_DWELL` 秒，起停有缓冲。 */
export function ferryPose(ferry: ArchipelagoFerry, t: number) {
  const leg = ferry.seconds
  const period = 2 * (leg + FERRY_DWELL)
  const s = ((t % period) + period) % period
  // 0～dwell 停在建造岛，然后去程，再停在对岸，再回程。
  let u: number, outbound: boolean
  if (s < FERRY_DWELL) [u, outbound] = [0, true]
  else if (s < FERRY_DWELL + leg) [u, outbound] = [(s - FERRY_DWELL) / leg, true]
  else if (s < 2 * FERRY_DWELL + leg) [u, outbound] = [1, false]
  else [u, outbound] = [1 - (s - 2 * FERRY_DWELL - leg) / leg, false]
  // 起步和靠岸慢一点：smoothstep 时间。
  const eased = u * u * (3 - 2 * u)
  const [x, z, dx, dz] = alongRoute(ferry, eased * ferry.length)
  const docked = u === 0 || u === 1
  return {
    x,
    z,
    heading: outbound ? Math.atan2(dx, dz) : Math.atan2(-dx, -dz),
    docked,
    /** 船速（世界单位/秒）：smoothstep 时间的导数，起步、靠岸时慢慢变成 0。尾浪按它出。 */
    speed: docked ? 0 : (ferry.length / leg) * 6 * u * (1 - u),
  }
}

function alongRoute(ferry: ArchipelagoFerry, distance: number): [number, number, number, number] {
  let left = distance
  for (let i = 1; i < ferry.route.length; i++) {
    const [ax, az] = ferry.route[i - 1]!,
      [bx, bz] = ferry.route[i]!
    const segment = Math.hypot(bx - ax, bz - az)
    if (left <= segment || i === ferry.route.length - 1) {
      const k = segment > 0 ? Math.min(1, left / segment) : 0
      return [ax + (bx - ax) * k, az + (bz - az) * k, (bx - ax) / segment, (bz - az) / segment]
    }
    left -= segment
  }
  const [x, z] = ferry.route[0]!
  return [x, z, 0, 1]
}

/** 码头本地坐标里，渡轮停靠点在码头的哪一侧（测试用：必须和小艇泊位相反）。 */
export function dockSide(jetty: ArchipelagoJetty): number {
  return toJettyLocal(jetty, ...ferryDock(jetty))[0]
}
