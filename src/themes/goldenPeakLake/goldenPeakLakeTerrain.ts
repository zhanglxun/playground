import * as THREE from 'three'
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
 * 金峰镜湖的地形：一个高度场函数，各地貌件取 `max` 叠在谷底上，湖和河再往下挖。
 * 坐标约定同黑沙岸：`+z` 是南（默认镜头从南边看过来），`+x` 是东。
 *
 * 2026-10-10 按 6 张概念图重排（设计稿 §15）：
 *
 * ```
 *            北缘森林坡
 *   退台圆顶山 DOME（左后，层层退台，        峡谷    尖峰群 PEAKS + 绿色山裙 APRON（右后，
 *   每级一排岩块、台上一排树；正面中段      ↓ 溪    主峰 + 东侧两个副峰，东坡大雪坡）
 *   一道高峭的瀑布豁口）
 *   ═══ 拱桥（隧道口 → 横过湖北端 → 小镇后挡墙 → 车站 → 东隧道）═══
 *        大湖 LAKE（中，北端伸到瀑布脚下）        湖东岸台地小镇 VILLAGE，后排车站台
 *   谷底草甸 = 可建区（GROUND_Y），四周低矮森林坡 RIM
 * ```
 *
 * 退台的竖向岩面由独立的岩块带网格盖住（`goldenPeakMassif.ts`），尖峰由独立的山体网格
 * 盖住（`goldenPeakHorn.ts`）；这里的高度场负责台面、山裙、湖岸和可建分类。
 */

/** 可建谷底高度。 */
export const GROUND_Y = 2
/** 湖面与河面（主题 `waterLevel`）。 */
export const LAKE_Y = 0.8
export { RAIL_Y }

const smooth = THREE.MathUtils.smoothstep
const lerp = THREE.MathUtils.lerp

const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b))
const bump = (d: number, width: number) => {
  const t = d / width
  return t >= 1 ? 0 : (1 - t * t) ** 2
}

// ─── 退台圆顶山 ─────────────────────────────────────────────────────────────────

/** 圆顶山：平面上一个带起伏的椭圆。 */
export const DOME = { x: -62, z: -112, rx: 70, rz: 52 } as const
/**
 * 每一级退台的高度（自下而上）。第一级正好升到轨面：隧道口就开在第二级的墙脚，
 * 列车从第一级台面出洞上桥。
 */
export const TIER_RISERS = [RAIL_Y - GROUND_Y, 15, 14, 13, 11] as const
/** 每一级岩面的水平进深（近乎直立）。 */
export const RISER_WIDTH = 2.2
/** 最上一级之后的圆顶。 */
export const DOME_CAP = 9
/** 正面朝向（正南）。 */
const FRONT = Math.PI / 2
/** 瀑布豁口所在的方位：正面偏东，紧挨着隧道口右手边。 */
export const FALL_BEARING = 0.78
/** 隧道口所在的方位。 */
export const PORTAL_BEARING = 1.02

/** 圆顶山轮廓在方位 θ 上的半径（θ = atan2(dz, dx)，南 = π/2）。 */
export function domeOutline(theta: number): number {
  const c = Math.cos(theta),
    s = Math.sin(theta)
  const base = 1 / Math.sqrt((c / DOME.rx) ** 2 + (s / DOME.rz) ** 2)
  return base * (1 + 0.05 * Math.sin(3 * theta + 0.4) + 0.03 * Math.sin(5 * theta - 1))
}

/** 正面程度：正南 1，东西两侧 0，背面也 0。 */
export function frontness(theta: number): number {
  return Math.max(0, Math.cos(theta - FRONT))
}

/**
 * 第 k 级台面的宽度：两侧宽（台上一排排树），正面窄（几级连成一面高墙），瀑布豁口几乎为零。
 * 每一级各自起伏——各级同宽的话，俯视是一圈圈同心的"婚礼蛋糕"；错开以后台面时宽时窄，
 * 有的地方两级几乎并成一面更高的墙。
 */
export function ledgeWidth(theta: number, k = 0): number {
  const f = frontness(theta)
  let w = lerp(11, 4.6, f ** 1.5)
  w *= 1 - 0.82 * bump(Math.abs(angleDiff(theta, FALL_BEARING)), 0.13)
  w *= 1 + 0.22 * Math.sin(theta * 7 + 1.3) + 0.4 * Math.sin(theta * (5 + k * 1.6) + k * 2.1)
  return Math.max(w, 0.6)
}

