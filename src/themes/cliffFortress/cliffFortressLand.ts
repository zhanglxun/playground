import * as THREE from 'three'

import {
  containsPoint,
  distanceToPolygon,
  nearestOnPolyline,
  outwardNormals,
  resamplePolygon,
  type Polygon,
} from '../shared/polygonField'
import { seedUnit, smoothstep, wobble } from '../shared/proceduralMath'
import { layoutColumns, type Column } from './cliffFortressColumns'
// 直接读数据而不经 `cliffFortressTerrain`：那边的格子分类要反过来读这里的缓坡。
import CLIFF_LAYOUT from './cliffFortressLayout.json'

/**
 * 崖岛要塞的陆地：**形体是函数**。
 *
 * 0.9.0 之前整座岛是 Blender 烘出来的一块网格（`public/models/cliff-fortress.glb`），改一处要
 * 重烘，八轮精修收敛不了。现在岛的形体只由 `cliffFortressLayout.json` 的三条轮廓决定：
 * 主岛、外伸岬岛（2026-09-30 起是独立的离岛，见 layout 的 `strait`）、要塞礁岛。
 *
 * 每块岛 = 一张精确落在 `groundSurfaceY` 的平顶 + 一圈沿轮廓向外扫出的崖面。平顶与崖面
 * 共用同一圈轮廓点，所以接缝处没有缝；崖面每一排的外扩量与高度都是**位置的函数**，
 * 相邻两段在共用端点上天然一致。
 *
 * 这是 R1 的**初版崖面**：断面只有唇口、陡壁、裙摆三段，质感交给 R3（石柱块）去做。
 *
 * **湾头缓坡**（R2b）：概念图里村落不是坐在崖顶上，而是顺着一面缓坡从高地一级级落到
 * 沙滩——湾头没有崖，只有湾两侧是崖。所以主岛轮廓上贴着沙滩内缘的那一段，崖沿从
 * 地面高度降到略高于水面，再从那里往内陆铺一面缓坡回到平顶。平顶其余部分仍精确等于
 * `GROUND_Y`（地面契约），缓坡整片在格子分类里是保护区。
 */

export const GROUND_Y = CLIFF_LAYOUT.groundY
/** 崖面扫到水下多深为止；海床在岸边约 -1.2，这里要埋过它。 */
export const CLIFF_FOOT_Y = -3

/** 主岛：含通向要塞的陆地颈、通向外岬机场的陆地颈，三块在地面上连成一整座岛。 */
export type IslandId = 'main'

export interface Island {
  id: IslandId
  /** 平顶的轮廓，也是崖沿。 */
  outline: Polygon
}

export const ISLANDS: readonly Island[] = [{ id: 'main', outline: CLIFF_LAYOUT.main }]

/** 轮廓重采样间距：崖面一列一个间距，R3 的石柱宽度要在这之上分块。 */
const OUTLINE_SPACING = 1.2

/**
 * 背板断面：`[离崖沿向外的水平距离, 相对崖沿的高度]`。
 * 崖面的样子由前面的石块堆决定（`cliffFortressColumns.ts`），背板只负责把平顶与水面
 * 之间封住，所以几乎竖直、收在石块后面——它若像 R1 那样在脚下外扩 3.6，
 * 会把下半截石块整片盖住，读成一条暗带。
 */
/** 断面原按 8 高设计，按实际落差（崖沿到崖脚）等比拉伸。 */
const PROFILE_SCALE = (GROUND_Y - CLIFF_FOOT_Y) / 11

export const CLIFF_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0.15, -0.25],
  [0.25, -1.4 * PROFILE_SCALE],
  [0.32, -3.6 * PROFILE_SCALE],
  [0.38, -5.8 * PROFILE_SCALE],
  [0.45, -7.4 * PROFILE_SCALE],
  [0.55, -8.7 * PROFILE_SCALE],
  [0.7, CLIFF_FOOT_Y - GROUND_Y],
]

/** 陡壁那几排的外扩抖动，按位置取值，陡壁不会是一张平整的板。 */
function faceJitter(x: number, z: number, row: number): number {
  if (row < 2 || row > 5) return 0
  return (wobble(x, z, 0.37) * 0.5 + (seedUnit(x * 3.1 + z * 1.7 + row) - 0.5) * 0.5) * 0.15
}

