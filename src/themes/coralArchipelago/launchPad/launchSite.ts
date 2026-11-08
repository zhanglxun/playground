import type { GroundSite } from '../fishing/fishingGrounds'
import { RIG_LAUNCH, RIG_SCALE } from '../fishing/rigGeometry'

/**
 * 海上发射台（规划 1.16.0 R0，第二版）：不再单独立一座平台，而是**钻井平台背面挑出去的一块发射甲板**
 * （几何在 rigGeometry）。这里只算火箭起飞点：钻井平台中心 + 发射座的局部偏移；平台挪到哪，发射台跟到哪。
 */

/** 收集到这么多件玩具（货轮盲盒里的 46 件，航天系列不算）以后，发射台开放。 */
export const LAUNCH_UNLOCK_TOYS = 15

/** 发射台整体缩放，和钻井平台一致（建模按 1 做，出口乘它）。 */
export const LAUNCH_SCALE = RIG_SCALE
/** 回收舱落点离发射台的距离（顺着火箭飞的方向）。 */
export const CAPSULE_RANGE = [24, 34] as const
/** 发射前警示圈的半径（画在水面上，船开进去也不会被推）。 */
export const LAUNCH_WARNING_RADIUS = 26

export interface LaunchSite {
  x: number
  z: number
}

/** 发射座中心的世界坐标（钻井平台所在位置 + 发射甲板上发射座的偏移）。没有钻井平台就没有发射台。 */
export function launchSite(sites: readonly Pick<GroundSite, 'x' | 'z' | 'ground'>[]): LaunchSite | null {
  const rig = sites.find((site) => site.ground.id === 'rig')
  return rig ? { x: rig.x + RIG_LAUNCH.x, z: rig.z + RIG_LAUNCH.z } : null
}
