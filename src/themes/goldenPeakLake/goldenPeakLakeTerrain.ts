import * as THREE from 'three'
import {
  MASSIF_SURFACE,
  HORN_SURFACE,
  MOUNTAIN_APEX,
  MASSIF_FALL_BEARING,
} from './goldenPeakMountainShape'
import type { CellTerrain, CellTerrainOverride } from '../../domain/world/MapGrid'
import {
  BRIDGE_EAST_INDEX,
  EAST_PORTAL_INDEX,
  RAIL_ROUTE,
  RAIL_Y,
  STATION_INDEX,
  TUNNELS,
} from '../../data/alpineTransit'

/**
 * Shared terrain truth. The two mountains query their authored triangle surfaces;
 * the valley, settlement, rail cutting and water basin remain heightfield landforms.
 * +z faces south, toward the opening camera. Rendering uses the same mountain
 * triangles and hides their regular-grid underlay, rather than adding decorative shells.
 */

/** 可建谷底高度。 */
export const GROUND_Y = 2
/** 湖面与河面（主题 `waterLevel`）。 */
export const LAKE_Y = 0.8
export { RAIL_Y }

const smooth = THREE.MathUtils.smoothstep
const lerp = THREE.MathUtils.lerp

// ─── Art-directed mountains: render mesh and height queries share these surfaces ───
export const DOME = { x: -62, z: -112, rx: 77, rz: 69 } as const
/** 瀑布方位：从镜头看在西隧道口左边约 13 单位，和出洞的桥互不相干。 */
export const FALL_BEARING = MASSIF_FALL_BEARING
export const PORTAL_BEARING = 1.02
export const massifRelief = MASSIF_SURFACE.height
export const hornRelief = HORN_SURFACE.height
export const DOME_SUMMIT = { x: -66, z: -107, h: MASSIF_SURFACE.height(-66, -107) }
export const HORN = { x: MOUNTAIN_APEX.x, z: MOUNTAIN_APEX.z, tip: MOUNTAIN_APEX.h }
export const HORN_SHOULDER = { x: 59, z: -126, height: HORN_SURFACE.height(59, -126) }
/** The lower buttresses now belong to the connected horn mesh, not a separate circular cone. */
export function apronRelief(): number {
  return 0
}

// ─── 湖、河 ─────────────────────────────────────────────────────────────────────

/**
 * 湖：画面的主角。从巨墙脚下一直铺到小镇的临水台地（概念图 01/04），北端湖湾伸到瀑布脚下、
 * 拱桥下——墙脚直接落进水里，小镇的第一级台地就是湖岸。
 */
export const LAKE = { x: -14, z: -42, rx: 64, rz: 30, rotation: 0.08, depth: 3.8 } as const
export const LAKE_LOBE = { x: -26, z: -64, radius: 17 } as const

/** 峡谷溪：从两山之间流出，进湖北端。瀑布直落进湖，不另画河。 */
export const RIVERS: readonly (readonly [number, number][])[] = [
  [
    [10, -160],
    [10, -128],
    [8, -100],
    [4, -78],
    [-2, -64],
  ],
]
const RIVER_HALF_WIDTH = 2.4

// ─── 湖东岸台地小镇 ─────────────────────────────────────────────────────────────

/**
 * 湖东岸的小镇：贴着湖面的几级**低**台地（每级一两步高，台坎是草坡加一道矮石墙），后面一段
 * 缓草坡上到车站台（轨面高）。`up` 是上坡方向；`levels` 是每一级台坎起点的上坡距离、台面
 * 高出谷底多少、台坎（草坡）有多宽。
 *
 * 上一版是四级等高的方墩，台与台之间是一单位宽的竖墙，镇子东缘一面 12 高的直壁——"陡生
 * 陡降"。现在住宅区只比湖面高一点，车站在后面的坡上；镇子外缘用宽缓坡落回草甸（见
 * `villageEnvelope`），不再是一块台子。
 */
