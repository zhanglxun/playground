import { deriveConstrainedLoopRoute } from '../../shared/naval/loopRoute'
import { shoreDistance, type ArchipelagoLayout } from '../archipelagoGeometry'
import { archipelagoFerries } from '../archipelagoFerry'
import { SEA_CENTRE, archipelagoBerths, isArchipelagoNavigable } from '../archipelagoNavigation'
/** 货轮航线要避开的地方：钓场、发射台——只要位置和一个名字。 */
export interface FreighterSite {
  x: number
  z: number
  ground: { id: string }
}
import { BLIND_BOX_TUNING } from './blindBoxRules'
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
const groundClearance = (site: FreighterSite) =>
  site.ground.id === 'rig' ? 22 : site.ground.id === 'wreck' ? 17 : 14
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
  sites: readonly FreighterSite[],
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
  sites: readonly FreighterSite[],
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
  sites: readonly FreighterSite[],
) {
  const ferries = archipelagoFerries(layout)
  const berths = archipelagoBerths(layout)
  return deriveConstrainedLoopRoute({
    center: SEA_CENTRE, directions: DIRECTIONS, radii: RADII, preferredRadius: PREFERRED_RADIUS,
    fits: pose => freighterFits(layout, sites, pose, ferries, berths),
  })
}
