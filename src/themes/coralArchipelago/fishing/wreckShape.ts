/**
 * 沉船礁的几何事实（规划 1.14.0 §16）：船朝哪、沙洲多大、船体挡多宽。
 * 布景（`wreckGeometry`）、钓点位置（`fishingGrounds`）、航行碰撞（`archipelagoNavigation`）
 * 三处共用同一份，不会各说各话。
 */

/**
 * 船的朝向（绕 Y 轴）：船头往屏幕右上方翘。游戏镜头的朝向是固定的（从 +x,+z 看过去），
 * 所以朝向也固定，不随钓场位置变：近镜头这一侧是敞开的船舱和破口，远处是翘起的船头。
 */
export const WRECK_HEADING = 1.24
/** 沙洲的名义半径（轮廓有起伏，实际 ±15%）。 */
export const WRECK_SHOAL_RADIUS = 12
/** 钓点围成的圈半径：在沙洲边缘外一点，离开船体，不贴着船舷。 */
export const WRECK_SPOT_RING = 13.5
/** 船体的中轴线段（局部 x 方向，船头为正）和船不能靠近的宽度（半个船体 + 半条小艇）。 */
export const WRECK_HULL_HALF_LENGTH = 6.6
export const WRECK_HULL_CLEARANCE = 3.9

export interface WreckSite {
  x: number
  z: number
}

/** 世界坐标 → 船的局部坐标（x 沿船身向船头，z 向船舷）。 */
export function wreckLocal(site: WreckSite, x: number, z: number): { along: number; across: number } {
  const dx = x - site.x,
    dz = z - site.z
  const c = Math.cos(WRECK_HEADING),
    s = Math.sin(WRECK_HEADING)
  return { along: dx * c - dz * s, across: dx * s + dz * c }
}

/** 这一点是否撞上船体：开船不能穿过去。 */
export function wreckHullBlocks(site: WreckSite, x: number, z: number): boolean {
  const { along, across } = wreckLocal(site, x, z)
  const clamped = Math.max(-WRECK_HULL_HALF_LENGTH, Math.min(WRECK_HULL_HALF_LENGTH, along))
  return Math.hypot(along - clamped, across) < WRECK_HULL_CLEARANCE
}