export const VILLAGE = {
  origin: [26, -26] as const,
  // 主要朝北抬（朝车站与尖峰）：一排排房子正对默认镜头。
  up: [0.25, -0.968] as const,
  levels: [
    { u: 10, h: 1.3, bank: 2.4 },
    { u: 19.5, h: 2.8, bank: 2.4 },
    { u: 28.5, h: 4.4, bank: 2.4 },
    { u: 30.5, h: RAIL_Y - GROUND_Y, bank: 7.5 },
  ],
  minX: 22,
  maxX: 84,
  minZ: -90,
  maxZ: -22,
} as const

/** 点在小镇里的（上坡距离 u，横向距离 v）。 */
export function villageCoords(x: number, z: number): { u: number; v: number } {
  const dx = x - VILLAGE.origin[0],
    dz = z - VILLAGE.origin[1]
  return {
    u: dx * VILLAGE.up[0] + dz * VILLAGE.up[1],
    v: dx * -VILLAGE.up[1] + dz * VILLAGE.up[0],
  }
}

/**
 * 到小镇边界的有符号距离（镇内为负）：圆角矩形（转角半径 14）+ 两档低频起伏。
 * 两条轴各自 smoothstep 再相乘得到的是一个直角矩形——镇子外缘、车站台地的转角都是 90°
 * 的硬拐，读成"推土机推出来的平台"，不像山里就地取材整出来的地。
 */
function villageDistance(x: number, z: number): { d: number; qx: number; qz: number } {
  const R = 14
  const cx = (VILLAGE.minX + VILLAGE.maxX) / 2,
    cz = (VILLAGE.minZ + VILLAGE.maxZ) / 2
  const hx = (VILLAGE.maxX - VILLAGE.minX) / 2 - R,
    hz = (VILLAGE.maxZ - VILLAGE.minZ) / 2 - R
  const qx = Math.abs(x - cx) - hx,
    qz = Math.abs(z - cz) - hz
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qz, 0))
  const inside = Math.min(Math.max(qx, qz), 0)
  const wobble = 2.2 * Math.sin(x * 0.09 + z * 0.05 + 0.4) + 1.3 * Math.sin(z * 0.13 - x * 0.07)
  return {
    d: outside + inside - R + wobble,
    qx: Math.max(qx, 0) * Math.sign(x - cx),
    qz: Math.max(qz, 0) * Math.sign(z - cz),
  }
}

/** 小镇范围（0～1，边上 6 单位软边）：房子、挡墙、"不可建"都按它。 */
export function villageMask(x: number, z: number): number {
  return 1 - smooth(villageDistance(x, z).d, -6, 0)
}

/**
 * 小镇所在山坡的包络：镇子范围内为 1，往外按方位各自缓缓落回谷底——东面是一面 22 单位宽的
 * 草坡（接尖峰山裙），南面 10，临湖的西面 6，北面贴着山；转角处在两者之间平滑过渡。
 */
function villageEnvelope(x: number, z: number): number {
  const { d, qx, qz } = villageDistance(x, z)
  if (d <= 0) return 1
  const ax = Math.abs(qx),
    az = Math.abs(qz)
  const fx = qx > 0 ? 22 : 6,
    fz = qz > 0 ? 10 : 12
  const falloff = ax + az > 0 ? (ax * fx + az * fz) / (ax + az) : Math.min(fx, fz)
  return 1 - smooth(d, 0, falloff)
}

/** 某一级台坎的下沿：两档频率起伏，上下两级各走各的，不是一组平行线。 */
export function villageTerraceEdge(level: number, v: number): number {
  // 车站台那一级起伏收小：站房要坐在平的台面上。
  const amp = level === VILLAGE.levels.length - 1 ? 0.35 : 1
  return (
    VILLAGE.levels[level]!.u +
    amp * (1.5 * Math.sin(v * 0.11 + level * 1.9) + 0.7 * Math.sin(v * 0.29 + level * 0.7))
  )
}

/** 小镇台地（相对谷底）：台坎是 smoothstep 草坡；镇外沿包络缓缓落回去。 */
export function villageRelief(x: number, z: number): number {
  const envelope = villageEnvelope(x, z)
  if (envelope <= 0) return 0
  // 镇外：取镇子边上最近一点的台地高度，再按包络往下落。
  const cx = THREE.MathUtils.clamp(x, VILLAGE.minX, VILLAGE.maxX),
    cz = THREE.MathUtils.clamp(z, VILLAGE.minZ, VILLAGE.maxZ)
  const { u, v } = villageCoords(cx, cz)
  let h = 0,
    previous = 0
  VILLAGE.levels.forEach((level, i) => {
    const edge = villageTerraceEdge(i, v)
    h += (level.h - previous) * smooth(u, edge, edge + level.bank)
    previous = level.h
  })
  return h * envelope
}

