import {
  createBoatNavigation,
  createLoopRoute,
  type BoatBerth,
  type BoatNavigation,
  type BoatPose,
} from '../shared/boatNavigation'
import { archipelagoHeight, findIsland, type ArchipelagoLayout } from './archipelagoGeometry'
import { BERTH_SIDES, jettyFor, nearJetty } from './archipelagoJetties'

/**
 * 珊瑚群岛的航行配置：水域、巡游环线、六个泊位、外圈柔性边界。
 * 航行模型本身是共用的（`themes/shared/boatNavigation.ts`），这里只注入数据。
 */

/** 群岛大致中心与航行边界：最远的岛岸离这里约 115。 */
export const SEA_CENTRE = { x: 0, z: -9 } as const
export const SOFT_BOUNDARY_RADIUS = 130
export const HARD_BOUNDARY_RADIUS = 150

/**
 * 船体净空：船心周围 8 个点都要有足够水深，船心离码头甲板也要隔开同样的距离。
 * 小艇放大到渡轮的 1.8 倍后（船宽约 2.3、船底深约 0.3），探测半径和水深跟着放大，
 * 不然船身压上沙滩、蹭进码头。
 */
const HULL_PROBE = 1.5,
  HULL_DEPTH = 0.22,
  /** 离码头甲板：半船宽 1.17 加一点余量；泊位在码头侧 2.6（甲板半宽 1.1 外 1.5）。 */
  JETTY_CLEARANCE = 1.3
export function isArchipelagoNavigable(layout: ArchipelagoLayout, x: number, z: number): boolean {
  if (!Number.isFinite(x + z)) return false
  if (Math.hypot(x - SEA_CENTRE.x, z - SEA_CENTRE.z) > HARD_BOUNDARY_RADIUS) return false
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    if (
      archipelagoHeight(layout, x + Math.cos(a) * HULL_PROBE, z + Math.sin(a) * HULL_PROBE) >
      -HULL_DEPTH
    )
      return false
  }
  return !nearJetty(layout, x, z, JETTY_CLEARANCE)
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

/** 泊位水深：岸外这么深的地方停船，船身不压沙滩。 */
const BERTH_DEPTH = 0.9

/**
 * 泊位从高度场推导：自岛心沿给定方向往外走，第一次到达泊位水深处即是。
 * 船头顺着海岸线（方向的切向），靠岸时侧舷对岸；有码头的岛（码头架在这条射线旁边，
 * 见 `archipelagoJetties.ts`）船头顺着码头朝外，侧舷靠码头。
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
      heading: jettyFor(layout, id)?.rotationY ?? Math.atan2(-dz, dx),
    }
  })
}

export function createArchipelagoNavigation(
  layout: ArchipelagoLayout,
  /**
   * 额外的障碍（沉船的船体、漂流的货轮）：返回 true 的地方不可通行。可以随时间变（货轮在动），
   * 每次都现问。
   */
  blocked?: (x: number, z: number) => boolean,
  /**
   * 移动的障碍压住了小艇（货轮转弯时船尾扫过来、驶回时）：返回这一帧把小艇轻推到哪里，没压住
   * 返回 null。推到的地方必须是可航行水面才推，免得推上岸；小艇被压住时自己开不动，所以每帧都推。
   */
  push?: (x: number, z: number, dt: number) => { x: number; z: number } | null,
): BoatNavigation {
  const berths = archipelagoBerths(layout)
  const home = berths[0]!
  const navigation = createArchipelagoBoat(layout, berths, home, blocked)
  if (!push) return navigation
  const step = navigation.update.bind(navigation)
  navigation.update = (dt) => {
    step(dt)
    if (!navigation.active || !Number.isFinite(dt) || dt <= 0) return
    const pose = navigation.pose as BoatPose
    const out = push(pose.x, pose.z, Math.min(dt, 0.1))
    if (out && isArchipelagoNavigable(layout, out.x, out.z)) {
      pose.x = out.x
      pose.z = out.z
    }
  }
  return navigation
}

function createArchipelagoBoat(
  layout: ArchipelagoLayout,
  berths: BoatBerth[],
  home: BoatBerth,
  blocked?: (x: number, z: number) => boolean,
): BoatNavigation {
  return createBoatNavigation({
    isNavigable: (x, z) => isArchipelagoNavigable(layout, x, z) && !blocked?.(x, z),
    initial: { x: home.x, z: home.z, heading: home.heading, speed: 0 },
    route: ARCHIPELAGO_CRUISE.points,
    withinSearch: (x, z) => Math.hypot(x - SEA_CENTRE.x, z - SEA_CENTRE.z) < HARD_BOUNDARY_RADIUS,
    metricPrefix: 'archipelago',
    // 群岛距离较大：手动去钓点更快（2026-11-03 由 5.2 提到 7，用户嫌船慢），自动巡游与其他主题不变。
    manualSpeed: 7,
    manualAcceleration: 3.2,
    // 按住 Shift 加速（2026-11-06）：7 → 约 12，去远处的钓场、货轮、钻井平台用；松开回到 7。
    boostScale: 1.7,
    followCamera: true,
    berths,
    softBoundary: {
      ...SEA_CENTRE,
      radius: SOFT_BOUNDARY_RADIUS,
      hardRadius: HARD_BOUNDARY_RADIUS,
    },
  })
}
