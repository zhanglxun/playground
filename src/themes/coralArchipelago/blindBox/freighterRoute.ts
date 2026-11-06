import { createLoopRoute } from '../../shared/boatNavigation'
import { shoreDistance, type ArchipelagoLayout } from '../archipelagoGeometry'
import { archipelagoFerries } from '../archipelagoFerry'
import { SEA_CENTRE, archipelagoBerths, isArchipelagoNavigable } from '../archipelagoNavigation'
import type { GroundSite } from '../fishing/fishingGrounds'
import { BLIND_BOX_TUNING } from './blindBoxRules'
import type { FreighterRoute } from './freighter'
import { HULL_HALF_LENGTH, HULL_HALF_WIDTH, WATER_SLOTS, shipToWorld } from './freighterShape'

/**
 * 货轮的环线（规划 1.15.0 §3.3），从地形推导，不手写坐标：
 *
 * 1. 绕群岛中心每 10° 一个方向，在 60～116 的距离里找「能放下货轮」的半径——船体、浮箱位都在
 *    可航行水面上；离岛岸 ≥14、船体 / 浮箱 / 钓点离钓场中心 ≥20（沉船礁）或 ≥14、离泊位 ≥25、船体离渡轮航线 ≥5。
 * 2. 动态规划挑一圈：离理想半径近、相邻两个方向的半径变化小（首尾相接）。
 * 3. 过这些点画闭合的向心 Catmull-Rom 曲线（和巡游环线同一个 `createLoopRoute`）。
 *
 * 沉船礁那一段外圈放不下（钓场占着），环线会往里绕。
 */

const DIRECTIONS = 36
const RADII = Array.from({ length: 22 }, (_, i) => 60 + i * 4)
/** 理想半径：在外圈，又给外侧的浮箱留出离软边界（130）的余量。 */
const PREFERRED_RADIUS = 130
const ISLAND_CLEARANCE = 19
/**
 * 船体、浮箱、跟船钓点离钓场中心至少这么远：钓场自己的钓点圈 + 钓点圈半径 3.5 + 余量
 * （沉船礁的圈 13.5，其他钓场 7）。
 */
const groundClearance = (site: Pick<GroundSite, 'ground'>) =>
  site.ground.id === 'wreck' || site.ground.id === 'rig' ? 17 : 14
const BERTH_CLEARANCE = 25
const FERRY_CLEARANCE = 5

function segmentDistance(
  x: number,
  z: number,
  a: readonly [number, number],
  b: readonly [number, number],
): number {
  const dx = b[0] - a[0],
    dz = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t))
}

/** 货轮停在这个位姿时，船体、浮箱位、钓点是不是都放得下。 */
export function freighterFits(
  layout: ArchipelagoLayout,
  sites: readonly Pick<GroundSite, 'x' | 'z' | 'ground'>[],
  pose: { x: number; z: number; heading: number },
  ferries = archipelagoFerries(layout),
  berths = archipelagoBerths(layout),
): boolean {
  if (layout.islands.some((island) => shoreDistance(island, pose.x, pose.z) < ISLAND_CLEARANCE))
    return false
  if (berths.some((berth) => Math.hypot(berth.x - pose.x, berth.z - pose.z) < BERTH_CLEARANCE))
    return false
  const hull: [number, number][] = []
  for (let along = -HULL_HALF_LENGTH - 1; along <= HULL_HALF_LENGTH + 1; along += 3)
    for (const across of [-HULL_HALF_WIDTH - 1, 0, HULL_HALF_WIDTH + 1]) hull.push([across, along])
  const spotOk = (lx: number, lz: number) => {
    const p = shipToWorld(pose, lx, lz)
    return (
      isArchipelagoNavigable(layout, p.x, p.z) &&
      !sites.some((site) => Math.hypot(site.x - p.x, site.z - p.z) < groundClearance(site))
    )
  }
  // 船体：每个点都得放得下。
  for (const [lx, lz] of hull) if (!spotOk(lx, lz)) return false
  // 浮箱位：水里最多 `floatCap` 只。两舷各有位置，只要这一个位置或它对面（掉箱时放不下会换
  // 到另一舷）放得下就行——这样船才能贴着外圈走、把钓场让在里侧，浮箱落在靠群岛那一侧。
  for (const slot of WATER_SLOTS.slice(0, BLIND_BOX_TUNING.floatCap))
    if (!spotOk(slot.x, slot.z) && !spotOk(-slot.x, slot.z)) return false
  for (const [lx, lz] of hull) {
    const p = shipToWorld(pose, lx, lz)
    for (const ferry of ferries)
      for (let i = 1; i < ferry.route.length; i++)
        if (segmentDistance(p.x, p.z, ferry.route[i - 1]!, ferry.route[i]!) < FERRY_CLEARANCE)
          return false
  }
  return true
}

/** 同一张图只推导一次（世界每建一次都要它，推导约 0.3 秒）。 */
const cache = new WeakMap<ArchipelagoLayout, Map<string, ReturnType<typeof deriveRoute>>>()