// ─── 铁路：路堤与东隧道口的路堑 ─────────────────────────────────────────────────

/**
 * 铁路路堤（相对谷底）：拱桥东头到东隧道口，顶宽 ±2.4 与轨面齐平。小镇里两侧是挡土墙
 * （1.4 单位就落下去），镇外两侧 7 单位缓坡。
 */
export function railbedRelief(x: number, z: number): number {
  if (x < -10 || x > 100 || z > -40 || z < -112) return 0
  let best = Infinity
  for (let i = BRIDGE_EAST_INDEX; i < Math.min(EAST_PORTAL_INDEX + 2, RAIL_ROUTE.length - 1); i++) {
    const a = RAIL_ROUTE[i]!,
      b = RAIL_ROUTE[i + 1]!
    best = Math.min(best, distanceToSegment(x, z, [a[0], a[2]], [b[0], b[2]]))
  }
  // 路堤两侧是宽窄变化的草坡（不是一道等宽的直棱）；镇里收窄，靠矮石墙挡着。
  const slope =
    lerp(14, 6, villageMask(x, z)) * (1 + 0.3 * Math.sin(x * 0.11 + z * 0.07) + 0.15 * Math.sin(z * 0.23))
  return (RAIL_Y - GROUND_Y) * (1 - smooth(best, 2.4, slope))
}

/** 东隧道口前的路堑：沿隧道轴线往外 `CUTTING_LENGTH`，底宽 ±2.4 与轨面齐平，两壁按 1:0.55 外张。 */
export const CUTTING_LENGTH = 14
export const CUTTING_HALF_WIDTH = 2.4
/** Both approach cuttings share the same cross section as the visible mountain cut. */
export function cuttingCeiling(x: number, z: number): number {
  let ceiling = Infinity
  for (const tunnel of TUNNELS) {
    const rx = x - tunnel.portal[0],
      rz = z - tunnel.portal[1]
    const along = rx * tunnel.inward[0] + rz * tunnel.inward[1]
    if (along > 0.5 || along < -CUTTING_LENGTH) continue
    const across = Math.abs(-rx * tunnel.inward[1] + rz * tunnel.inward[0])
    const fade = smooth(-along, CUTTING_LENGTH - 4, CUTTING_LENGTH)
    ceiling = Math.min(
      ceiling,
      RAIL_Y - 0.15 + Math.max(0, across - CUTTING_HALF_WIDTH) / 0.55 + fade * 40,
    )
  }
  return ceiling
}

// ─── 四周 ───────────────────────────────────────────────────────────────────────

/** 谷底草甸的外缘：一个带起伏的椭圆，外面是森林坡。 */
export const VALLEY = { x: 0, z: 30, rx: 135, rz: 130 } as const

function gorgeCorridor(x: number, z: number): number {
  if (z > -70) return 0
  const centre = 10 + (z + 100) * 0.03
  const halfWidth = lerp(12, 6, smooth(z, -90, -160))
  return (1 - smooth(Math.abs(x - centre), halfWidth * 0.5, halfWidth)) * (1 - smooth(-z, 150, 178))
}

function valleyEdge(x: number, z: number): number {
  const u = (x - VALLEY.x) / VALLEY.rx,
    v = (z - VALLEY.z) / VALLEY.rz
  const a = Math.atan2(v, u)
  const wobble =
    1 + 0.1 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 5 - 0.7) + 0.04 * Math.sin(a * 7 + 2)
  return Math.hypot(u, v) / wobble
}

/** 谷底四周的森林坡（相对谷底）。 */
export function rimRelief(x: number, z: number): number {
  const hills = 1 + 0.2 * Math.sin(x * 0.021 + 1.3) * Math.sin(z * 0.027 - 0.4)
  const around = 20 * Math.pow(smooth(valleyEdge(x, z), 1.0, 1.6), 1.2)
  const north = 12 * smooth(-z, 145, 240)
  const gorgeBed = Math.max(0, -z - 80) * 0.14
  const rim = Math.max(around, north) * hills
  return lerp(rim, Math.min(rim, gorgeBed), gorgeCorridor(x, z))
}

