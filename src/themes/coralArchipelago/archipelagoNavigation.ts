import {
  createBoatNavigation,
  createLoopRoute,
  type BoatBerth,
  type BoatNavigation,
} from '../shared/boatNavigation'
import {
  archipelagoHeight,
  findIsland,
  type ArchipelagoIslandId,
  type ArchipelagoLayout,
} from './archipelagoGeometry'

/**
 * 珊瑚群岛的航行配置：水域、巡游环线、六个泊位、外圈柔性边界。
 * 航行模型本身是共用的（`themes/shared/boatNavigation.ts`），这里只注入数据。
 */

/** 群岛大致中心与航行边界：最远的岛岸离这里约 115。 */
export const SEA_CENTRE = { x: 0, z: -9 } as const
export const SOFT_BOUNDARY_RADIUS = 130
export const HARD_BOUNDARY_RADIUS = 150

/** 船体净空：船心周围 8 个点都要有至少 0.12 的水深（同珊瑚秘湾）。 */
export function isArchipelagoNavigable(layout: ArchipelagoLayout, x: number, z: number): boolean {
  if (!Number.isFinite(x + z)) return false
  if (Math.hypot(x - SEA_CENTRE.x, z - SEA_CENTRE.z) > HARD_BOUNDARY_RADIUS) return false
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    if (archipelagoHeight(layout, x + Math.cos(a) * 1.05, z + Math.sin(a) * 1.05) > -0.12)
      return false
  }
  return true
}

/**
 * 巡游环线的航点：沿深青航道绕整片群岛一圈，穿过三团之间的开阔海面，
 * 从每座岛外侧经过但不贴岸——自动巡游是「路过」，靠岸是玩家的事。
 */
const CRUISE_WAYPOINTS: readonly (readonly [number, number])[] = [
  [22, 84],
  [48, 42],
  [98, 30],
  [96, -30],
  [88, -96],
  // 鸟岛放大后西南角伸到 x≈9：环线从它南面绕过去，不再从西侧贴岸切过。
  [40, -110],
  [-12, -96],
  [-46, -54],
  [-104, 6],
  [-100, 78],
  [-44, 104],
]
export const ARCHIPELAGO_CRUISE = createLoopRoute(CRUISE_WAYPOINTS, 1)
/** 自动巡游航速（与珊瑚秘湾巡游上限 2.1 一致）。 */
export const CRUISE_SPEED = 2.1

/** 每座岛的泊位朝向（世界坐标方向）与名字：朝着航道或默认镜头那一侧。 */
const BERTH_SIDES: readonly [ArchipelagoIslandId, string, readonly [number, number]][] = [
  ['build', '建造岛码头', [0.57, 0.82]],
  ['palm-crown', '椰冠岛', [1, 0.25]],
  ['bird', '鸟岛', [-0.35, 1]],
  ['lookout', '瞭望岛', [0.65, 0.75]],
  ['reef-rocks', '礁石滩', [-1, 0.1]],
  ['sandbar', '漂流沙洲', [0.8, 0.6]],
]

/** 泊位水深：岸外这么深的地方停船，船身不压沙滩。 */
const BERTH_DEPTH = 0.9

/**
 * 泊位从高度场推导：自岛心沿给定方向往外走，第一次到达泊位水深处即是。
 * 船头顺着海岸线（方向的切向），靠岸时侧舷对岸。
 */
export function archipelagoBerths(layout: ArchipelagoLayout): BoatBerth[] {
  return BERTH_SIDES.map(([id, name, direction]) => {
    const island = findIsland(layout, id)
    const length = Math.hypot(direction[0], direction[1])
    const dx = direction[0] / length,
      dz = direction[1] / length
    let r = 0
    while (
      archipelagoHeight(layout, island.center[0] + dx * r, island.center[1] + dz * r) > -BERTH_DEPTH
    )
      r += 0.25
    return {
      id: `berth-${id}`,
      name,
      x: island.center[0] + dx * r,
      z: island.center[1] + dz * r,
      heading: Math.atan2(-dz, dx),
    }
  })
}

export function createArchipelagoNavigation(layout: ArchipelagoLayout): BoatNavigation {
  const berths = archipelagoBerths(layout)
  const home = berths[0]!
  return createBoatNavigation({
    isNavigable: (x, z) => isArchipelagoNavigable(layout, x, z),
    initial: { x: home.x, z: home.z, heading: home.heading, speed: 0 },
    route: ARCHIPELAGO_CRUISE.points,
    withinSearch: (x, z) => Math.hypot(x - SEA_CENTRE.x, z - SEA_CENTRE.z) < HARD_BOUNDARY_RADIUS,
    metricPrefix: 'archipelago',
    followCamera: true,
    berths,
    softBoundary: {
      ...SEA_CENTRE,
      radius: SOFT_BOUNDARY_RADIUS,
      hardRadius: HARD_BOUNDARY_RADIUS,
    },
  })
}
