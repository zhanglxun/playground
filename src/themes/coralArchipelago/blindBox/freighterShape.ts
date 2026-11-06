/**
 * 货轮的几何事实（规划 1.15.0 F1），布景、障碍、浮箱位、跟船钓点、环线推导共用这一份。
 *
 * 船体局部坐标：+z 是船头，+x 是右舷（俯视、船头朝上时的右手边是 -x 世界……不重要：只在局部里用），
 * y = 0 是水线。世界里的朝向 `heading` 和小艇一样：船头指向 (sin h, cos h)。
 */

/** 船长 36、宽 8（玩家小艇约 2.75）；甲板高出水面 2.4。 */
export const HULL_HALF_LENGTH = 18
export const HULL_HALF_WIDTH = 4
export const DECK_Y = 2.4

/** 挡路的矩形比船体大一圈：小艇的船心离船舷至少这么远（小艇半宽约 1.2 + 余量）。 */
export const HULL_CLEARANCE = 1.5

/** 集装箱的尺寸：长 3（沿船长）、宽 1.4、高 1.4（规划 §8.2）。 */
export const CONTAINER_SIZE = [1.4, 1.4, 3] as const

/** 集装箱的颜色（6 色以上，鲜艳）：红、蓝、黄、绿、橙、紫、青、粉。 */
export const CONTAINER_COLORS = [
  '#e04a3a',
  '#2f7fd1',
  '#f2c230',
  '#3faa5a',
  '#f08a2b',
  '#8e5ad1',
  '#22b3a6',
  '#ea6aa6',
] as const

/**
 * 甲板库存的 12 个位置：2 层 × 3 列 × 2 排，码在船桥前面那半条船上（「半船集装箱」）。
 * 下层在前、上层在后——掉箱从上层开始掉（`deckSlots.slice(0, 剩几只)` 就是还在的那些）。
 */
export const DECK_SLOTS: readonly { x: number; y: number; z: number; color: number }[] = (() => {
  const slots: { x: number; y: number; z: number; color: number }[] = []
  let color = 0
  for (const layer of [0, 1])
    for (const z of [-5.9, -2.75])
      for (const x of [-1.55, 0, 1.55])
        slots.push({ x, y: DECK_Y + 0.72 + layer * 1.44, z, color: (color++ * 5 + layer) % 8 })
  return slots
})()

/** 水里浮箱的位置（船体局部 x, z）：两舷各几只，离船舷约 5，钩子甩得到也不挡路。 */
export const WATER_SLOTS: readonly { x: number; z: number }[] = [
  { x: -9, z: -6 },
  { x: 9, z: 3 },
  { x: -9, z: 5 },
  { x: 9, z: -8 },
  { x: -9.5, z: 13 },
  { x: 9.5, z: 12 },
]

/**
 * 跟船钓点（船体局部）：`inner` 的 x 乘「哪一舷朝群岛中心」的符号（+1 / -1），钓点总在
 * 靠群岛那一侧（离软边界远，开得过去）；船头前方一个。
 */
export const SPOT_OFFSETS: readonly { x: number; z: number; inner: boolean }[] = [
  { x: 17, z: -7, inner: true },
  { x: 17, z: 9, inner: true },
  { x: 0, z: 31, inner: false },
]

/** 船体局部 → 世界。 */
export function shipToWorld(
  pose: { x: number; z: number; heading: number },
  lx: number,
  lz: number,
): { x: number; z: number } {
  const s = Math.sin(pose.heading),
    c = Math.cos(pose.heading)
  // 局部 +z（船头）→ (s, c)；局部 +x → (c, -s)。
  return { x: pose.x + lx * c + lz * s, z: pose.z - lx * s + lz * c }
}

/** 世界 → 船体局部。 */
export function worldToShip(
  pose: { x: number; z: number; heading: number },
  x: number,
  z: number,
): { x: number; z: number } {
  const s = Math.sin(pose.heading),
    c = Math.cos(pose.heading)
  const dx = x - pose.x,
    dz = z - pose.z
  return { x: dx * c - dz * s, z: dx * s + dz * c }
}

/** 这一点是不是在货轮挡路的矩形里（船体 + 余量）。 */
export function hullBlocks(
  pose: { x: number; z: number; heading: number },
  x: number,
  z: number,
  clearance = HULL_CLEARANCE,
): boolean {
  const local = worldToShip(pose, x, z)
  return (
    Math.abs(local.x) < HULL_HALF_WIDTH + clearance &&
    Math.abs(local.z) < HULL_HALF_LENGTH + clearance
  )
}
