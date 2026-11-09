import { BASTION_TOP, fortCorners, fortLiftToWorld, fortToWorld } from '../cliffFortressFort'
import { SHORE_PADS, type PadDef, type XZ } from './defenseData'
import { farthestPick, groundCandidates, landmarkClearance, patrolLoop } from './defenseSites'
import { shoreDistance } from '../cliffFortressTerrain'

/** 角楼顶上的炮位整体缩放：炮座与贴花都要落在圆形角楼的垛口圈以内。 */
export const FORT_PAD_SCALE = 0.62

/**
 * 要塞六个角楼顶的炮位：由六边形要塞算出，要塞挪动或改形时它们跟着走。坐标经过
 * `fortToWorld` / `fortLiftToWorld`——与世界里要塞网格的变换链（几何转角 → 地标组摆位）
 * 是同一条，`defensePads.test.ts` 直接拿 `buildFort()` 的角楼顶面核对。
 */
export const FORT_PADS: readonly PadDef[] = fortCorners().map(([lx, lz], i) => {
  const [x, z] = fortToWorld(lx, lz)
  return {
    id: `fort-${i + 1}`,
    zone: 'fort',
    site: 'tower',
    label: `角楼 ${i + 1} 号`,
    x,
    z,
    lift: fortLiftToWorld(BASTION_TOP),
    scale: FORT_PAD_SCALE,
  }
})

/**
 * 码头位：主岛西北岸（群岛西北，战斗都在东南，离四个登陆口 ≥ 40）。位置在设计稿 §5 的候选里，
 * 经 `defensePads.test.ts` 校验：落在陆地、离岸 > 1.5、水侧最近净空 ≥ 2.5 的水格 ≤ 8 且水路通母船环线。
 */
export const DOCK_PADS: readonly PadDef[] = [
  { id: 'dock-1', zone: 'dock', site: 'dock', label: '西北码头', x: -24.5, z: -33.5 },
]

/** 补给站位到炮位（含码头）的最小间距。 */
export const DEPOT_GUN_SPACING = 8
/** 补给站位数量。 */
export const DEPOT_COUNT = 4

/**
 * 补给站位：由可建造地面推导——离岸 ≥ 5.5、离巡逻路线 ≤ 9（车好出站）、离炮位 / 码头 ≥ 8、离地标够远，
 * 再用最远点采样撒开（起点取最北的候选）。
 */
function depotPads(): PadDef[] {
  const guns = [...SHORE_PADS, ...FORT_PADS, ...DOCK_PADS].map((p) => [p.x, p.z] as XZ)
  const loop = patrolLoop()
  const candidates = groundCandidates(
    (x, z) =>
      shoreDistance(x, z) >= 5.5 &&
      loop.distance(x, z) <= 9 &&
      landmarkClearance(x, z) >= 0 &&
      guns.every((g) => Math.hypot(g[0] - x, g[1] - z) >= DEPOT_GUN_SPACING),
  )
  const first = candidates.reduce((a, b) => (b[1] < a[1] ? b : a))
  return farthestPick(candidates, DEPOT_COUNT, first).map(([x, z], i) => ({
    id: `depot-${i + 1}`,
    zone: 'inland' as const,
    site: 'depot' as const,
    label: `补给站 ${i + 1} 号`,
    x,
    z,
  }))
}
export const DEPOT_PADS: readonly PadDef[] = depotPads()

/** 全部位：炮位、补给站位、码头位。 */
export const PADS: readonly PadDef[] = [...SHORE_PADS, ...FORT_PADS, ...DEPOT_PADS, ...DOCK_PADS]

/** 要塞核心（指挥台）的世界坐标。 */
export const CORE_POSITION: readonly [number, number] = fortToWorld(0, 0)
