import * as THREE from 'three'

import { seedUnit, smoothstep } from '../shared/proceduralMath'

/**
 * 玄武岩石柱岬角与海蚀柱（S2）。
 *
 * 参照 `concept-04-basalt-headland.png` 与雷尼斯黑沙滩的照片：沙滩西端一个比苔原高出一截的
 * 岬角，内侧顶上长草，朝沙滩、朝海的两面是一级级往下走的石柱台阶；离岸一粗一尖两根海蚀柱。
 *
 * **柱子是规整的多棱柱——这在这里是对的。** 崖岛要塞想用不规则石块堆出岩壁，三轮都读成
 * 贴面石头；玄武岩柱本来就是重复而有规律的形体。生成方式：在岬角范围撒一层**抖动过的六边形
 * 点阵**，做 Voronoi 分割（每个点的格子 = 用到邻点的中垂线裁出来的凸多边形），得到 4～7 边、
 * 粗细不一的柱截面；柱高按岬角剖面取值再按 0.45 一档量化成台阶。
 *
 * 这个文件只放形状与几何；它不依赖地形模块（地形反过来读 {@link headlandFactor} 抬高岬角），
 * 所以柱子怎么排只认这里的剖面。
 */

/** 岬角的方位范围与剖面。方位用"离南方的角距" a（南 = π/2 + 0.02，向西为正）。 */
export const HEADLAND = {
  /** 岬角东缘（靠沙滩一侧）与西缘的角距。 */
  east: 0.5,
  west: 1.02,
  /** 顶面比可建地面高多少。 */
  rise: 15,
  /** 伸出岩岸水线外多远（形状半径）。 */
  reach: 12,
} as const

export const HEADLAND_STEP = 0.5
const SPACING = 2

/** 岬角的方位角距（南为 0，向西为正）。 */
export function headlandAngle(angle: number): number {
  const a = angle - (Math.PI / 2 + 0.02)
  return Math.atan2(Math.sin(a), Math.cos(a))
}

export interface HeadlandFrame {
  /** 该方位上苔原外缘、岩岸水线（形状半径）。由地形模块传入，避免循环依赖。 */
  edge: number
  shore: number
}

/** 岬角外缘（形状半径）：按方位起伏，岬角尖往外凸。 */
function outerEdge(a: number, frame: HeadlandFrame): number {
  const tip = Math.sin(((a - HEADLAND.east) / (HEADLAND.west - HEADLAND.east)) * Math.PI)
  return frame.shore + HEADLAND.reach * (0.5 + 0.5 * Math.max(0, tip))
}

/**
 * 岬角在这里压过原地形的权重（0～1）：方位上东缘（沙滩一侧）陡起、西缘收；径向上从苔原内
 * 18 单位缓缓抬起（顶上长草的那一面），出了外缘归零。
 */
export function headlandFactor(angle: number, r: number, frame: HeadlandFrame): number {
  const a = headlandAngle(angle)
  const span =
    smoothstep(a, HEADLAND.east, HEADLAND.east + 0.05) *
    (1 - smoothstep(a, HEADLAND.west - 0.1, HEADLAND.west))
  if (span <= 0) return 0
  const outer = outerEdge(a, frame)
  const rise = smoothstep(r, frame.edge - 18, frame.edge - 9)
  return span * rise * (1 - smoothstep(r, outer - 0.5, outer + 1))
}

/**
 * 岬角的目标地面高度（绝对值）：从内陆到海面分成不等宽的多级台阶，保留局部管风琴墙，
 * 台阶边线沿岸错开。东缘朝沙滩那一侧同样是一道墙。
 */
export function headlandProfile(
  angle: number,
  r: number,
  frame: HeadlandFrame,
  ground: number,
): number {
  const a = headlandAngle(angle)
  const top = ground + HEADLAND.rise
  const outer = outerEdge(a, frame)
  // Several staggered shelves replace the single flat table and sheer rim.
  const shift = Math.sin(a * 31) * 1.4 + Math.sin(a * 67 + 2) * 0.6
  const s = r - frame.edge + shift
  // 概念图是一座**管风琴石柱塔**：顶上一小级，然后一道 7 单位高的主墙直落，墙脚往海里
  // 才是几级低台阶。上一版把它切成三级等高的台阶，读成一片浅灰的铺路石。
  const radial =
    top -
    1.6 * smoothstep(s, -4.2, -3.4) -
    7.2 * smoothstep(s, 1.6, 2.6) -
    1.8 * smoothstep(s, 6.5, 7.3) -
    Math.max(0, top - 10.6 - 2.0) * smoothstep(r, frame.edge + 9 - shift, outer)
  // 朝沙滩一侧：东缘内 0.07 弧度是墙，墙脚接沙滩高度。
  const east = smoothstep(a, HEADLAND.east + 0.03, HEADLAND.east + 0.1)
  return THREE.MathUtils.lerp(Math.min(radial, 2.6), radial, east)
}