/** 第 k 级的高度（第一级精确等于轨面高差，其余沿方位起伏约 ±25%）。 */
export function tierRiser(k: number, theta: number): number {
  if (k === 0) return TIER_RISERS[0]
  return TIER_RISERS[k]! * (1 + 0.17 * Math.sin(theta * 5 + k * 1.7) + 0.08 * Math.sin(theta * 11 + k))
}

/** 第 k 级岩面墙脚的进深（从轮廓往里量）：前面各级台面宽与岩面进深之和。 */
export function tierFootInset(k: number, theta: number): number {
  let inset = 0
  for (let j = 0; j < k; j++) inset += ledgeWidth(theta, j) + RISER_WIDTH
  return inset
}

/** 第 k 级台面（岩面顶）的世界高度。 */
export function tierTopY(k: number, theta: number): number {
  let h = GROUND_Y
  for (let j = 0; j <= k; j++) h += tierRiser(j, theta)
  return h
}

/** 点相对圆顶山的方位、离轮廓往里的进深。 */
export function domeInset(x: number, z: number): { theta: number; inset: number } {
  const dx = x - DOME.x,
    dz = z - DOME.z
  const theta = Math.atan2(dz, dx)
  return { theta, inset: domeOutline(theta) - Math.hypot(dx, dz) }
}

/** 退台程度：正面与两侧做退台，背面是一面森林缓坡。 */
export function terraceWeight(theta: number): number {
  return smooth(Math.cos(theta - FRONT), -0.45, 0)
}

/** 圆顶山（相对谷底）。 */
export function massifRelief(x: number, z: number): number {
  const { theta, inset } = domeInset(x, z)
  if (inset <= 0) return 0
  let tiered = 0,
    total = 0,
    foot = 0
  for (let k = 0; k < TIER_RISERS.length; k++) {
    const h = tierRiser(k, theta)
    total += h
    tiered += h * THREE.MathUtils.clamp((inset - foot) / RISER_WIDTH, 0, 1)
    foot += ledgeWidth(theta, k) + RISER_WIDTH
  }
  const top = foot
  tiered += DOME_CAP * smooth(inset, top, top + 22)
  total += DOME_CAP
  const tau = terraceWeight(theta)
  if (tau >= 1) return tiered
  const gentle = total * Math.pow(smooth(inset, 0, 62), 0.85)
  return lerp(gentle, tiered, tau)
}

/** 圆顶山最高处（山顶站）。 */
export const DOME_SUMMIT = (() => {
  let best: { x: number; z: number; h: number } = { x: DOME.x, z: DOME.z, h: 0 }
  for (let dx = -30; dx <= 30; dx += 1)
    for (let dz = -30; dz <= 30; dz += 1) {
      const h = massifRelief(DOME.x + dx, DOME.z + dz)
      if (h > best.h + 0.01) best = { x: DOME.x + dx, z: DOME.z + dz, h }
    }
  return best
})()

// ─── 尖峰群 ─────────────────────────────────────────────────────────────────────

export interface PeakSpec {
  id: string
  x: number
  z: number
  tip: number
  radius: number
  rotation: number
  bend: number
  faces: { east: number; west: number; south: number; north: number }
}

/** 主峰（马特洪式）+ 东侧两个副峰，轮廓错落（概念图）。 */
export const PEAKS: readonly PeakSpec[] = [
  {
    id: 'main',
    x: 64,
    z: -126,
    tip: 92,
    radius: 56,
    rotation: -0.12,
    bend: 4,
    faces: { east: 1.0, west: 0.9, south: 1.08, north: 0.95 },
  },
  {
    id: 'east',
    x: 92,
    z: -114,
    tip: 56,
    radius: 33,
    rotation: 0.35,
    bend: 2,
    faces: { east: 1.0, west: 1.1, south: 0.95, north: 1.0 },
  },
  {
    id: 'far',
    x: 102,
    z: -130,
    tip: 46,
    radius: 30,
    rotation: -0.3,
    bend: 1.5,
    faces: { east: 1.05, west: 1.0, south: 1.0, north: 0.9 },
  },
]
export const HORN = PEAKS[0]!