/**
 * 远山：北面与东西两侧外圈一道蓝灰色的山脊，不长树（概念图里两座主峰后面那一层远山）。
 * 正交镜头没有透视，远山不会自己变小变淡——靠颜色（偏蓝、偏灰）读成远处。南面（镜头这边）
 * 没有，免得挡住前景。
 */
export const RIDGE = {
  cx: 0,
  cz: -30,
  squash: 0.9,
  rise: [150, 192] as const,
  crest: 192,
  fall: 240,
} as const

function ridgeCoords(x: number, z: number) {
  const dx = x * RIDGE.squash,
    dz = z - RIDGE.cz
  const d = Math.hypot(dx, dz)
  return { d, theta: Math.atan2(dz, dx), north: d > 0 ? -dz / d : 0 }
}

/** 远山（相对谷底）。 */
export function ridgeRelief(x: number, z: number): number {
  const { d, theta, north } = ridgeCoords(x, z)
  if (d < RIDGE.rise[0]) return 0
  const weight = smooth(north, -0.55, -0.05)
  if (weight <= 0) return 0
  // 一串山峰：几档频率的三角波叠出峰与鞍部，再过一道 smoothstep——峰顶与鞍部都收圆
  // （纯三角波是锯齿，|sin| 叠出来是一排圆包像云）。
  const tri = (v: number) => {
    const t = 1 - 2 * Math.abs(v - Math.floor(v) - 0.5)
    return t * t * (3 - 2 * t)
  }
  const peaks =
    13 +
    15 * Math.pow(tri(theta * 1.6 + 0.13), 1.4) +
    9 * Math.pow(tri(theta * 3.3 + 0.41), 1.8) +
    4 * tri(theta * 7.1 + 0.2)
  const rise = smooth(d, RIDGE.rise[0], RIDGE.rise[1])
  return peaks * rise * weight
}

/**
 * 远山外面整片落下去：全景与环绕镜头越过山脊看到的是天空，不是一张铺到天边的林毯。
 * 返回地面高度的上限（谷里返回 Infinity）。
 */
export function horizonCeiling(x: number, z: number): number {
  const { d } = ridgeCoords(x, z)
  if (d < RIDGE.crest) return Infinity
  return lerp(GROUND_Y + 60, -900, smooth(d, RIDGE.crest, RIDGE.fall + 120))
}

// ─── 合成 ───────────────────────────────────────────────────────────────────────

/**
 * 湖岸线：几档不同频率的起伏叠出湖湾与岬角（不是一个椭圆），南岸一道浅湾、西南一个小岬。
 */
function lakeQ(x: number, z: number): number {
  const dx = x - LAKE.x,
    dz = z - LAKE.z
  const c = Math.cos(LAKE.rotation),
    s = Math.sin(LAKE.rotation)
  const u = (dx * c + dz * s) / LAKE.rx,
    v = (-dx * s + dz * c) / LAKE.rz
  const a = Math.atan2(v, u)
  const wobble =
    1 +
    0.08 * Math.sin(a * 2 + 0.4) +
    0.06 * Math.sin(a * 3 + 0.7) +
    0.04 * Math.sin(a * 5 - 1.1) +
    0.02 * Math.sin(a * 9 + 0.3)
  const main = Math.hypot(u, v) / wobble
  const lobe = Math.hypot(x - LAKE_LOBE.x, z - LAKE_LOBE.z) / LAKE_LOBE.radius
  return Math.min(main, lobe)
}

function distanceToSegment(
  px: number,
  pz: number,
  a: readonly [number, number],
  b: readonly [number, number],
) {
  const ex = b[0] - a[0],
    ez = b[1] - a[1]
  const t = THREE.MathUtils.clamp(((px - a[0]) * ex + (pz - a[1]) * ez) / (ex * ex + ez * ez), 0, 1)
  return Math.hypot(px - a[0] - ex * t, pz - a[1] - ez * t)
}