/** 石柱带：岬角的崖面与顶缘（内侧的草坡不立柱子）。 */
export function inColumnBand(angle: number, r: number, frame: HeadlandFrame): boolean {
  return headlandFactor(angle, r, frame) > 0.03 && r > frame.edge - 9
}

export interface Column {
  /** 截面（世界 x, z），逆时针。 */
  outline: Array<[number, number]>
  centre: [number, number]
  top: number
  base: number
  /** 柱头形态：0 平，1 斜，2 碗。 */
  cap: 0 | 1 | 2
  tilt: [number, number]
  /** 顶面长苔的程度 0～1。 */
  moss: number
  /** 整体明度系数（新熔岩的低崖比玄武岩柱黑得多），缺省 1。 */
  tone?: number
}

/** 用中垂线裁剪凸多边形（Sutherland–Hodgman 的半平面版）。保留离 `site` 更近的一侧。 */
function clipByBisector(
  polygon: Array<[number, number]>,
  site: [number, number],
  other: [number, number],
): Array<[number, number]> {
  const mx = (site[0] + other[0]) / 2,
    mz = (site[1] + other[1]) / 2
  const nx = other[0] - site[0],
    nz = other[1] - site[1]
  const side = (p: [number, number]) => (p[0] - mx) * nx + (p[1] - mz) * nz
  const out: Array<[number, number]> = []
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!,
      b = polygon[(i + 1) % polygon.length]!
    const sa = side(a),
      sb = side(b)
    if (sa <= 0) out.push(a)
    if (sa * sb < 0) {
      const t = sa / (sa - sb)
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
  }
  return out
}

/** 抖动六边形点阵上的 Voronoi 格子。`accept` 决定哪些点立柱子。 */
export function voronoiColumns(
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  spacing: number,
  salt: number,
  accept: (x: number, z: number) => boolean,
): Array<{ site: [number, number]; outline: Array<[number, number]>; seed: number }> {
  const rowStep = spacing * 0.866
  const rows = Math.ceil((bounds.maxZ - bounds.minZ) / rowStep) + 4
  const cols = Math.ceil((bounds.maxX - bounds.minX) / spacing) + 4
  const site = (i: number, j: number): [number, number] => {
    const seed = salt + i * 131.7 + j * 71.3
    return [
      bounds.minX -
        2 * spacing +
        (i + (j % 2) * 0.5) * spacing +
        (seedUnit(seed) - 0.5) * spacing * 0.5,
      bounds.minZ - 2 * rowStep + j * rowStep + (seedUnit(seed + 9.1) - 0.5) * rowStep * 0.5,
    ]
  }
  const result: Array<{ site: [number, number]; outline: Array<[number, number]>; seed: number }> =
    []
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const s = site(i, j)
      if (!accept(s[0], s[1])) continue
      let polygon: Array<[number, number]> = []
      for (let k = 0; k < 6; k++) {
        const t = (k / 6) * Math.PI * 2 + Math.PI / 6
        polygon.push([s[0] + Math.cos(t) * spacing * 1.6, s[1] + Math.sin(t) * spacing * 1.6])
      }
      for (let dj = -2; dj <= 2; dj++)
        for (let di = -2; di <= 2; di++) {
          if (!di && !dj) continue
          const ii = i + di,
            jj = j + dj
          if (ii < 0 || jj < 0 || ii >= cols || jj >= rows) continue
          polygon = clipByBisector(polygon, s, site(ii, jj))
        }
      // 缝：截面向中心收 5%，柱与柱之间留一道暗缝。
      const outline = polygon.map(
        ([x, z]) => [s[0] + (x - s[0]) * 0.95, s[1] + (z - s[1]) * 0.95] as [number, number],
      )
      if (outline.length >= 3) result.push({ site: s, outline, seed: salt + i * 17.3 + j * 5.9 })
    }
  return result
}

const COLOURS = {
  top: new THREE.Color(0x5e6368),
  topWarm: new THREE.Color(0x67645c),
  side: new THREE.Color(0x3d4045),
  wet: new THREE.Color(0x1b1c1f),
  moss: new THREE.Color(0x6b8642),
}

/**
 * 把一组柱子烘成一个网格（顶点色、面法线）。整片岬角一个网格、一个材质、一次绘制。
 *
 * 每个三角形按"期望朝向"（侧面朝外、柱头朝上）自动定绕序，不依赖截面是顺时针还是逆时针——
 * 绕序反了会被背面剔除，S1 的浪带就栽在这上面。
 */
