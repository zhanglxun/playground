import type { CellTerrain, CellTerrainOverride } from '../../domain/world/MapGrid'
import { smoothstep, wobble } from '../shared/proceduralMath'
import {
  bakeCreekField,
  growCreekNetwork,
  sampleField,
  type CreekField,
  type CreekSegment,
} from './tidalCreeks'

/**
 * 潮汐滩涂的地形：一个高度场函数（翡翠孤峰、黑沙岸同一套路）。
 *
 * 坐标：`+x` 东、`+z` 南，默认镜头从南边看过来。岸线大致沿 x 方向，从北往南依次是：
 *
 * ```
 *   高地     z < dikeZ(x)            GROUND_Y = 3，可建造
 *   海堤坡   s ∈ [0, 4]              块石护坡，3 → 1.75
 *   盐沼     s ∈ [4, marshEnd]       1.75 → 1.35，碱蓬与芦苇
 *   小陡坎   盐沼外缘                 落 0.22（真实滩涂都有这道坎）
 *   主泥滩   u ∈ [0, 1]              1.12 → -0.72，坡度约 1.5%，潮沟网
 *   沙脊     u ≈ 0.7 / 0.86           平行岸线的几道浅沙脊
 *   外海     u > 1                    -6 → -12
 * ```
 *
 * `s` 是岸线坐标（离海堤顶多远，往海里增大），`u` 是泥滩上的归一化位置。
 * 设计见 `docs/design/specs/潮汐滩涂-场景设计.md` §2。
 */

/** 可建地面高度：比最高潮位高 1.8。 */
export const GROUND_Y = 3

/**
 * 潮位：一天两涨两落，9 点、21 点高潮，3 点、15 点低潮。
 *
 * 2026-12-01 用户验收：第一版把低潮放在 6 点和 18 点，可本项目的昼夜是
 * `daylight = sin((h − 5) / 14 · π)`，6 点、18 点的日照只有 0.22，整个画面像天没亮。
 * 招牌（退潮后的潮沟与湿泥倒影）必须落在日照足的时段，所以低潮挪到 15 点（日照 0.78，
 * 午后偏暖），上午 9 点满潮、整片水面。
 */
export const HIGH_TIDE_HOUR = 9
export const TIDE = { mean: 0.25, amplitude: 0.95 } as const
export const HIGH_TIDE = TIDE.mean + TIDE.amplitude
export const LOW_TIDE = TIDE.mean - TIDE.amplitude