export function riverDistance(x: number, z: number): number {
  let best = Infinity
  for (const river of RIVERS)
    for (let i = 0; i < river.length - 1; i++)
      best = Math.min(best, distanceToSegment(x, z, river[i]!, river[i + 1]!))
  return best
}

/** 各地貌件的隆起（相对谷底，未挖湖、河、路堑）。山裙与四周林坡在小镇里让开。 */
export function reliefParts(x: number, z: number) {
  const village = villageMask(x, z)
  return {
    massif: massifRelief(x, z),
    horn: hornRelief(x, z),
    apron: apronRelief() * (1 - village),
    village: villageRelief(x, z),
    railbed: railbedRelief(x, z),
    rim: rimRelief(x, z) * (1 - village),
    ridge: ridgeRelief(x, z),
  }
}

export function reliefAt(x: number, z: number): number {
  const p = reliefParts(x, z)
  return Math.max(p.massif, p.horn, p.apron, p.village, p.railbed, p.rim, p.ridge)
}

/** 任意点的地面高度。 */
export function goldenPeakHeight(x: number, z: number): number {
  const parts = reliefParts(x, z)
  const relief = Math.max(
    parts.massif,
    parts.horn,
    parts.apron,
    parts.village,
    parts.railbed,
    parts.rim,
    parts.ridge,
  )
  let h = Math.min(GROUND_Y + relief, cuttingCeiling(x, z), horizonCeiling(x, z))
  // 湖：圆顶山、小镇台地优先——湖湾挖到山脚为止，不挖进岩面与台地。
  const q = lakeQ(x, z)
  const keep = Math.max(
    smooth(parts.massif, 1.2, 3.5),
    smooth(parts.village, 0.05, 0.6),
    smooth(parts.railbed, 0.5, 3),
  )
  if (q < 1.14 && keep < 1) {
    const bed = LAKE_Y - LAKE.depth * smooth(1 - q, 0, 0.45) - 0.35
    const shore = lerp(bed, h, smooth(q, 0.98, 1.14))
    h = lerp(Math.min(h, shore), h, keep)
  }
  const dr = riverDistance(x, z)
  if (dr < RIVER_HALF_WIDTH + 3 && keep < 1) {
    const depth = relief > 1.5 ? 1.6 : h - (LAKE_Y - 0.5)
    const edge = smooth(dr, RIVER_HALF_WIDTH - 0.8, RIVER_HALF_WIDTH + 3)
    h = Math.min(h, h - depth * (1 - edge) * (1 - keep))
  }
  return h
}

export const GOLDEN_PEAK_GRID = {
  width: 176,
  height: 176,
  cellSize: 2,
  originWorldX: -176,
  originWorldZ: -176,
  buildableRadius: 300,
}

export function cellCentre(x: number, y: number): [number, number] {
  return [
    GOLDEN_PEAK_GRID.originWorldX + (x + 0.5) * GOLDEN_PEAK_GRID.cellSize,
    GOLDEN_PEAK_GRID.originWorldZ + (y + 0.5) * GOLDEN_PEAK_GRID.cellSize,
  ]
}

/** 小镇（含车站台）不可建。 */
export function inTown(x: number, z: number): boolean {
  return villageMask(x, z) > 0.02 || lakeshoreMask(x, z) > 0.02
}

/**
 * 散在山谷四周的小村落（Maiensäss）：林缘与山坡上的林间空地，各有两三栋木屋或仓房。
 * 草甸中间留给玩家；房子不再全挤在湖东岸。村落都在不可建的坡地上。
 */
export const HAMLETS = [
  { x: -128, z: 10, r: 16, houses: 3 },
  { x: -125, z: -55, r: 16, houses: 3 },
  { x: -140, z: -100, r: 14, houses: 2 },
  { x: 128, z: -10, r: 16, houses: 3 },
  { x: 120, z: -70, r: 15, houses: 3 },
  { x: 108, z: -98, r: 12, houses: 2 },
  { x: 62, z: 140, r: 16, houses: 3 },
  { x: -70, z: 136, r: 16, houses: 2 },
] as const