export function columnGeometry(
  columns: readonly Column[],
  weathered = false,
): THREE.BufferGeometry {
  const positions: number[] = [],
    colors: number[] = []
  const tri = (
    p: ReadonlyArray<readonly [number, number, number]>,
    tones: readonly THREE.Color[],
    want: readonly [number, number, number],
  ) => {
    const [a, b, c] = p as [
      readonly [number, number, number],
      readonly [number, number, number],
      readonly [number, number, number],
    ]
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2]
    const vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2]
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx
    const order = nx * want[0] + ny * want[1] + nz * want[2] >= 0 ? [0, 1, 2] : [0, 2, 1]
    for (const k of order) {
      positions.push(...p[k]!)
      colors.push(tones[k]!.r, tones[k]!.g, tones[k]!.b)
    }
  }
  const sideTone = (y: number, column: Column) => {
    // 侧面：越往下越暗，水线以下近黑（湿岩）；靠柱头一段略亮（风化）。
    const t = THREE.MathUtils.clamp(
      (y - column.base) / Math.max(0.1, column.top - column.base),
      0,
      1,
    )
    return new THREE.Color()
      .copy(COLOURS.wet)
      .lerp(COLOURS.side, smoothstep(y, -0.4, 1.4))
      .multiplyScalar((0.92 + 0.16 * t) * (column.tone ?? 1))
  }
  for (const column of columns) {
    const n = column.outline.length
    const [cx, cz] = column.centre
    const topY = (x: number, z: number) =>
      column.cap === 1
        ? column.top + (x - cx) * column.tilt[0] + (z - cz) * column.tilt[1]
        : column.top
    const inset = weathered ? 0.94 + seedUnit(cx * 7.1 + cz) * 0.03 : 1
    const bevel = weathered ? Math.min(0.12, (column.top - column.base) * 0.06) : 0
    const low = sideTone(column.base, column)
    for (let i = 0; i < n; i++) {
      const [ax, az] = column.outline[i]!,
        [bx, bz] = column.outline[(i + 1) % n]!
      const at = topY(ax, az) - bevel,
        bt = topY(bx, bz) - bevel
      const out: [number, number, number] = [(ax + bx) / 2 - cx, 0, (az + bz) / 2 - cz]
      const ta = sideTone(at, column),
        tb = sideTone(bt, column)
      tri(
        [
          [ax, column.base, az],
          [bx, column.base, bz],
          [bx, bt, bz],
        ],
        [low, low, tb],
        out,
      )
      tri(
        [
          [ax, column.base, az],
          [bx, bt, bz],
          [ax, at, az],
        ],
        [low, tb, ta],
        out,
      )
    }
    if (weathered) {
      for (let i = 0; i < n; i++) {
        const [ax, az] = column.outline[i]!,
          [bx, bz] = column.outline[(i + 1) % n]!
        const ia: [number, number, number] = [
          cx + (ax - cx) * inset,
          topY(ax, az),
          cz + (az - cz) * inset,
        ]
        const ib: [number, number, number] = [
          cx + (bx - cx) * inset,
          topY(bx, bz),
          cz + (bz - cz) * inset,
        ]
        const oa: [number, number, number] = [ax, topY(ax, az) - bevel, az]
        const ob: [number, number, number] = [bx, topY(bx, bz) - bevel, bz]
        const shade = sideTone(column.top, column).multiplyScalar(1.1)
        const want: [number, number, number] = [(ax + bx) / 2 - cx, 1, (az + bz) / 2 - cz]
        tri([oa, ob, ib], [shade, shade, shade], want)
        tri([oa, ib, ia], [shade, shade, shade], want)
      }
    }
    // 柱头：扇形。碗状柱头的中心点压低。
    const seed = cx * 13.1 + cz * 7.7
    const rim = new THREE.Color()
      .copy(COLOURS.top)
      .lerp(COLOURS.topWarm, seedUnit(seed))
      .multiplyScalar(0.88 + 0.22 * seedUnit(seed + 3.3))
      .lerp(COLOURS.moss, column.moss)
      .multiplyScalar(column.tone ?? 1)
    const hollow = rim.clone().multiplyScalar(column.cap === 2 ? 0.62 : 1)
    const centreY = topY(cx, cz) - (column.cap === 2 ? 0.32 : 0)
    for (let i = 0; i < n; i++) {
      const [ax, az] = column.outline[i]!,
        [bx, bz] = column.outline[(i + 1) % n]!
      tri(
        [
          [cx, centreY, cz],
          [cx + (ax - cx) * inset, topY(ax, az), cz + (az - cz) * inset],
          [cx + (bx - cx) * inset, topY(bx, bz), cz + (bz - cz) * inset],
        ],
        [hollow, rim, rim],
        [0, 1, 0],
      )
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

export { SPACING as HEADLAND_SPACING }