/** 一座峰的四棱锥（相对谷底）：棱面微凹、棱线锋利，峰尖微偏。 */
export function peakPyramid(peak: PeakSpec, x: number, z: number): number {
  const dx0 = x - peak.x,
    dz0 = z - peak.z
  if (Math.abs(dx0) > peak.radius * 1.3 || Math.abs(dz0) > peak.radius * 1.3) return 0
  const near = 1 - smooth(Math.hypot(dx0, dz0), 0, peak.radius * 0.45)
  const dx = dx0 - peak.bend * near * near
  const c = Math.cos(peak.rotation),
    sn = Math.sin(peak.rotation)
  const u = dx * c - dz0 * sn,
    v = dx * sn + dz0 * c
  const fu = u > 0 ? peak.faces.east : peak.faces.west
  const fv = v > 0 ? peak.faces.south : peak.faces.north
  const p = 0.8
  const d = Math.pow(Math.pow(Math.abs(u) * fu, p) + Math.pow(Math.abs(v) * fv, p), 1 / p)
  if (d >= peak.radius) return 0
  return peak.tip * Math.pow(1 - d / peak.radius, 1.35)
}

/** 索道中间站所在的岩肩：主峰西棱约七成高处（概念图里中间站贴着峰顶）。 */
export const HORN_SHOULDER = (() => {
  const x = HORN.x - 5,
    z = HORN.z
  return { x, z, height: peakPyramid(HORN, x, z) }
})()

/** 尖峰群（相对谷底）：各峰取 max，主峰西棱岩肩一块小平台。 */
export function hornRelief(x: number, z: number): number {
  let h = 0
  for (const peak of PEAKS) h = Math.max(h, peakPyramid(peak, x, z))
  const d = Math.hypot(x - HORN_SHOULDER.x, z - HORN_SHOULDER.z)
  if (d < 8) h = Math.max(h, HORN_SHOULDER.height * (1 - smooth(d, 4.5, 8)))
  return h
}

/** 尖峰的绿色山裙：概念图里尖峰下半截是草坡与林子，岩石只露上半截。 */
export const APRON = { x: 72, z: -114, radius: 80, height: 32 } as const
export function apronRelief(x: number, z: number): number {
  const d = Math.hypot(x - APRON.x, z - APRON.z)
  if (d >= APRON.radius) return 0
  return APRON.height * Math.pow(1 - d / APRON.radius, 1.1) * (1 + 0.06 * Math.sin(x * 0.11) * Math.sin(z * 0.09))
}

// ─── 湖、河 ─────────────────────────────────────────────────────────────────────

/** 湖：画面中心的大湖，北端一个湖湾伸到瀑布脚下、拱桥下。 */
export const LAKE = { x: -6, z: -44, rx: 44, rz: 22, rotation: 0.06, depth: 3.4 } as const
export const LAKE_LOBE = { x: -16, z: -62, radius: 15 } as const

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
 * 湖东岸的台地小镇：一级级朝东北抬起，最上一级是车站台（轨面高）。`up` 是上坡方向，
 * `levels` 是每一级起点的上坡距离与高出谷底多少。
 */
