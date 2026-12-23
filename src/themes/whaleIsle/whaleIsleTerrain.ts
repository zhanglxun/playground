import type { CellTerrainOverride } from '../../domain/world/MapGrid'
import type { CellTerrain } from '../../domain/world/MapGrid'
import { smoothstep, wobble } from '../shared/proceduralMath'
import { WHALE_SCALE, monotoneCurve, worldToPlan } from './whaleShape'

/**
 * 背上的岛：`(s, n)` 平面上的高度场（见 `whaleShape.ts` 的两套坐标）。
 *
 * 朝镜头一侧（+n）是沙滩和小海湾，背镜头一侧是一道有三个圆峰的林坡——
 * 那其实是座头鲸脊背上的隆起，苏醒之后玩家才会反应过来。
 */
export const GROUND_Y = 3.2

/** 离岸距离 → 高度。12 以内是滩坡，再往里严格等于 `GROUND_Y`。 */
const shoreProfile = monotoneCurve([
  [-38, -30],
  [-26, -15],
  [-17, -6.2],
  [-9, -2.7],
  [-3, -0.9],
  [0, 0],
  [3, 0.95],
  [6.5, 2.35],
  [10, 3.2],
  [11, 3.2],
])

/** 朝镜头一侧的岸线：正中偏右咬进去一个小海湾，码头就在那里。 */
export function frontShore(s: number): number {
  const u = Math.min(1, Math.abs(s + 1) / 71)
  const base = 41 * Math.pow(1 - Math.pow(u, 2.7), 0.62)
  const cove = 9 * Math.exp(-Math.pow((s - 13) / 13, 2))
  const spit =
    4.5 * Math.exp(-Math.pow((s - 37) / 8, 2)) + 3 * Math.exp(-Math.pow((s + 24) / 13, 2))
  return base - cove + spit + Math.sin(s * 0.21) * 0.8
}

export function backShore(s: number): number {
  const u = Math.min(1, Math.abs(s + 1) / 71)
  return -33 * Math.pow(1 - Math.pow(u, 3), 0.6) + Math.sin(s * 0.27 + 1) * 1
}

/** 到岸线的有符号距离（陆地为正）。两端用斜率修正，免得岛尖变成一道悬崖。 */
export function shoreDistance(s: number, n: number): number {
  const ends = 70 - Math.abs(s + 1)
  const front = (frontShore(s) - n) * 0.92
  const back = (n - backShore(s)) * 0.92
  const inside = Math.min(front, back)
  if (ends <= 0) return Math.min(inside, 0) + ends
  // 平滑取小：岛尖是圆的，不是两条线夹出来的角。
  const k = 7
  const h = Math.max(k - Math.abs(inside - ends), 0) / k
  return Math.min(inside, ends) - (h * h * k) / 4
}

const bell = (x: number, centre: number, width: number) =>
  Math.exp(-Math.pow((x - centre) / width, 2))

/** 三个圆峰：高低、宽窄都不一样。 */
function ridge(s: number): number {
  return 5.2 + 6.4 * bell(s, -31, 12) + 12.5 * bell(s, -3, 15) + 5.6 * bell(s, 27, 12)
}

/** 山坡上的一级台地：林间温泉就嵌在这里。 */
export const SPRING = { s: -22, n: -14.6, height: 5.8, rs: 10.5, rn: 4.9 } as const
/** 台地的平整程度 0..1。 */
export function springShelf(s: number, n: number): number {
  const d = Math.hypot((s - SPRING.s) / SPRING.rs, (n - SPRING.n) / SPRING.rn)
  return (1 - smoothstep(d, 0.9, 1.3)) * smoothstep(-n, 8.4, 10.8)
}

/** 山坡上草皮盖不住、露出鲸背的几处岩面：`[s, n, 半长, 半宽]`。 */
const BARE: readonly (readonly [number, number, number, number])[] = [
  [-20, -21.6, 9, 2.4],
  [3, -17.4, 10.5, 3.4],
  [14, -20.5, 7, 2],
  [34, -16, 6, 1.7],
]
/** 露出鲸皮的程度 0..1；边缘跟着草皮起伏，不是一个椭圆。 */
export function bareSkin(s: number, n: number): number {
  let best = 0
  for (const [cs, cn, rs, rn] of BARE) {
    const d =
      Math.hypot((s - cs) / rs, (n - cn) / rn) +
      wobble(s, n, 0.37) * 0.24 +
      wobble(s + 11, n * 1.6, 0.83) * 0.16
    best = Math.max(best, 1 - smoothstep(d, 0.78, 1.08))
  }
  return best * (1 - springShelf(s, n))
}

