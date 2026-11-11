import { GROUND_Y, cliffHeightAt, nearBridge } from '../cliffFortressLand'
import { DEFENSE_LAYOUT, type DefenseLayout } from './defenseLayout'
import type { XZ } from './defenseData'
import type { LandingGate } from './map/seaMap'
import { buildRoute, type Route } from './routes'

/**
 * 总部基地与登陆部队的陆上行军路线（1.18.0 总部改版）。
 *
 * 海盗唯一的军事目标是总部（要塞中央的指挥台）：船在泊位靠岸后放出登陆兵，沿这条陆路走到总部，
 * 到了就攻击它。路线来自 `defenseLayout.ts`（编辑器里摆路点）：船泊位 → 路点 … → 总部。
 */

/** 总部位置。 */
export const HQ_POSITION: XZ = DEFENSE_LAYOUT.hq

/** 一个登陆口的行军路线：起点是这个口的船泊位，终点是总部。 */
export function marchRoute(gate: LandingGate, layout: DefenseLayout = DEFENSE_LAYOUT): Route {
  const mid = layout.march[gate.id] ?? []
  return buildRoute(`march-${gate.id}`, [[gate.x, gate.z], ...mid, layout.hq])
}

/** 登陆兵脚下的高度：桥面是桥面（桥下是水，`cliffHeightAt` 会给 -3），其余按地形，不低于水面。 */
export function walkY(x: number, z: number): number {
  if (nearBridge(x, z, 1.6)) return GROUND_Y + 0.05
  return Math.max(0, cliffHeightAt(x, z))
}

/** 行军路的半宽：地面位的格心离路中线不到这么远就不让建（路本来就是兵走的，建塔会和兵穿模）。 */
export const ROAD_CLEARANCE = 1.3

/** 点到所有开放登陆口的陆上行军路线（路点 → 总部）的最短距离。 */
export function marchRoadDistance(
  x: number,
  z: number,
  layout: DefenseLayout = DEFENSE_LAYOUT,
): number {
  let best = Infinity
  for (const id of Object.keys(layout.march) as (keyof DefenseLayout['march'])[]) {
    if (layout.gates[id].act > 3) continue
    const pts = [...layout.march[id], layout.hq]
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1]!
      const [bx, bz] = pts[i]!
      const dx = bx - ax,
        dz = bz - az
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
      best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz))
    }
  }
  return best
}