/** 某点属于哪块岛（含湾头缓坡）；都不是则 `undefined`。 */
export function islandAt(x: number, z: number): Island | undefined {
  return ISLANDS.find((island) => containsPoint(x, z, island.outline))
}

/** 湾头沙滩的内缘：沙滩与陆地的交界，也是主岛轮廓在湾头的那一段。 */
const BEACH_EDGE: Polygon = CLIFF_LAYOUT.bay.beachInnerEdge
/** 湾头崖沿最低降到这么高：沙滩内缘略高于水面。 */
export const BEACH_TOP_Y = 0.7
/** 缓坡从沙滩内缘往内陆延伸这么远才回到平顶高度。 */
export const BAY_SLOPE_RUN = 21

/**
 * 沿沙滩弧线的"湾头度"：`t` 是沙滩内缘上按弧长归一化的位置（0 = 灯塔岬一侧，1 = 码头
 * 一侧）。中段为 1；灯塔岬一侧渐变得长（那边是逐渐升高的岬角），码头一侧收得短。
 * 两端必须回到 0，缓坡的宽度随之收成 0——否则缓坡与平顶之间会留出一块三角形的洞。
 */
export function bayHeadWeight(t: number): number {
  return smoothstep(t, 0.2, 0.48) * (1 - smoothstep(t, 0.86, 1))
}

/** 缓坡的剖面：靠沙滩和靠平顶两头都放平（海滨步道、坡顶），中间是坡。 */
function slopeEase(f: number): number {
  const t = Math.max(0, Math.min(1, f))
  return t * t * (3 - 2 * t)
}

/** 一组三角形（xyz 平铺），按 2 单位格子分桶，用于按 xz 查高度。 */
interface TriangleIndex {
  triangles: Float32Array
  buckets: Map<string, number[]>
}

/** 缓坡与平顶各一份；首次查询时才建（见 {@link baySlopeHeight}）。 */
let slopeIndex: { slope: TriangleIndex; top: TriangleIndex } | undefined

function indexTriangles(geometry: THREE.BufferGeometry): TriangleIndex {
  const position = geometry.getAttribute('position')
  const index = geometry.getIndex()!
  const triangles = new Float32Array(index.count * 3)
  const buckets = new Map<string, number[]>()
  for (let i = 0; i < index.count; i += 3) {
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity
    for (let k = 0; k < 3; k++) {
      const v = index.getX(i + k)
      const x = position.getX(v),
        y = position.getY(v),
        z = position.getZ(v)
      triangles.set([x, y, z], (i + k) * 3)
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minZ = Math.min(minZ, z)
      maxZ = Math.max(maxZ, z)
    }
    for (let bx = Math.floor(minX / 2); bx <= Math.floor(maxX / 2); bx++)
      for (let bz = Math.floor(minZ / 2); bz <= Math.floor(maxZ / 2); bz++) {
        const key = `${bx},${bz}`
        if (!buckets.has(key)) buckets.set(key, [])
        buckets.get(key)!.push(i / 3)
      }
  }
  return { triangles, buckets }
}

/** 点落在某个三角形（xz 投影）里时返回插值高度；否则 `undefined`。 */
function heightOn(index: TriangleIndex, x: number, z: number): number | undefined {
  const { triangles, buckets } = index
  for (const t of buckets.get(`${Math.floor(x / 2)},${Math.floor(z / 2)}`) ?? []) {
    const o = t * 9
    const ax = triangles[o]!,
      ay = triangles[o + 1]!,
      az = triangles[o + 2]!
    const bx = triangles[o + 3]!,
      by = triangles[o + 4]!,
      bz = triangles[o + 5]!
    const cx = triangles[o + 6]!,
      cy = triangles[o + 7]!,
      cz = triangles[o + 8]!
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
    if (Math.abs(det) < 1e-9) continue
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det
    const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det
    if (u < -1e-6 || v < -1e-6 || 1 - u - v < -1e-6) continue
    return u * ay + v * by + (1 - u - v) * cy
  }
  return undefined
}

