import * as THREE from 'three'
import type { CellTerrain, CellTerrainOverride } from '../../domain/world/MapGrid'
import { BRIDGE_EAST_INDEX, EAST_PORTAL_INDEX, RAIL_ROUTE, RAIL_Y, TUNNELS } from '../../data/alpineTransit'

/**
 * 金峰镜湖的地形（G0 灰模）：一个高度场函数，各地貌件取 `max` 叠在谷底上，湖和河再往下挖。
 *
 * 坐标约定同黑沙岸：`+z` 是南（默认镜头从南边看过来），`+x` 是东。
 *
 * ```
 *            北缘森林坡（BACK_RIDGE，挡住峡谷尽头）
 *   巨墙 MASSIF（左后，墙面朝南）   峡谷   SPUR 支脊 + 尖峰 HORN（右后）
 *   墙脚碎石坡 TALUS                  ↓ 溪
 *        湖 LAKE（中）            小镇（湖东岸，G0 只是占位块）
 *   谷底草甸 = 可建区（GROUND_Y），东西两侧、南缘是低矮森林坡 RIM
 * ```
 *
 * 巨墙的垂直面在 G0 仍由高度场出（1.5 单位采样，墙面 7 单位宽、50 多单位高）；
 * S1 会把墙面换成独立的扫掠网格，见 `docs/design/specs/金峰镜湖-场景设计.md` §4.1。
 */

/** 可建谷底高度。 */
export const GROUND_Y = 2
/** 湖面与河面（主题 `waterLevel`）。 */
export const LAKE_Y = 0.8

/** 巨墙：墙脚线、墙面水平进深、墙顶相对谷底的高度（东段最高，往西降）。 */
export const MASSIF = {
  west: -128,
  east: -2,
  /** 墙脚线中段往北凹进去的深度：平面上一道浅弧。 */
  recess: 5,
  footZ: -78,
  faceDepth: 7,
  crest: 62,
} as const

/**
 * 船首（酋长岩的 the Nose）：墙脚线在这里向南凸出一个尖角，把墙面分成两个斜对镜头的面——
 * 一面迎光一面背光，读成一整块山岩，而不是一张平铺的帘子。船首顶也是墙顶最高处。
 */
export const PROW = { x: -48, depth: 13, halfWidth: 55, lift: 6 } as const

/** 墙脚碎石坡：进深与高度。 */
export const TALUS = { depth: 16, height: 9 } as const

/**
 * 马特洪式尖峰：中心、峰顶相对谷底的高度、底半径、轴向（一条主棱正对镜头）、峰尖东偏量。
 * 四个棱面坡度各不相同（`faces`：东、西、南、北），西棱长而缓，肩部放索道中间站。
 */
export const HORN = {
  x: 84,
  z: -114,
  tip: 84,
  radius: 60,
  rotation: -0.12,
  bend: 4,
  faces: { east: 1.0, west: 0.9, south: 1.08, north: 0.95 },
} as const

/** 峡谷东壁：从尖峰脚伸到峡谷口的一道低矮森林支脊，拱桥东桥头架在它上面。 */
export const SPUR = { x: 26, zTop: -112, zMouth: -72, height: 12, halfWidth: 14 } as const

export { RAIL_Y }

/**
 * 车站台地：峡谷口东侧、小镇北边抬起的一块平台，顶面就是轨面。朝小镇（南）一侧是一道
 * 挡土墙，其余三面是缓坡并进支脊。代替 Codex 第一轮那座三层台阶的"金字塔"底座。
 */
export const STATION_TERRACE = { minX: 39, maxX: 57, minZ: -77, maxZ: -62 } as const

/** 谷底草甸的外缘：一个带起伏的椭圆，外面是森林坡。 */
export const VALLEY = { x: 0, z: 30, rx: 135, rz: 130 } as const

/** 湖：椭圆中心、两个半轴、旋转、深度。 */
export const LAKE = { x: -12, z: -40, rx: 34, rz: 16, rotation: 0.1, depth: 3.2 } as const

/** 河：两条，都流进湖。一条从瀑布潭下来，一条从峡谷里出来。 */
export const RIVERS: readonly (readonly [number, number][])[] = [
  [
    [-30, -74],
    [-29, -62],
    [-24, -52],
  ],
  [
    [10, -150],
    [9, -118],
    [8, -92],
    [6, -74],
    [0, -60],
    [-6, -52],
  ],
]
const RIVER_HALF_WIDTH = 2.6