export const VILLAGE = {
  origin: [26, -26] as const,
  // 主要朝北抬（朝车站与尖峰）：一排排房子正对默认镜头；往东不再越抬越高，镇子东缘
  // 就不会是一面光秃秃的高坡。
  up: [0.25, -0.968] as const,
  levels: [
    { u: 12, h: 2.5 },
    { u: 23, h: 5 },
    { u: 34, h: 7.5 },
    { u: 45, h: RAIL_Y - GROUND_Y },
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

/** 小镇范围（0～1，边上 6 单位软边）。 */
export function villageMask(x: number, z: number): number {
  const edge = 6
  return (
    smooth(x, VILLAGE.minX, VILLAGE.minX + edge) *
    (1 - smooth(x, VILLAGE.maxX - edge, VILLAGE.maxX)) *
    smooth(z, VILLAGE.minZ, VILLAGE.minZ + edge) *
    (1 - smooth(z, VILLAGE.maxZ - edge, VILLAGE.maxZ))
  )
}

/** 某一级台地的上沿（随横向起伏，不是一条直线）。 */
export function villageTerraceEdge(level: number, v: number): number {
  return VILLAGE.levels[level]!.u + 1.6 * Math.sin(v * 0.13 + level * 1.9)
}

/** 小镇台地（相对谷底）：每级之间 1 单位宽的挡土墙。 */
export function villageRelief(x: number, z: number): number {
  const mask = villageMask(x, z)
  if (mask <= 0) return 0
  const { u, v } = villageCoords(x, z)
  let h = 0,
    previous = 0
  VILLAGE.levels.forEach((level, i) => {
    h += (level.h - previous) * THREE.MathUtils.clamp((u - villageTerraceEdge(i, v)) / 1, 0, 1)
    previous = level.h
  })
  return h * mask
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
  const slope = lerp(9.5, 3.8, villageMask(x, z))
  return (RAIL_Y - GROUND_Y) * (1 - smooth(best, 2.4, slope))
}

/** 东隧道口前的路堑：沿隧道轴线往外 `CUTTING_LENGTH`，底宽 ±2.4 与轨面齐平，两壁按 1:0.55 外张。 */
export const CUTTING_LENGTH = 14
export const CUTTING_HALF_WIDTH = 2.4
const EAST_TUNNEL = TUNNELS.find((t) => t.id === 'east')!

/** 路堑处地面的上限（没在路堑里返回 Infinity）。山裙在隧道口前就已经高过车顶。 */
export function cuttingCeiling(x: number, z: number): number {
  const rx = x - EAST_TUNNEL.portal[0],
    rz = z - EAST_TUNNEL.portal[1]
  const along = rx * EAST_TUNNEL.inward[0] + rz * EAST_TUNNEL.inward[1]
  if (along > 0.5 || along < -CUTTING_LENGTH) return Infinity
  const across = Math.abs(-rx * EAST_TUNNEL.inward[1] + rz * EAST_TUNNEL.inward[0])
  const fade = smooth(-along, CUTTING_LENGTH - 4, CUTTING_LENGTH)
  return RAIL_Y - 0.15 + Math.max(0, across - CUTTING_HALF_WIDTH) / 0.55 + fade * 40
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
  const wobble = 1 + 0.1 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 5 - 0.7) + 0.04 * Math.sin(a * 7 + 2)
  return Math.hypot(u, v) / wobble
}

/** 谷底四周的森林坡（相对谷底）。 */
export function rimRelief(x: number, z: number): number {
  const hills = 1 + 0.2 * Math.sin(x * 0.021 + 1.3) * Math.sin(z * 0.027 - 0.4)
  const around = 32 * Math.pow(smooth(valleyEdge(x, z), 1.0, 1.6), 1.2)
  const north = 30 * smooth(-z, 125, 225)
  const gorgeBed = Math.max(0, -z - 80) * 0.14
  const rim = Math.max(around, north) * hills
  return lerp(rim, Math.min(rim, gorgeBed), gorgeCorridor(x, z))
}

/**
 * 远山：北面与东西两侧外圈一道蓝灰色的山脊，不长树（概念图里两座主峰后面那一层远山）。
 * 正交镜头没有透视，远山不会自己变小变淡——靠颜色（偏蓝、偏灰）读成远处。南面（镜头这边）
 * 没有，免得挡住前景。
 */
export const RIDGE = { cx: 0, cz: -30, squash: 0.9, rise: [150, 192] as const, crest: 236, fall: 300 } as const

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
  // 一串山峰：几档频率的三角波叠出尖峰与鞍部（|sin| 叠出来的是圆包，读成云）。
  const tri = (v: number) => 1 - 2 * Math.abs(v - Math.floor(v) - 0.5)
  const peaks =
    20 +
    26 * Math.pow(tri(theta * 1.6 + 0.13), 1.6) +
    16 * Math.pow(tri(theta * 3.3 + 0.41), 2) +
    7 * tri(theta * 7.1 + 0.2)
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

function lakeQ(x: number, z: number): number {
  const dx = x - LAKE.x,
    dz = z - LAKE.z
  const c = Math.cos(LAKE.rotation),
    s = Math.sin(LAKE.rotation)
  const u = (dx * c + dz * s) / LAKE.rx,
    v = (-dx * s + dz * c) / LAKE.rz
  const wobble = 1 + 0.06 * Math.sin(Math.atan2(v, u) * 3 + 0.7) + 0.035 * Math.sin(Math.atan2(v, u) * 5)
  const main = Math.hypot(u, v) / wobble
  const lobe = Math.hypot(x - LAKE_LOBE.x, z - LAKE_LOBE.z) / LAKE_LOBE.radius
  return Math.min(main, lobe)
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

/** 各地貌件的隆起（相对谷底，未挖湖、河、路堑）。山裙与四周林坡在小镇里让开。 */
export function reliefParts(x: number, z: number) {
  const village = villageMask(x, z)
  return {
    massif: massifRelief(x, z),
    horn: hornRelief(x, z),
    apron: apronRelief(x, z) * (1 - village),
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
  const keep = Math.max(smooth(parts.massif, 0.3, 2), smooth(parts.village, 0.3, 2), smooth(parts.railbed, 0.5, 3))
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
  return villageMask(x, z) > 0.02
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