function buildSlopeIndex(): NonNullable<typeof slopeIndex> {
  const main = ISLANDS.find((island) => island.id === 'main')!
  const { top, slope, cliff } = buildIsland(main)
  const index = { slope: indexTriangles(slope), top: indexTriangles(top) }
  for (const geometry of [top, slope, cliff]) geometry.dispose()
  return index
}

/**
 * 某点若在湾头缓坡上，返回它的高度；否则 `undefined`。
 *
 * **直接查缓坡与平顶网格本身的三角形**，而不是另算一条剖面：网格是沿轮廓法线往内扫出来的，
 * 按"到沙滩内缘的最近距离"另算的剖面在缓坡两端渐隐段会和网格对不上——崖高 12 之后
 * 偏差到 2.5，函数说是坡、网格却是平顶，灌木按函数落位就被埋进平顶里。查网格本身，
 * 地形函数、可见地面、格子分类三者永远一致。
 */
export function baySlopeHeight(x: number, z: number): number | undefined {
  slopeIndex ??= buildSlopeIndex()
  const height = heightOn(slopeIndex.slope, x, z)
  if (height === undefined || height >= GROUND_Y - 1e-6) return undefined
  // 缓坡两端扇形展开时，平顶的三角形会盖住条带的一角；画面上看到的是平顶，以平顶为准。
  if (heightOn(slopeIndex.top, x, z) !== undefined) return undefined
  return height
}

/**
 * 地形高度：平顶上正好是 `GROUND_Y`，湾头缓坡上按缓坡剖面；崖沿之外按初版断面
 * （不含抖动）下降，断面走完就是崖脚高度。村落、占位地标、测试都读它，不再对网格
 * 做射线取高。
 */
export function cliffHeightAt(x: number, z: number): number {
  const island = islandAt(x, z)
  if (island) {
    const slope = island.id === 'main' ? baySlopeHeight(x, z) : undefined
    return slope ?? GROUND_Y
  }
  let distance = Infinity
  for (const island of ISLANDS)
    distance = Math.min(distance, distanceToPolygon(x, z, island.outline))
  for (let row = 1; row < CLIFF_PROFILE.length; row++) {
    const [outA, dyA] = CLIFF_PROFILE[row - 1]!
    const [outB, dyB] = CLIFF_PROFILE[row]!
    if (distance <= outB) {
      const t = (distance - outA) / (outB - outA)
      return GROUND_Y + dyA + (dyB - dyA) * t
    }
  }
  return CLIFF_FOOT_Y
}

// 背板大多藏在石块后面，露出来的地方是块间的裂缝，所以整体压成阴影里的砂岩色。
const ROCK_TOP = new THREE.Color(0xa88a68)
const ROCK_FACE = new THREE.Color(0x8a6c53)
const ROCK_LOW = new THREE.Color(0x6b5647)
const ROCK_WET = new THREE.Color(0x46424a)
// 接近着色器里草地的中间调（受光后），不然崖沿会描出一圈深绿边。
const GRASS_LIP = new THREE.Color(0x7a9433)

/** 崖面按高度分层上色：顶缘浅灰、崖面暖黄、下部转暗，水线附近近黑的湿岩。 */
export function cliffFaceColour(
  y: number,
  x: number,
  z: number,
  out = new THREE.Color(),
): THREE.Color {
  out.copy(ROCK_WET)
  out.lerp(ROCK_LOW, smoothstep(y, 0.2, 1.8))
  out.lerp(ROCK_FACE, smoothstep(y, 2.2, 4.6))
  out.lerp(ROCK_TOP, smoothstep(y, 6.2, 7.8))
  // 按列的小幅色差：同一段崖面不会是一个颜色。
  out.multiplyScalar(0.92 + seedUnit(Math.round(x * 0.6) * 7.1 + Math.round(z * 0.6) * 3.3) * 0.14)
  return out
}

export interface IslandGeometry {
  /** 平顶，精确在 `GROUND_Y`。 */
  top: THREE.BufferGeometry
  /** 湾头缓坡（只有主岛有；其余岛是空几何）。与平顶同材质。 */
  slope: THREE.BufferGeometry
  cliff: THREE.BufferGeometry
}