/** 小镇占地（湖东岸）：G0 先挡成不可建，S4 再细化。 */
export const TOWN = { minX: 26, maxX: 72, minZ: -64, maxZ: -30 } as const

const smooth = THREE.MathUtils.smoothstep

/** 船首权重（0～1）：船首尖角处为 1，往两侧线性降到 0。 */
export function prowWeight(x: number): number {
  return Math.pow(Math.max(0, 1 - Math.abs(x - PROW.x) / PROW.halfWidth), 1.15)
}

export function massifFootZ(x: number): number {
  const u = (x - (MASSIF.west + MASSIF.east) / 2) / ((MASSIF.east - MASSIF.west) / 2)
  // 中段凹进去、船首凸出来，再加两档低频起伏：墙脚线不是一条完美的弧。
  return (
    MASSIF.footZ -
    MASSIF.recess * (1 - u * u) +
    PROW.depth * prowWeight(x) +
    2.2 * Math.sin(x * 0.11) +
    1.1 * Math.sin(x * 0.27 + 1)
  )
}

/** 墙顶高度（相对谷底）：东段最高，往西降到六成；墙顶有缓起伏，剪影不是一条直线。 */
export function massifCrest(x: number): number {
  const west = 0.45 + 0.55 * smooth(x, MASSIF.west, MASSIF.west + 85)
  return (
    MASSIF.crest * west + PROW.lift * prowWeight(x) + 2.5 * Math.sin(x * 0.045 + 0.6) + 1.2 * Math.sin(x * 0.13)
  )
}

/** 巨墙主体（相对谷底，≥ 0）：墙面 → 圆钝穹顶 → 向北缓降的森林背坡。是一座山，不是一张桌子。 */
export function massifRelief(x: number, z: number): number {
  const s = massifFootZ(x) - z
  if (s <= 0) return 0
  // 东端是一面朝峡谷的陡壁；西端整座山在 55 个单位里降下去，并进西侧森林坡。
  const ends = smooth(x, MASSIF.west - 50, MASSIF.west + 5) * (1 - smooth(x, MASSIF.east - 7, MASSIF.east))
  if (ends <= 0) return 0
  const crest = massifCrest(x)
  let h: number
  if (s < MASSIF.faceDepth) {
    // 墙面：几乎垂直，最上面两成收圆。
    const f = s / MASSIF.faceDepth
    h = crest * (f < 0.8 ? (f / 0.8) * 0.93 : 0.93 + 0.07 * Math.sin(((f - 0.8) / 0.2) * (Math.PI / 2)))
  } else {
    // 墙顶往后再隆起一个穹顶（高出墙沿 12），然后向北一路缓降。
    const back = s - MASSIF.faceDepth
    const top = crest + 12
    h =
      back < 40
        ? crest + 12 * Math.sin((back / 40) * (Math.PI / 2))
        : top * Math.exp(-Math.pow((back - 40) / 70, 1.4))
  }
  return h * ends
}

/** 墙脚碎石坡（相对谷底）：沿整段墙脚，向南放缓。 */
export function talusRelief(x: number, z: number): number {
  const s = massifFootZ(x) - z
  if (s < -TALUS.depth) return 0
  const along =
    smooth(x, MASSIF.west - 20, MASSIF.west + 10) * (1 - smooth(x, MASSIF.east - 4, MASSIF.east + 4))
  const t = THREE.MathUtils.clamp((s + TALUS.depth) / TALUS.depth, 0, 1)
  return TALUS.height * Math.pow(t, 1.7) * along
}

function hornPyramid(x: number, z: number): number {
  const dx0 = x - HORN.x,
    dz0 = z - HORN.z
  const near = 1 - smooth(Math.hypot(dx0, dz0), 0, HORN.radius * 0.45)
  // 峰尖越往上越往东偏：只挪中心，不挪山脚。
  const dx = dx0 - HORN.bend * near * near
  const c = Math.cos(HORN.rotation),
    sn = Math.sin(HORN.rotation)
  const u = dx * c - dz0 * sn,
    v = dx * sn + dz0 * c
  const fu = u > 0 ? HORN.faces.east : HORN.faces.west
  const fv = v > 0 ? HORN.faces.south : HORN.faces.north
  // p < 1 的范数：等高线是四角星形，棱面微凹、棱线锋利。
  const p = 0.8
  const d = Math.pow(Math.pow(Math.abs(u) * fu, p) + Math.pow(Math.abs(v) * fv, p), 1 / p)
  if (d >= HORN.radius) return 0
  return HORN.tip * Math.pow(1 - d / HORN.radius, 1.35)
}