/** 林坡强度 0..1：`n > RIDGE_FOOT` 处严格为 0，可建地面不会被抬高一丝。 */
export const RIDGE_FOOT = -8
export function ridgeWeight(s: number, n: number): number {
  // 坡脚有进有出：山坳往里收，山梁往外伸。
  const foot =
    RIDGE_FOOT + 1.6 * Math.sin(s * 0.13) - 1.6 - 4.4 * bell(s, 17, 5) - 3.6 * bell(s, -38, 5)
  return smoothstep(-n, -foot, -foot + 13) * smoothstep(64 - Math.abs(s + 1), 0, 20)
}

export function isleHeight(s: number, n: number): number {
  const e = shoreDistance(s, n)
  const w = ridgeWeight(s, n)
  let h = shoreProfile(e)
  if (w > 0) {
    const rise =
      ridge(s) * (1 + 0.16 * wobble(s, n, 0.13)) +
      wobble(s, n, 0.31) * 1.1 +
      // 岩面微微鼓出来：是皮肉，不是贴上去的颜色。
      bareSkin(s, n) * 1.3
    h += rise * WHALE_SCALE * w * smoothstep(e, 0, 15)
  }
  const shelf = springShelf(s, n)
  if (shelf > 0) h += (SPRING.height - h) * shelf
  // 两头的水下沙坡很快沉到鲸身里面去：看到的边界是鲸的侧腹，不是沙坡被切断的一条棱。
  if (h < 0) h -= 26 * smoothstep(Math.abs(s + 1), 46, 66) * smoothstep(-h, 1.4, 7)
  // 水上的高度是世界单位（可建地面必须是 GROUND_Y），水下跟着鲸一起放大。
  return h < 0 ? h * WHALE_SCALE : h
}

export function isleHeightAt(x: number, z: number): number {
  const [s, n] = worldToPlan(x, z)
  return isleHeight(s, n)
}

export const WHALE_GRID = {
  width: 120,
  height: 72,
  cellSize: 2,
  originWorldX: -120,
  originWorldZ: -45,
  buildableRadius: 300,
}

export function cellCentre(x: number, y: number): [number, number] {
  return [
    WHALE_GRID.originWorldX + (x + 0.5) * WHALE_GRID.cellSize,
    WHALE_GRID.originWorldZ + (y + 0.5) * WHALE_GRID.cellSize,
  ]
}

/** 小屋、灯塔这些预置物占的圆：`[世界 x, 世界 z, 半径]`。 */
export type Footprint = readonly [number, number, number]

export function whaleTerrainAt(
  x: number,
  z: number,
  occupied: readonly Footprint[] = [],
): CellTerrain {
  let lowest = Infinity,
    highest = -Infinity
  for (const dx of [-1, 0, 1])
    for (const dz of [-1, 0, 1]) {
      const h = isleHeightAt(x + dx, z + dz)
      lowest = Math.min(lowest, h)
      highest = Math.max(highest, h)
    }
  if (highest <= -0.15) return 'water'
  if (lowest < GROUND_Y - 0.01 || highest > GROUND_Y + 0.01) return 'background'
  for (const [fx, fz, r] of occupied) if (Math.hypot(x - fx, z - fz) < r + 1) return 'protected'
  return 'buildable'
}

export function whaleTerrainOverrides(occupied: readonly Footprint[]): CellTerrainOverride[] {
  const result: CellTerrainOverride[] = []
  for (let y = 0; y < WHALE_GRID.height; y++)
    for (let x = 0; x < WHALE_GRID.width; x++) {
      const terrain = whaleTerrainAt(...cellCentre(x, y), occupied)
      if (terrain !== 'buildable') result.push({ coordinate: { x, y }, terrain })
    }
  return result
}