const ISLAND_SALT: Record<IslandId, number> = { main: 11 }

/** 某块岛的石柱布局（给测试与后续区块读）。 */
export function islandColumns(island: Island): Column[] {
  const outline = resamplePolygon(island.outline, OUTLINE_SPACING)
  const normals = outwardNormals(outline)
  const weights = headWeights(island, outline)
  const rims = weights.map((weight) => GROUND_Y - (GROUND_Y - BEACH_TOP_Y) * weight)
  const columns = layoutColumns(
    outline,
    normals,
    rims,
    weights,
    ISLAND_SALT[island.id],
    () => Infinity,
  )
  // 颈中段的拱洞：拱两侧崖壁不堆石块堆（石块都是从水线往上堆的，会把拱洞堵死），只留崖面本身。
  return columns.filter(
    (column) =>
      archCeiling(
        (column.site.a[0] + column.site.b[0]) / 2,
        (column.site.a[1] + column.site.b[1]) / 2,
      ) === -Infinity,
  )
}

const BRIDGE_LINE: readonly (readonly number[])[] = CLIFF_LAYOUT.bridge

/**
 * 陆地颈中段的天然石拱：颈顶与平顶齐平（能走、能建），颈下掏出一个横穿的大拱洞，海水从洞下穿过——
 * 路面上连通，海面与底下仍是两座分开的岛（用户 2026-11-10：尽量保留自然形态，拱洞要大）。
 * `half` 是拱洞沿颈方向的半宽，`crown` 是拱顶离水面的高度（颈顶 12，拱顶以上留 ~3 的石层）。
 * `beach`：拱下是否有一小片碎石沙滩（要塞那条颈保留，机场那条是纯海峡，不放）。
 */
interface NeckDef {
  from: [number, number]
  to: [number, number]
  width: number
  half: number
  crown: number
  beach: boolean
}
const NECKS: readonly NeckDef[] = [
  {
    ...(CLIFF_LAYOUT.neck as unknown as Omit<NeckDef, 'half' | 'crown' | 'beach'>),
    half: 9.5,
    crown: 9.2,
    beach: true,
  },
  {
    ...(CLIFF_LAYOUT.neckNorth as unknown as Omit<NeckDef, 'half' | 'crown' | 'beach'>),
    half: 6.2,
    crown: 9.4,
    beach: false,
  },
]
export const NECK_ARCHES = NECKS.map(({ half, crown, beach }) => ({ half, crown, beach }))

/** 点在颈的局部坐标里的位置：`s` 沿颈（以颈中点为 0），`lat` 横穿颈。 */
export function neckFrame(
  x: number,
  z: number,
  neck: NeckDef = NECKS[0]!,
): { s: number; lat: number; dx: number; dz: number; mx: number; mz: number } {
  const [ax, az] = neck.from,
    [bx, bz] = neck.to
  const length = Math.hypot(bx - ax, bz - az)
  const dx = (bx - ax) / length,
    dz = (bz - az) / length
  const mx = (ax + bx) / 2,
    mz = (az + bz) / 2
  return { s: (x - mx) * dx + (z - mz) * dz, lat: -(x - mx) * dz + (z - mz) * dx, dx, dz, mx, mz }
}

function neckCeiling(x: number, z: number, neck: NeckDef): number {
  const { s, lat } = neckFrame(x, z, neck)
  if (Math.abs(s) >= neck.half || Math.abs(lat) > neck.width / 2 + 2.5) return -Infinity
  return neck.crown * Math.sqrt(1 - (s / neck.half) ** 2)
}

/** 拱洞顶在 (x, z) 处的高度：颈中段两侧崖壁与崖面石块只留在这条线以上；拱外为 -Infinity。 */
export function archCeiling(x: number, z: number): number {
  let ceiling = -Infinity
  for (const neck of NECKS) ceiling = Math.max(ceiling, neckCeiling(x, z, neck))
  return ceiling
}

/**
 * 每条颈的拱洞内壁（拱顶下表面，横穿整条颈）与拱下沙滩（没有沙滩的颈 `beach` 为 null）。两面都画（从两侧都看得见拱顶）。
 */