/** 索道中间站所在的肩部：西棱约 55% 高处，平台半径 6。 */
export const HORN_SHOULDER = (() => {
  const x = HORN.x - 23.5,
    z = HORN.z + 2
  return { x, z, height: hornPyramid(x, z) }
})()

/** 尖峰（相对谷底）：四棱锥 + 西棱肩部的小平台。 */
export function hornRelief(x: number, z: number): number {
  const pyramid = hornPyramid(x, z)
  const d = Math.hypot(x - HORN_SHOULDER.x, z - HORN_SHOULDER.z)
  if (d >= 9) return pyramid
  return Math.max(pyramid, HORN_SHOULDER.height * (1 - smooth(d, 5, 9)))
}

/** 峡谷东壁支脊（相对谷底）。 */
export function spurRelief(x: number, z: number): number {
  if (z > SPUR.zMouth + 12) return 0
  const t = THREE.MathUtils.clamp((z - SPUR.zTop) / (SPUR.zMouth - SPUR.zTop), 0, 1)
  const crestH = SPUR.height * (1 - Math.pow(t, 1.6)) + 2
  const across = Math.abs(x - SPUR.x - 6 * t) / SPUR.halfWidth
  if (across >= 1) return 0
  const fadeMouth = 1 - smooth(z, SPUR.zMouth, SPUR.zMouth + 12)
  return crestH * (1 - across * across) * fadeMouth
}

/** 车站台地（相对谷底）：顶面平、南侧挡土墙陡落、其余三面 16 单位缓坡。 */
export function stationTerraceRelief(x: number, z: number): number {
  const t = STATION_TERRACE
  const dx = Math.max(t.minX - x, 0, x - t.maxX)
  const north = Math.max(t.minZ - z, 0)
  const south = Math.max(z - t.maxZ, 0)
  const gentle = 1 - smooth(Math.hypot(dx, north), 0, 16)
  const wall = 1 - smooth(south, 0, 1.2)
  return (RAIL_Y - GROUND_Y) * gentle * wall
}

/**
 * 铁路路堤（相对谷底）：从拱桥东头起，经车站台地、到尖峰隧道口，顶宽 ±2.4 与轨面齐平，
 * 两侧 7.6 单位缓坡并进地面。代替 Codex 第一轮那几根孤零零的石墩。
 */
export function railbedRelief(x: number, z: number): number {
  if (x < 14 || x > 92 || z > -60 || z < -112) return 0
  let best = Infinity
  for (let i = BRIDGE_EAST_INDEX; i < Math.min(EAST_PORTAL_INDEX + 2, RAIL_ROUTE.length - 1); i++) {
    const a = RAIL_ROUTE[i]!,
      b = RAIL_ROUTE[i + 1]!
    best = Math.min(best, distanceToSegment(x, z, [a[0], a[2]], [b[0], b[2]]))
  }
  return (RAIL_Y - GROUND_Y) * (1 - smooth(best, 2.4, 10))
}

/** 东隧道口前的路堑：沿隧道轴线往外 `CUTTING_LENGTH`，底宽 ±2.4 与轨面齐平，两壁按 1:0.55 外张。 */
export const CUTTING_LENGTH = 14
export const CUTTING_HALF_WIDTH = 2.4
const EAST_TUNNEL = TUNNELS.find((t) => t.id === 'east')!

/**
 * 路堑处地面的上限（没在路堑里返回 Infinity）。尖峰西南脚在隧道口前几个单位就已经
 * 高过车顶，不挖这一道，列车还没到洞口就先钻进山坡里。
 */
export function cuttingCeiling(x: number, z: number): number {
  const rx = x - EAST_TUNNEL.portal[0],
    rz = z - EAST_TUNNEL.portal[1]
  const along = rx * EAST_TUNNEL.inward[0] + rz * EAST_TUNNEL.inward[1]
  if (along > 0.5 || along < -CUTTING_LENGTH) return Infinity
  const across = Math.abs(-rx * EAST_TUNNEL.inward[1] + rz * EAST_TUNNEL.inward[0])
  // 出口端往外渐渐收掉：路堑是坡面上的一道槽，不是一刀切到底。
  const fade = smooth(-along, CUTTING_LENGTH - 4, CUTTING_LENGTH)
  return RAIL_Y - 0.15 + Math.max(0, across - CUTTING_HALF_WIDTH) / 0.55 + fade * 40
}