export function freighterRoute(
  layout: ArchipelagoLayout,
  sites: readonly Pick<GroundSite, 'x' | 'z' | 'ground'>[],
): ReturnType<typeof deriveRoute> {
  const key = sites
    .map((site) => `${site.ground.id}:${site.x.toFixed(2)},${site.z.toFixed(2)}`)
    .join('|')
  let byLayout = cache.get(layout)
  if (!byLayout) cache.set(layout, (byLayout = new Map()))
  let route = byLayout.get(key)
  if (!route) byLayout.set(key, (route = deriveRoute(layout, sites)))
  return route
}

function deriveRoute(
  layout: ArchipelagoLayout,
  sites: readonly Pick<GroundSite, 'x' | 'z' | 'ground'>[],
) {
  const ferries = archipelagoFerries(layout)
  const berths = archipelagoBerths(layout)
  // 每个方向能用的半径（船头沿逆时针的切线方向）。
  const allowed: number[][] = Array.from({ length: DIRECTIONS }, (_, k) => {
    const angle = (k / DIRECTIONS) * Math.PI * 2
    return RADII.filter((radius) =>
      freighterFits(
        layout,
        sites,
        {
          x: SEA_CENTRE.x + Math.cos(angle) * radius,
          z: SEA_CENTRE.z + Math.sin(angle) * radius,
          heading: Math.atan2(-Math.sin(angle), Math.cos(angle)),
        },
        ferries,
        berths,
      ),
    )
  })
  // 曲线过了航点以后，船头不再是圆的切线：在真实曲线上逐段检查，哪段放不下，就把那附近航点
  // 用的半径划掉再挑一次；某个方向一个半径都不剩，就不在那里放航点（曲线从两边连过去）。
  for (let attempt = 0; attempt < 60; attempt++) {
    const route = buildRoute(allowed)
    const bad = new Set<number>()
    for (let d = 0; d < route.length; d += 2) {
      const pose = route.poseAt(d)
      if (freighterFits(layout, sites, pose, ferries, berths)) continue
      const angle = Math.atan2(pose.z - SEA_CENTRE.z, pose.x - SEA_CENTRE.x)
      const k = Math.round(((((angle / (Math.PI * 2)) % 1) + 1) % 1) * DIRECTIONS) % DIRECTIONS
      for (const near of [k, (k + 1) % DIRECTIONS, (k + DIRECTIONS - 1) % DIRECTIONS])
        if (route.radii[near] !== undefined) bad.add(near)
    }
    if (!bad.size) return route
    for (const k of bad) allowed[k] = allowed[k]!.filter((radius) => radius !== route.radii[k])
    if (allowed.filter((radii) => radii.length > 0).length < DIRECTIONS * 0.6) break
  }
  throw new Error('货轮环线：找不到一圈都放得下货轮的路线')
}

function buildRoute(allowed: readonly (readonly number[])[]): FreighterRoute & {
  waypoints: readonly (readonly [number, number])[]
  /** 每个方向用的半径；没放航点的方向是 undefined。 */
  radii: readonly (number | undefined)[]
} {
  // 只在放得下的方向上放航点。
  const directions = allowed.flatMap((radii, k) => (radii.length ? [k] : []))
  if (directions.length < 8) throw new Error('货轮环线：放得下货轮的方向太少')
  // 动态规划（首尾相接）：代价 = 离理想半径多远 + 相邻变化（按角度间隔折算）的平方。
  const cost = (radius: number) => Math.abs(radius - PREFERRED_RADIUS)
  const step = (from: number, to: number, gap: number) => ((to - from) / (4 * gap)) ** 2 * gap
  const gapOf = (a: number, b: number) => (b - a + DIRECTIONS) % DIRECTIONS || DIRECTIONS
  let best: { total: number; radii: number[] } | null = null
  for (const start of allowed[directions[0]!]!) {
    let layer = new Map<number, { total: number; radii: number[] }>([
      [start, { total: cost(start), radii: [start] }],
    ])
    for (let i = 1; i < directions.length; i++) {
      const gap = gapOf(directions[i - 1]!, directions[i]!)
      const next = new Map<number, { total: number; radii: number[] }>()
      for (const radius of allowed[directions[i]!]!) {
        let chosen: { total: number; radii: number[] } | null = null
        for (const [previous, path] of layer) {
          const total = path.total + cost(radius) + step(previous, radius, gap)
          if (!chosen || total < chosen.total) chosen = { total, radii: [...path.radii, radius] }
        }
        if (chosen) next.set(radius, chosen)
      }
      layer = next
    }
    const closing = gapOf(directions[directions.length - 1]!, directions[0]!)
    for (const [last, path] of layer) {
      const total = path.total + step(last, start, closing)
      if (!best || total < best.total) best = { total, radii: path.radii }
    }
  }
  const radii: (number | undefined)[] = Array.from({ length: DIRECTIONS }, () => undefined)
  directions.forEach((k, i) => (radii[k] = best!.radii[i]))
  const waypoints = directions.map((k, i): readonly [number, number] => {
    const angle = (k / DIRECTIONS) * Math.PI * 2
    const radius = best!.radii[i]!
    return [SEA_CENTRE.x + Math.cos(angle) * radius, SEA_CENTRE.z + Math.sin(angle) * radius]
  })
  const loop = createLoopRoute(waypoints, 2)
  return {
    waypoints,
    radii,
    length: loop.length,
    poseAt(distance) {
      const pose = loop.poseAt(distance, 1)
      return { x: pose.x, z: pose.z, heading: pose.heading }
    },
  }
}