export function buildNeckArches(): {
  vault: THREE.BufferGeometry
  beach: THREE.BufferGeometry | null
}[] {
  return NECKS.map((neck) => buildNeckArch(neck))
}

function buildNeckArch(neck: NeckDef): {
  vault: THREE.BufferGeometry
  beach: THREE.BufferGeometry | null
} {
  const { dx, dz, mx, mz } = neckFrame(0, 0, neck)
  const nx = -dz,
    nz = dx
  const toWorld = (s: number, lat: number): [number, number] => [
    mx + dx * s + nx * lat,
    mz + dz * s + nz * lat,
  ]
  const halfLat = neck.width / 2 + 0.8
  const S = 28,
    U = 6
  const positions: number[] = []
  const colors: number[] = []
  const tint = new THREE.Color()
  for (let i = 0; i <= S; i++) {
    const s = -neck.half + (2 * neck.half * i) / S
    const y = neck.crown * Math.sqrt(Math.max(0, 1 - (s / neck.half) ** 2))
    for (let j = 0; j <= U; j++) {
      const lat = -halfLat + (2 * halfLat * j) / U
      const [x, z] = toWorld(s, lat)
      const jitter = (seedUnit(x * 3.1 + z * 1.7) - 0.5) * 0.35
      positions.push(x, Math.max(0, y + jitter * (y > 0.5 ? 1 : 0)), z)
      cliffFaceColour(y * 0.6, x, z, tint)
      colors.push(tint.r, tint.g, tint.b)
    }
  }
  const indices: number[] = []
  for (let i = 0; i < S; i++)
    for (let j = 0; j < U; j++) {
      const a = i * (U + 1) + j,
        b = (i + 1) * (U + 1) + j,
        c = a + 1,
        d = b + 1
      indices.push(a, b, d, a, d, c, a, d, b, a, c, d)
    }
  const vault = new THREE.BufferGeometry()
  vault.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  vault.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  vault.setIndex(indices)
  vault.computeVertexNormals()
  if (!neck.beach) return { vault, beach: null }
  // 拱下沙滩：横穿颈的小椭圆，中间略高出水面，两头没进水里（两侧读成两片小沙嘴）；只占拱洞的一部分，海水从两侧穿过。
  const sand = [0xd9c59b, 0xcfb98c, 0xc4ad80].map((c) => new THREE.Color(c))
  const beachPos: number[] = []
  const beachCol: number[] = []
  const R = 14,
    rings = 4
  const along = neck.half * 0.5,
    across = neck.width / 2 + 4
  beachPos.push(mx, 0.38, mz)
  beachCol.push(sand[0]!.r, sand[0]!.g, sand[0]!.b)
  for (let r = 1; r <= rings; r++)
    for (let k = 0; k < R; k++) {
      const t = (k / R) * Math.PI * 2
      const f = r / rings
      const wob = 1 + (seedUnit(k * 7.3 + r) - 0.5) * 0.18
      const [x, z] = toWorld(Math.cos(t) * along * f * wob, Math.sin(t) * across * f * wob)
      beachPos.push(x, 0.38 - 0.6 * f * f, z)
      const c = sand[(k + r) % sand.length]!
      beachCol.push(c.r, c.g, c.b)
    }
  const beachIdx: number[] = []
  for (let k = 0; k < R; k++) beachIdx.push(0, 1 + ((k + 1) % R), 1 + k)
  for (let r = 1; r < rings; r++)
    for (let k = 0; k < R; k++) {
      const a = 1 + (r - 1) * R + k,
        b = 1 + (r - 1) * R + ((k + 1) % R),
        c = 1 + r * R + k,
        d = 1 + r * R + ((k + 1) % R)
      beachIdx.push(a, b, d, a, d, c)
    }
  const beach = new THREE.BufferGeometry()
  beach.setAttribute('position', new THREE.Float32BufferAttribute(beachPos, 3))
  beach.setAttribute('color', new THREE.Float32BufferAttribute(beachCol, 3))
  beach.setIndex(beachIdx)
  beach.computeVertexNormals()
  // 法线朝上（从上方看得见）：第一个三角形朝下就整体翻面。
  if (beach.getAttribute('normal').getY(0) < 0) {
    for (let i = 0; i < beachIdx.length; i += 3)
      [beachIdx[i + 1], beachIdx[i + 2]] = [beachIdx[i + 2]!, beachIdx[i + 1]!]
    beach.setIndex(beachIdx)
    beach.computeVertexNormals()
  }
  return { vault, beach }
}