/** 潮相（0..2π）：0 = 高潮，π = 低潮。 */
export function tidePhase(dayFraction: number): number {
  const t = 4 * Math.PI * (dayFraction - HIGH_TIDE_HOUR / 24)
  return ((t % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
}

export function tideLevel(dayFraction: number): number {
  return TIDE.mean + TIDE.amplitude * Math.cos(tidePhase(dayFraction))
}

/** 潮位对 dayFraction 的变化率（米 / 一整天）。负值 = 正在退潮。 */
export function tideRate(dayFraction: number): number {
  return -TIDE.amplitude * 4 * Math.PI * Math.sin(tidePhase(dayFraction))
}

const REVETMENT = 4
const MARSH_TOP = 1.75
const MARSH_LOW = 1.35
/** 盐沼外缘小陡坎的落差与宽度。 */
const LIP_DROP = 0.22
const LIP_WIDTH = 1.3
export const MUD_TOP = MARSH_LOW - LIP_DROP + 0.01
export const MUD_BOTTOM = -0.72

/** 海堤顶的 z：两档低频起伏，岸线不是一条直线。 */
export function dikeZ(x: number): number {
  return -70 + 7 * Math.sin(x * 0.017 + 0.6) + 3.5 * Math.sin(x * 0.043 - 1.2) + bayBend(x)
}

/**
 * 海湾两臂：格网以外（|x| > 176），海岸线往海里弯，两端收成两道起小山的岬角。
 *
 * 2026-12-01 用户验收：第一版岸线一直往东西两边直伸出去，镜头一拉远两端是没有潮沟、
 * 没有布景的空白泥滩，再被雾吃掉，读成"没渲染完"。真实的滩涂多半在海湾里——两端的陆地
 * 包过来，画面自然收口。格网以内不受影响（可建区不变）。
 */
export function bayBend(x: number): number {
  const t = smoothstep(Math.abs(x), 168, 262)
  return 190 * t * t
}

/**
 * 缓丘起伏：三道斜向的低频正弦叠加，约 -1..1。
 *
 * 不用 `wobble`：它里面有一项 `x · 0.2` 的固定高频，在大尺度的丘陵上会拉出一道道
 * 平行的竖条纹（第一版岬角小山就是这样，读成搓衣板）。
 */
export function rollingHills(x: number, z: number): number {
  return (
    0.5 * Math.sin(x * 0.021 + z * 0.013) +
    0.3 * Math.sin(x * 0.047 - z * 0.031 + 1.7) +
    0.2 * Math.sin(-x * 0.011 + z * 0.053 + 0.4)
  )
}

/** 岬角上的小山（只在格网以外）。 */
export function headlandHill(x: number, z: number): number {
  const t = smoothstep(Math.abs(x), 192, 262)
  if (t <= 0) return 0
  return t * (7 + 4 * rollingHills(x, z) + 1.2 * rollingHills(z * 1.7, x * 1.7))
}

/** 岸线坐标：离海堤顶多远（往海里为正）。 */
export function shoreAt(x: number, z: number): number {
  return z - dikeZ(x)
}

/** 盐沼外缘的岸线坐标。 */
export function marshEnd(x: number): number {
  return REVETMENT + 24 + 7 * Math.sin(x * 0.026 + 2) + 3 * Math.sin(x * 0.071)
}

/** 泥滩的进深（从盐沼外缘到低潮线）。 */
export function flatLength(x: number): number {
  return 116 + 10 * Math.sin(x * 0.02 + 0.4)
}

/** 泥滩上的归一化位置：0 在盐沼外缘，1 在低潮线。 */
export function flatU(x: number, z: number): number {
  return (shoreAt(x, z) - marshEnd(x)) / flatLength(x)
}

/** 礁石小岛：岛顶永远高于高潮位，脚下一圈潮池礁石。 */
export const ISLET = { x: 70, z: 50, radius: 10.5, top: GROUND_Y, shelf: 15 } as const

/**
 * 小岛上的灯塔（塔基半径 1.85）。放在地形模块里，是因为它占的格子要从岛顶可建地里扣掉。
 */
export const LIGHTHOUSE = { x: ISLET.x + 2, z: ISLET.z + 5, radius: 1.85 } as const

/**
 * 岛顶可建地（T7 小火车上岛）：岛顶压平在 `GROUND_Y`，和高地一样高、一样平
 * （`groundSurfaceY` 契约），格子离岛顶边缘至少 1.2、离中心不超过 9.6
 * （外圈那一环大礁石从 12 起），再扣掉灯塔。
 */
export function isletBuildable(worldX: number, worldZ: number): boolean {
  const half = TIDAL_GRID.cellSize / 2
  for (const dx of [-half, half])
    for (const dz of [-half, half]) {
      const x = worldX + dx,
        z = worldZ + dz
      if (Math.hypot(x - ISLET.x, z - ISLET.z) > 9.6) return false
      if (isletShapedDistance(x, z) > ISLET.radius - 1.2) return false
    }
  // 灯塔：格子方块和塔基圆（外加 0.4 留白）不相交。
  const nx = Math.max(Math.abs(worldX - LIGHTHOUSE.x) - half, 0),
    nz = Math.max(Math.abs(worldZ - LIGHTHOUSE.z) - half, 0)
  return Math.hypot(nx, nz) > LIGHTHOUSE.radius + 0.4
}

/**
 * 上岛小火车的线路（T7）：一条正南北的直线栈桥，x = 71（第 123 列格子中心），从海堤后的
 * 草地一直架到岛顶。林带树木、芦苇、竹桩都给它让出一条走廊。
 */
export const TRAM_X = 71

/** 是不是在小火车栈桥的走廊里（林带到岛脚之间、离线路中心 3 以内）。 */
export function inTramCorridor(x: number, z: number): boolean {
  return Math.abs(x - TRAM_X) < 3 && z > dikeZ(TRAM_X) - 14 && z < ISLET.z
}

/** 按岛的不规则轮廓归一化的离心距离（岛顶平台是 `< ISLET.radius`）。 */
function isletShapedDistance(x: number, z: number): number {
  const angle = Math.atan2(z - ISLET.z, x - ISLET.x)
  // 岛不是正圆：两档方位起伏。
  const shape = 1 + 0.16 * Math.sin(angle * 3 + 0.7) + 0.08 * Math.sin(angle * 5 - 1.1)
  return Math.hypot(x - ISLET.x, z - ISLET.z) / shape
}

/** 泥滩上的低频起伏（正 = 鼓、负 = 洼）。洼处退潮后存一汪水。 */
export function flatUndulation(x: number, z: number): number {
  return 0.1 * wobble(x + 13, z - 7, 0.045) + 0.05 * wobble(x - 31, z + 19, 0.13)
}

/**
 * 沙脊：泥滩外缘几道平行岸线的浅沙脊，退潮后露出沙纹。沿岸方向一段有一段无，
 * 不是两道连续的长堤。返回抬高量（0..0.4）。
 */
export function sandRidge(x: number, z: number): number {
  const u = flatU(x, z)
  if (u < 0.55 || u > 1.08) return 0
  const along = 0.5 + 0.5 * Math.sin(x * 0.021 + 1.1) * Math.cos(x * 0.009 - 0.3)
  const bend = 0.025 * wobble(x, z, 0.03)
  const ridgeA = Math.exp(-(((u - 0.72 + bend) / 0.035) ** 2)) * smoothstep(along, 0.25, 0.6)
  const ridgeB =
    Math.exp(-(((u - 0.88 - bend) / 0.028) ** 2)) * smoothstep(1 - along, 0.2, 0.55) * 0.85
  return 0.42 * Math.max(ridgeA, ridgeB)
}

/** 小岛的高度（没有岛的地方返回 -∞）。 */
export function isletHeight(x: number, z: number): number {
  const d = isletShapedDistance(x, z)
  if (d > ISLET.shelf + 2) return -Infinity
  // 岛身：顶部一块平台（正好在 GROUND_Y，可建），四周陡下到礁石台。
  const body =
    d < ISLET.radius ? ISLET.top : ISLET.top * (1 - smoothstep(d, ISLET.radius, ISLET.radius + 3.2))
  // 礁石台：岛脚一圈低矮礁石，高度 0.2～0.7，夹着潮池。
  const shelf =
    (0.45 + 0.25 * wobble(x * 1.7, z * 1.7, 0.5)) *
    (1 - smoothstep(d, ISLET.shelf - 4, ISLET.shelf + 1))
  return Math.max(body, shelf)
}

/** 不含潮沟、不含小岛的基础地形。 */
export function baseHeight(x: number, z: number): number {
  const s = shoreAt(x, z)
  if (s <= 0) {
    // 高地：可建区是平的。地图外很远的北边起几道缓丘，给地平线一个轮廓。
    const far = smoothstep(-z, 200, 330)
    // 小山贴着岸线收一点：离岸 6 单位以内压回地面高度，岸坡（护坡）还是同一道。
    const hill = headlandHill(x, z) * smoothstep(-s, 2, 14)
    return GROUND_Y + Math.max(far * (5 + 3 * rollingHills(x * 0.6, z * 0.6)), hill)
  }
  if (s < REVETMENT) {
    // 块石护坡：上缘略凸（堤顶的肩），下缘略凹落进盐沼。
    const t = s / REVETMENT
    return GROUND_Y + (MARSH_TOP - GROUND_Y) * (t * t * (3 - 2 * t))
  }
  const mEnd = marshEnd(x)
  if (s < mEnd) {
    const t = (s - REVETMENT) / (mEnd - REVETMENT)
    // 盐沼：微微向海倾斜，加小土墩（碱蓬丛下的泥是鼓的）。
    const hummock = 0.05 * wobble(x * 2.1, z * 2.1, 0.35) + 0.03 * wobble(x, z, 0.9)
    const marsh = MARSH_TOP + (MARSH_LOW - MARSH_TOP) * t + hummock * smoothstep(t, 0.05, 0.3)
    // 小陡坎：最外侧 LIP_WIDTH 里落下去。
    const lip = smoothstep(s, mEnd - LIP_WIDTH, mEnd) * LIP_DROP
    return marsh - lip
  }
  const u = (s - mEnd) / flatLength(x)
  const undulation = flatUndulation(x, z) * smoothstep(u, 0.02, 0.12)
  if (u <= 1) {
    // 上段略陡、下段略缓：靠岸的泥滩晒得久，外段长时间是一层薄水。
    const t = u ** 0.92
    return MUD_TOP + (MUD_BOTTOM - MUD_TOP) * t + undulation + sandRidge(x, z)
  }
  const sea = MUD_BOTTOM - 5.2 * smoothstep(u, 1, 1.3) - 6.5 * smoothstep(u, 1.3, 2.1)
  return sea + undulation * (1 - smoothstep(u, 1, 1.15)) + sandRidge(x, z)
}

/** 潮沟只刻在盐沼和泥滩上，离海堤脚至少这么远。 */
const CREEK_STOP_SHORE = REVETMENT + 2.5

/** 入海口：沿泥滩外缘撒开，避开小岛正前方。 */
function creekMouths(): { x: number; z: number; width: number }[] {
  const xs = [-150, -104, -58, -12, 30, 108, 152]
  const widths = [6.2, 7.4, 5.6, 8.2, 6.4, 7.0, 5.4]
  return xs.map((x, i) => {
    const s = marshEnd(x) + flatLength(x) * 1.04
    return { x, z: dikeZ(x) + s, width: widths[i]! }
  })
}

export const CREEK_AREA = { minX: -176, maxX: 176, minZ: -96, maxZ: 128, cell: 0.5 } as const

let cached: { segments: CreekSegment[]; field: CreekField } | null = null

/** 潮沟网（首次调用时生成并缓存）。 */
export function tidalCreeks(): { segments: CreekSegment[]; field: CreekField } {
  if (cached) return cached
  const segments = growCreekNetwork({
    seed: 20261201,
    mouths: creekMouths(),
    stopShore: CREEK_STOP_SHORE,
    shoreAt,
    marshShore: marshEnd,
    obstacles: [{ x: ISLET.x, z: ISLET.z, radius: ISLET.shelf }],
    bounds: { minX: CREEK_AREA.minX + 4, maxX: CREEK_AREA.maxX - 4 },
  })
  cached = { segments, field: bakeCreekField(segments, CREEK_AREA) }
  return cached
}

/** 潮沟在这一点挖多深（米）。 */
export function creekCarve(x: number, z: number): number {
  const { field } = tidalCreeks()
  const carve = sampleField(field, field.carve, x, z)
  if (carve <= 0) return 0
  // 海堤脚下逐渐收起（不在护坡上刻沟）。
  return carve * smoothstep(shoreAt(x, z), REVETMENT + 0.5, CREEK_STOP_SHORE + 1)
}

/** 世界高度。 */
export function tidalHeight(x: number, z: number): number {
  const base = baseHeight(x, z) - creekCarve(x, z)
  const islet = isletHeight(x, z)
  return Math.max(base, islet)
}

/** 地表分区权重：高地、海堤、盐沼、泥、沙、礁石——给顶点色和着色器用。 */
export interface ZoneWeights {
  upland: number
  revetment: number
  marsh: number
  mud: number
  sand: number
  rock: number
}

export function zoneWeights(x: number, z: number): ZoneWeights {
  const s = shoreAt(x, z)
  const mEnd = marshEnd(x)
  const upland = 1 - smoothstep(s, -0.4, 0.6)
  const revetment = smoothstep(s, -0.2, 0.8) * (1 - smoothstep(s, REVETMENT - 0.6, REVETMENT + 0.6))
  // 盐沼的外缘不是一条线：碱蓬一丛丛往泥滩上伸。
  const marshEdge = mEnd - 1.2 + 2.2 * wobble(x * 1.3, z, 0.21) + 1.2 * wobble(x, z * 1.7, 0.6)
  const marsh =
    smoothstep(s, REVETMENT - 0.4, REVETMENT + 1) *
    (1 - smoothstep(s, marshEdge - 0.6, marshEdge + 0.6))
  const ridge = sandRidge(x, z)
  const sand = Math.min(1, smoothstep(ridge, 0.04, 0.16) + smoothstep(flatU(x, z), 1.0, 1.08))
  const islet = isletHeight(x, z)
  const rock = islet > -Infinity ? smoothstep(islet - baseHeight(x, z), 0.05, 0.3) : 0
  const flat = Math.max(0, 1 - upland - revetment - marsh)
  const mud = flat * (1 - sand) * (1 - rock)
  // 岛顶平台（小火车上岛以后可建）铺草，和高地同一种地面；只有平台外沿和岛身是礁石。
  const top =
    islet > -Infinity
      ? 1 - smoothstep(isletShapedDistance(x, z), ISLET.radius - 1.6, ISLET.radius - 0.3)
      : 0
  return {
    upland: Math.max(upland, top),
    revetment,
    marsh: marsh * (1 - rock),
    mud: mud * (1 - top),
    sand: flat * sand * (1 - rock) * (1 - top),
    rock: rock * (1 - top),
  }
}

export const TIDAL_GRID = {
  width: 176,
  height: 176,
  cellSize: 2,
  originWorldX: -176,
  originWorldZ: -176,
  buildableRadius: 300,
}

export function cellCentre(x: number, y: number): [number, number] {
  return [
    TIDAL_GRID.originWorldX + (x + 0.5) * TIDAL_GRID.cellSize,
    TIDAL_GRID.originWorldZ + (y + 0.5) * TIDAL_GRID.cellSize,
  ]
}

/** 整格四角都在 `GROUND_Y` 上才可建；全在低潮线以下记为水。 */
export function tidalTerrainAt(worldX: number, worldZ: number): CellTerrain {
  if (Math.hypot(worldX - ISLET.x, worldZ - ISLET.z) < ISLET.shelf + 3)
    return isletBuildable(worldX, worldZ)
      ? 'buildable'
      : tidalHeight(worldX, worldZ) <= LOW_TIDE - 0.15
        ? 'water'
        : 'background'
  const half = TIDAL_GRID.cellSize / 2
  let lowest = Infinity,
    highest = -Infinity
  for (const dx of [-half, 0, half])
    for (const dz of [-half, 0, half]) {
      const h = tidalHeight(worldX + dx, worldZ + dz)
      lowest = Math.min(lowest, h)
      highest = Math.max(highest, h)
    }
  if (highest <= LOW_TIDE - 0.15) return 'water'
  if (lowest < GROUND_Y - 0.01 || highest > GROUND_Y + 0.01) return 'background'
  return 'buildable'
}

export function tidalTerrainOverrides(): CellTerrainOverride[] {
  const result: CellTerrainOverride[] = []
  for (let y = 0; y < TIDAL_GRID.height; y++)
    for (let x = 0; x < TIDAL_GRID.width; x++) {
      const terrain = tidalTerrainAt(...cellCentre(x, y))
      if (terrain !== 'buildable') result.push({ coordinate: { x, y }, terrain })
    }
  return result
}