/** 峡谷走廊（0～1）：沿峡谷溪的一条窄带，森林坡在这里让开；到峡谷尽头收口。 */
function gorgeCorridor(x: number, z: number): number {
  if (z > -70) return 0
  const centre = 9 + (z + 92) * 0.02
  const halfWidth = THREE.MathUtils.lerp(14, 6, smooth(z, -90, -160))
  return (1 - smooth(Math.abs(x - centre), halfWidth * 0.5, halfWidth)) * (1 - smooth(-z, 150, 178))
}

/** 谷底外缘的起伏系数：草甸的边不是一个正椭圆。 */
function valleyEdge(x: number, z: number): number {
  const u = (x - VALLEY.x) / VALLEY.rx,
    v = (z - VALLEY.z) / VALLEY.rz
  const a = Math.atan2(v, u)
  const wobble =
    1 + 0.1 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 5 - 0.7) + 0.04 * Math.sin(a * 7 + 2)
  return Math.hypot(u, v) / wobble
}

/** 谷底四周的森林坡（相对谷底）：草甸椭圆之外抬升，北缘另有一道远山脊。 */
export function rimRelief(x: number, z: number): number {
  const hills = 1 + 0.2 * Math.sin(x * 0.021 + 1.3) * Math.sin(z * 0.027 - 0.4)
  const around = 32 * Math.pow(smooth(valleyEdge(x, z), 1.0, 1.6), 1.2)
  const north = 30 * smooth(-z, 120, 220)
  // 峡谷：森林坡在走廊里压成一条缓缓抬升的谷底。
  const gorgeBed = Math.max(0, -z - 80) * 0.14
  const rim = Math.max(around, north) * hills
  return THREE.MathUtils.lerp(rim, Math.min(rim, gorgeBed), gorgeCorridor(x, z))
}

function lakeQ(x: number, z: number): number {
  const dx = x - LAKE.x,
    dz = z - LAKE.z
  const c = Math.cos(LAKE.rotation),
    s = Math.sin(LAKE.rotation)
  const u = (dx * c + dz * s) / LAKE.rx,
    v = (-dx * s + dz * c) / LAKE.rz
  // 岸线略带起伏，不是一个正椭圆。
  const wobble = 1 + 0.06 * Math.sin(Math.atan2(v, u) * 3 + 0.7) + 0.035 * Math.sin(Math.atan2(v, u) * 5)
  return Math.hypot(u, v) / wobble
}

function distanceToSegment(px: number, pz: number, a: readonly [number, number], b: readonly [number, number]) {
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

/** 地面隆起（相对谷底，未挖湖与河）。 */
export function reliefAt(x: number, z: number): number {
  return Math.max(
    massifRelief(x, z),
    talusRelief(x, z),
    hornRelief(x, z),
    spurRelief(x, z),
    stationTerraceRelief(x, z),
    railbedRelief(x, z),
    rimRelief(x, z),
  )
}

/** 任意点的地面高度。 */
export function goldenPeakHeight(x: number, z: number): number {
  const relief = reliefAt(x, z)
  let h = Math.min(GROUND_Y + relief, cuttingCeiling(x, z))
  // 湖：q < 1 是湖面，岸边 q 1.0～1.12 一圈缓坡下到水边。
  const q = lakeQ(x, z)
  if (q < 1.14) {
    const bed = LAKE_Y - LAKE.depth * smooth(1 - q, 0, 0.45) - 0.35
    const shore = THREE.MathUtils.lerp(bed, h, smooth(q, 0.98, 1.14))
    h = Math.min(h, shore)
  }
  // 河：沿河道挖一条槽。谷底段槽底低于水面（G0 由湖面那张水面盖住）；坡上段（峡谷、
  // 碎石坡）只随坡挖 1.6 深，水带留到 S2 再做。
  const dr = riverDistance(x, z)
  if (dr < RIVER_HALF_WIDTH + 3) {
    const depth = relief > 1.5 ? 1.6 : h - (LAKE_Y - 0.5)
    const edge = smooth(dr, RIVER_HALF_WIDTH - 0.8, RIVER_HALF_WIDTH + 3)
    h = Math.min(h, h - depth * (1 - edge))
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

export function inTown(x: number, z: number): boolean {
  return x >= TOWN.minX && x <= TOWN.maxX && z >= TOWN.minZ && z <= TOWN.maxZ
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