/** 点离石拱桥中心线是否在 `radius` 以内（植被、岩盘、石块堆都要让开桥）。 */
export function nearBridge(x: number, z: number, radius: number): boolean {
  for (let i = 0; i < BRIDGE_LINE.length - 1; i++) {
    const [ax, az] = BRIDGE_LINE[i]!,
      [bx, bz] = BRIDGE_LINE[i + 1]!
    const dx = bx! - ax!,
      dz = bz! - az!
    const t = Math.max(0, Math.min(1, ((x - ax!) * dx + (z - az!) * dz) / (dx * dx + dz * dz)))
    if (Math.hypot(x - ax! - t * dx, z - az! - t * dz) < radius) return true
  }
  return false
}

/** 轮廓上每个点的湾头度：只有正好落在沙滩内缘上的点才非零。 */
function headWeights(island: Island, outline: ReadonlyArray<[number, number]>): number[] {
  if (island.id !== 'main') return outline.map(() => 0)
  return outline.map(([x, z]) => {
    const { distance, t } = nearestOnPolyline(x, z, BEACH_EDGE)
    return distance < 0.35 ? bayHeadWeight(t) : 0
  })
}

export const SLOPE_ROWS = 14

/**
 * 缓坡：沿湾头崖沿逐点往内陆扫，每一列从崖沿（`rim`）走到平顶的新边界（`GROUND_Y`）。
 * 列数随湾头度收成 0，两端和平顶、崖面都严丝合缝。
 */