/** 村落空地（0～1）：林子在这里让开，地面是草甸色。 */
export function hamletClearing(x: number, z: number): number {
  let best = 0
  for (const h of HAMLETS) best = Math.max(best, 1 - smooth(Math.hypot(x - h.x, z - h.z), h.r * 0.75, h.r * 1.15))
  return best
}

/**
 * 湖岸房带（0～1）：湖东岸与南岸沙滩外面一圈 12～20 宽的平地，房子沿湖一字排开（哈尔施塔特、
 * 因特拉肯那样贴着水）。只在湖的东半边（x > -8），西边是巨墙与瀑布。不可建。
 */
export function lakeshoreMask(x: number, z: number): number {
  // 只在湖东南角（小镇脚下）留一小段，房子不再沿整条湖岸排满。
  if (x < 18 || z < -66 || z > 0) return 0
  const q = lakeQ(x, z)
  return (
    smooth(q, 1.12, 1.17) *
    (1 - smooth(q, 1.45, 1.52)) *
    smooth(x, 20, 26) *
    smooth(z, -64, -58)
  )
}

/** 地形分类由高度场推导：整格四角都在谷底高度上、且不在小镇里才可建。 */
export function goldenPeakTerrainAt(worldX: number, worldZ: number): CellTerrain {
  const half = GOLDEN_PEAK_GRID.cellSize / 2
  let lowest = Infinity,
    highest = -Infinity
  for (const dx of [-half, half])
    for (const dz of [-half, half]) {
      const h = goldenPeakHeight(worldX + dx, worldZ + dz)
      lowest = Math.min(lowest, h)
      highest = Math.max(highest, h)
    }
  if (highest <= LAKE_Y - 0.15) return 'water'
  if (lowest < GROUND_Y - 0.01 || highest > GROUND_Y + 0.01) return 'background'
  if (inTown(worldX, worldZ)) return 'background'
  return 'buildable'
}

export function goldenPeakTerrainOverrides(): CellTerrainOverride[] {
  const result: CellTerrainOverride[] = []
  for (let y = 0; y < GOLDEN_PEAK_GRID.height; y++)
    for (let x = 0; x < GOLDEN_PEAK_GRID.width; x++) {
      const terrain = goldenPeakTerrainAt(...cellCentre(x, y))
      if (terrain !== 'buildable') result.push({ coordinate: { x, y }, terrain })
    }
  return result
}

/** 可建格、陆地格（高于水面）与两者之比。 */
export function goldenPeakBuildableStats(): { buildable: number; land: number; ratio: number } {
  let buildable = 0,
    land = 0
  for (let y = 0; y < GOLDEN_PEAK_GRID.height; y++)
    for (let x = 0; x < GOLDEN_PEAK_GRID.width; x++) {
      const [wx, wz] = cellCentre(x, y)
      if (goldenPeakHeight(wx, wz) > LAKE_Y) land++
      if (goldenPeakTerrainAt(wx, wz) === 'buildable') buildable++
    }
  return { buildable, land, ratio: buildable / land }
}

/** 车站月台中心（列车停靠点）。 */
export const STATION_POINT = RAIL_ROUTE[STATION_INDEX]!

/**
 * 草甸上的土路（世界 xz 折线）：入口 → 湖南岸 → 小镇、入口 → 湖西南岸，外加一条沿湖东岸、
 * 南岸的湖滨步道（在房带靠水的一侧）。只是地面颜色，不占建造格；房子避开它。
 */
const MEADOW_PATHS: [number, number][][] = [
  // 南端入口一路往北，在湖南岸分岔：东去小镇，西去湖西南岸。
  [[1, 151], [-4, 120], [2, 90], [-2, 60], [4, 32], [10, 14], [20, -2], [28, -14]],
  [[4, 32], [-12, 22], [-30, 14], [-48, 2]],
]
export const MEADOW_PATH_SEGMENTS: [[number, number], [number, number]][] = MEADOW_PATHS.flatMap(
  (line) => line.slice(0, -1).map((a, i) => [a, line[i + 1]!] as [[number, number], [number, number]]),
)

/** 到最近一条土路的距离。 */
export function meadowPathDistance(x: number, z: number): number {
  let best = Infinity
  for (const [a, b] of MEADOW_PATH_SEGMENTS) best = Math.min(best, distanceToSegment(x, z, a, b))
  return best
}