function buildSlope(
  outline: ReadonlyArray<[number, number]>,
  inward: ReadonlyArray<[number, number]>,
  weights: readonly number[],
): THREE.BufferGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const columns: number[] = []
  outline.forEach(([x, z], i) => {
    const weight = weights[i]!
    const [nx, nz] = inward[i]!
    const rim = GROUND_Y - (GROUND_Y - BEACH_TOP_Y) * weight
    columns.push(positions.length / 3)
    for (let row = 0; row <= SLOPE_ROWS; row++) {
      const f = row / SLOPE_ROWS
      const reach = BAY_SLOPE_RUN * weight * f
      const px = x + nx * reach,
        pz = z + nz * reach
      positions.push(px, row === SLOPE_ROWS ? GROUND_Y : rim + (GROUND_Y - rim) * slopeEase(f), pz)
      // 草色与坡脚沙土都由着色器按世界坐标与高度给出，顶点色只是乘数。
      colors.push(1, 1, 1)
    }
  })
  const count = outline.length
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count
    if (weights[i]! <= 0 && weights[next]! <= 0) continue
    for (let row = 0; row < SLOPE_ROWS; row++) {
      const a = columns[i]! + row,
        b = columns[next]! + row,
        c = a + 1,
        d = b + 1
      for (const [p, q, r] of [
        [a, b, d],
        [a, d, c],
      ] as const) {
        // 一侧列宽为 0 时有一半三角形退化，丢掉；另一半按朝上摆正绕向。
        const ax = positions[p * 3]!,
          az = positions[p * 3 + 2]!
        const up =
          (positions[q * 3 + 2]! - az) * (positions[r * 3]! - ax) -
          (positions[q * 3]! - ax) * (positions[r * 3 + 2]! - az)
        if (Math.abs(up) < 1e-6) continue
        if (up > 0) indices.push(p, q, r)
        else indices.push(p, r, q)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/** 平顶：按轮廓三角化，每个顶点都正好在 `GROUND_Y`。 */
function buildTop(outline: ReadonlyArray<[number, number]>): THREE.BufferGeometry {
  const contour = outline.map(([x, z]) => new THREE.Vector2(x, z))
  const faces = THREE.ShapeUtils.triangulateShape(contour, [])
  const positions: number[] = []
  const colors: number[] = []
  for (const [x, z] of outline) {
    positions.push(x, GROUND_Y, z)
    // 草色全由着色器按世界坐标给出，顶点色只是乘数。
    colors.push(1, 1, 1)
  }
  const indices: number[] = []
  for (const [a, b, c] of faces) {
    // 三角化不保证绕向；法线必须朝上，否则平顶被背面剔除。
    const [ax, az] = outline[a!]!,
      [bx, bz] = outline[b!]!,
      [cx, cz] = outline[c!]!
    const up = (bz - az) * (cx - ax) - (bx - ax) * (cz - az)
    // 重采样插进来的共线点会被连成零面积三角形，其法线正负全凭浮点噪声，丢掉。
    if (Math.abs(up) < 1e-6) continue
    if (up > 0) indices.push(a!, b!, c!)
    else indices.push(a!, c!, b!)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/**
 * 崖面：沿轮廓的每个点向外扫一遍断面，逐列连成条带。
 * 崖沿不在地面高度时（湾头），整条断面按"崖沿到崖脚"的实际落差等比压扁。
 */
function buildCliff(
  outline: ReadonlyArray<[number, number]>,
  normals: ReadonlyArray<[number, number]>,
  rims: readonly number[],
): THREE.BufferGeometry {
  const rows = CLIFF_PROFILE.length
  const count = outline.length
  const positions: number[] = []
  const colors: number[] = []
  const tint = new THREE.Color()
  outline.forEach(([x, z], i) => {
    const [nx, nz] = normals[i]!
    const rim = rims[i]!
    const squash = (rim - CLIFF_FOOT_Y) / (GROUND_Y - CLIFF_FOOT_Y)
    for (let row = 0; row < rows; row++) {
      const [out, dy] = CLIFF_PROFILE[row]!
      const reach = (out + faceJitter(x, z, row)) * Math.max(squash, 0.5)
      const px = x + nx * reach
      const pz = z + nz * reach
      // 颈中段的拱洞：崖壁只到拱线为止，拱下是空的。
      const py = Math.max(rim + dy * squash, Math.min(rim, archCeiling(x, z)))
      positions.push(px, py, pz)
      // 唇口那一排染成草色：草读成一直长到崖边，不再有一条褐色的"马路牙子"。
      if (row === 0 && rim >= GROUND_Y - 0.01) tint.copy(GRASS_LIP)
      else cliffFaceColour(py, x, z, tint)
      colors.push(tint.r, tint.g, tint.b)
    }
  })
  const indices: number[] = []
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count
    for (let row = 0; row < rows - 1; row++) {
      const a = i * rows + row,
        b = next * rows + row,
        c = i * rows + row + 1,
        d = next * rows + row + 1
      indices.push(a, b, d, a, d, c)
    }
  }
  // 翻不翻由第一块面的法线说了算：必须朝外，否则崖面被背面剔除，只能看到岛的内壁。
  const p = (index: number) => new THREE.Vector3().fromArray(positions, index * 3)
  const [a, b, c] = [indices[0]!, indices[1]!, indices[2]!]
  const faceNormal = p(b)
    .sub(p(a))
    .cross(p(c).sub(p(a)))
  const [nx, nz] = normals[0]!
  if (faceNormal.x * nx + faceNormal.z * nz < 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const swap = indices[i + 1]!
      indices[i + 1] = indices[i + 2]!
      indices[i + 2] = swap
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function buildIsland(island: Island): IslandGeometry {
  const outline = resamplePolygon(island.outline, OUTLINE_SPACING)
  const normals = outwardNormals(outline)
  const inward = normals.map(([x, z]) => [-x, -z] as [number, number])
  const weights = headWeights(island, outline)
  const rims = weights.map((weight) => GROUND_Y - (GROUND_Y - BEACH_TOP_Y) * weight)
  // 平顶的边界：湾头那一段退到缓坡顶上，其余就是崖沿。
  const plateau = outline.map(([x, z], i): [number, number] => {
    const reach = BAY_SLOPE_RUN * weights[i]!
    return [x + inward[i]![0] * reach, z + inward[i]![1] * reach]
  })
  return {
    top: buildTop(plateau),
    slope: buildSlope(outline, inward, weights),
    cliff: buildCliff(outline, normals, rims),
  }
}
