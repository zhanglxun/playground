import * as THREE from 'three'

import { seedUnit, smoothstep } from '../shared/proceduralMath'

/**
 * 崖壁石柱：概念图里崖壁"好看"的第一来源。
 *
 * 概念图的崖不是一面平滑的墙，而是一根根竖向石柱并排拼起来的：柱宽不等、前后错进错出、
 * 顶部参差；每根柱子又被横向节理切成几块，上块比下块内收，节理处是**真实的台阶**，
 * 不是画上去的线。旧实机正是"平面上画横带"，一眼就是一圈石帽。
 *
 * 这里的做法：R1 的平滑扫掠崖面留作**背板**（保证平顶与水面之间永远封闭），前面沿岸线
 * 立一排倒角石块。石块全部由位置决定（`seedUnit` 取位置哈希），同一处每次构建都一样。
 *
 * - **柱宽**：1.4～4 单位，按位置取值，不等宽。
 * - **错位**：每根柱整体外凸量各不相同；迎浪的东北外岸更突出，湾里收着。
 * - **参差的崖沿**：柱顶在崖沿上下浮动，高于崖沿的露出一块顶板，低于的让背板露出来。
 * - **节理台阶**：柱子切成 2～4 块，每块比下面一块内收（偶尔反而探出），块顶就是一道岩架。
 * - **风化钝边**：外侧两条竖棱倒角，块顶一圈倒角；低多边形下这就是"钝边"。
 * - **色彩**：每块一个底色（浅灰 / 暖黄 / 橙色地衣 / 米白），块顶更亮；
 *   越往下越暗，水线附近是近黑的湿岩。
 */

export interface ColumnSite {
  /** 轮廓上柱子的两个端点（柱内侧沿轮廓走）与各自的外法线。 */
  a: readonly [number, number]
  b: readonly [number, number]
  na: readonly [number, number]
  nb: readonly [number, number]
  /** 这一段崖沿的高度（湾头以外都是地面高度）。 */
  rim: number
  /** 湾头度：0 为普通崖岸，接近 1 为湾头缓坡。 */
  head: number
}

export interface ColumnBlock {
  bottom: number
  top: number
  /** 外凸量：从轮廓向外的距离。 */
  depth: number
  /** 沿岸线两侧各收进多少，节理处看得出上下两块不是一整根。 */
  inset: number
  tint: THREE.Color
}

export interface Column {
  site: ColumnSite
  width: number
  /** 迎浪程度 0～1。 */
  exposure: number
  blocks: ColumnBlock[]
}

/** 石柱埋到水下多深：近岸海床约 -1.1，这里再往下一点。 */
export const COLUMN_FOOT_Y = -1.6
/** 柱内侧往岛里压多少：和背板、平顶边缘重叠，永远不留缝。 */
const BACK = 0.4
const CHAMFER = 0.2
/** 湾头度超过这个就不立石柱（那里是缓坡和沙滩）。 */
export const COLUMN_HEAD_LIMIT = 0.45

/** 迎浪方向：概念图里右侧（+x）与远端（-z）外海浪最大。 */
const WINDWARD = new THREE.Vector2(0.8, -0.6).normalize()

const PALETTE = [
  new THREE.Color(0xc9bca3), // 浅灰
  new THREE.Color(0xc59c69), // 暖黄
  new THREE.Color(0xc98a4a), // 橙色地衣
  new THREE.Color(0xd8cbb0), // 米白
  new THREE.Color(0xb38d67), // 赭
]
const WET = new THREE.Color(0x3f3b43)

/** 柱宽序列：按弧长位置取值的 1.4～4，偏向 2～3。 */
export function columnWidth(seed: number): number {
  const u = seedUnit(seed)
  return 1.4 + 2.6 * u * u * (3 - 2 * u)
}

/** 一根柱子的块：柱高按崖沿到柱脚的实际落差等比缩放，湾头附近的矮崖也成立。 */
export function layoutColumn(site: ColumnSite, width: number): Column {
  const mx = (site.a[0] + site.b[0]) / 2,
    mz = (site.a[1] + site.b[1]) / 2
  const seed = mx * 1.37 + mz * 2.91
  const nx = site.na[0] + site.nb[0],
    nz = site.na[1] + site.nb[1]
  const nl = Math.hypot(nx, nz) || 1
  const exposure = smoothstep((nx * WINDWARD.x + nz * WINDWARD.y) / nl, 0.05, 0.75)
  const relief = (site.rim - COLUMN_FOOT_Y) / (8 - COLUMN_FOOT_Y)
  // 外凸量：基础 0.9～1.8，迎浪再加，矮崖按比例收。
  const depth = (0.9 + 0.9 * seedUnit(seed + 1.1) + 0.7 * exposure) * Math.max(0.55, relief)
  // 柱顶：多数略低于崖沿（露出背板上沿），约三成高出崖沿成一块顶板。
  const topOffset = (seedUnit(seed + 2.3) - 0.7) * (1.7 + exposure * 0.8) * relief
  const top = site.rim + topOffset
  const blockCount = 2 + Math.floor(seedUnit(seed + 3.7) * 2.99)
  // 节理位置不等分：随机权重累加后归一。
  const weights: number[] = []
  for (let k = 0; k < blockCount; k++) weights.push(0.55 + seedUnit(seed + 5.1 + k * 1.3))
  const total = weights.reduce((sum, value) => sum + value, 0)
  const blocks: ColumnBlock[] = []
  let bottom = COLUMN_FOOT_Y
  let blockDepth = depth
  const baseTint = PALETTE[Math.floor(seedUnit(seed + 7.9) * PALETTE.length)]!
  for (let k = 0; k < blockCount; k++) {
    const blockTop =
      k === blockCount - 1 ? top : bottom + ((top - COLUMN_FOOT_Y) * weights[k]!) / total
    if (k > 0) {
      // 上块内收 0.12～0.45；约两成反而探出一点——节理不是一道整齐的退台。
      const step = seedUnit(seed + 11.3 + k * 2.1)
      blockDepth += step < 0.2 ? 0.14 : -(0.12 + step * 0.33)
      blockDepth = Math.max(0.35, blockDepth)
    }
    const tint = baseTint.clone()
    // 同一根柱子里逐块小幅色差；越往上越容易长地衣。
    tint.multiplyScalar(0.9 + seedUnit(seed + 13.7 + k) * 0.18)
    if (k >= blockCount - 2 && seedUnit(seed + 17.3 + k) > 0.62) tint.lerp(PALETTE[2]!, 0.45)
    blocks.push({
      bottom,
      top: blockTop,
      depth: blockDepth,
      inset: k * 0.06 + seedUnit(seed + 19.1 + k) * 0.08,
      tint,
    })
    bottom = blockTop
  }
  return { site, width, exposure, blocks }
}

/** 沿闭合轮廓按弧长切柱。轮廓点、外法线、崖沿高度、湾头度按同一下标给。 */
export function layoutColumns(
  outline: ReadonlyArray<readonly [number, number]>,
  normals: ReadonlyArray<readonly [number, number]>,
  rims: readonly number[],
  heads: readonly number[],
  salt: number,
): Column[] {
  const count = outline.length
  const cumulative = [0]
  for (let i = 0; i < count; i++) {
    const [ax, az] = outline[i]!,
      [bx, bz] = outline[(i + 1) % count]!
    cumulative.push(cumulative[i]! + Math.hypot(bx - ax, bz - az))
  }
  const perimeter = cumulative[count]!
  const sample = (s: number) => {
    const wrapped = ((s % perimeter) + perimeter) % perimeter
    let i = 0
    while (i < count - 1 && cumulative[i + 1]! <= wrapped) i++
    const t = (wrapped - cumulative[i]!) / (cumulative[i + 1]! - cumulative[i]! || 1)
    const j = (i + 1) % count
    const lerp = (p: number, q: number) => p + (q - p) * t
    const nx = lerp(normals[i]![0], normals[j]![0]),
      nz = lerp(normals[i]![1], normals[j]![1])
    const nl = Math.hypot(nx, nz) || 1
    return {
      point: [lerp(outline[i]![0], outline[j]![0]), lerp(outline[i]![1], outline[j]![1])] as const,
      normal: [nx / nl, nz / nl] as const,
      rim: lerp(rims[i]!, rims[j]!),
      head: lerp(heads[i]!, heads[j]!),
    }
  }
  // 先按位置哈希排出宽度序列，最后一根把余量吃掉，首尾刚好接上。
  const widths: number[] = []
  let covered = 0
  while (covered < perimeter) {
    const width = columnWidth(salt + widths.length * 3.17)
    widths.push(width)
    covered += width
  }
  const scale = perimeter / covered
  const columns: Column[] = []
  let s = 0
  for (const raw of widths) {
    const width = raw * scale
    const start = sample(s),
      end = sample(s + width),
      mid = sample(s + width / 2)
    s += width
    if (
      mid.head > COLUMN_HEAD_LIMIT ||
      start.head > COLUMN_HEAD_LIMIT ||
      end.head > COLUMN_HEAD_LIMIT
    )
      continue
    columns.push(
      layoutColumn(
        {
          a: start.point,
          b: end.point,
          na: start.normal,
          nb: end.normal,
          rim: mid.rim,
          head: mid.head,
        },
        width,
      ),
    )
  }
  return columns
}

/** 往几何里压一个三角形；绕向按"背离参考点"摆正，法线一律朝外。 */
function pushTriangle(
  positions: number[],
  colors: number[],
  p: THREE.Vector3,
  q: THREE.Vector3,
  r: THREE.Vector3,
  outwardFrom: THREE.Vector3,
  colour: THREE.Color,
): void {
  const normal = new THREE.Vector3().subVectors(q, p).cross(new THREE.Vector3().subVectors(r, p))
  if (normal.lengthSq() < 1e-10) return
  const centre = new THREE.Vector3().add(p).add(q).add(r).divideScalar(3)
  const flip = normal.dot(centre.sub(outwardFrom)) < 0
  for (const v of flip ? [p, r, q] : [p, q, r]) {
    positions.push(v.x, v.y, v.z)
    colors.push(colour.r, colour.g, colour.b)
  }
}

/** 按高度压暗：水线附近近黑，往上约 3 单位回到本色。 */
export function columnShade(y: number, base: THREE.Color, out = new THREE.Color()): THREE.Color {
  out.copy(WET).lerp(base, smoothstep(y, 0.3, 3.4))
  // 中段略暗、上段略亮：整面崖有一个从下到上的明度爬升。
  return out.multiplyScalar(0.86 + 0.2 * smoothstep(y, 2, 8))
}

/** 一块石头的截面：内侧两点压进岛里，外侧两个角倒掉。 */
function blockSection(site: ColumnSite, block: ColumnBlock): THREE.Vector2[] {
  const tx = site.b[0] - site.a[0],
    tz = site.b[1] - site.a[1]
  const tl = Math.hypot(tx, tz) || 1
  const ux = tx / tl,
    uz = tz / tl
  const inset = Math.min(block.inset, tl * 0.2)
  const a = [site.a[0] + ux * inset, site.a[1] + uz * inset]
  const b = [site.b[0] - ux * inset, site.b[1] - uz * inset]
  const aIn = new THREE.Vector2(a[0]! - site.na[0] * BACK, a[1]! - site.na[1] * BACK)
  const bIn = new THREE.Vector2(b[0]! - site.nb[0] * BACK, b[1]! - site.nb[1] * BACK)
  const aOut = new THREE.Vector2(a[0]! + site.na[0] * block.depth, a[1]! + site.na[1] * block.depth)
  const bOut = new THREE.Vector2(b[0]! + site.nb[0] * block.depth, b[1]! + site.nb[1] * block.depth)
  const c = Math.min(CHAMFER, block.depth * 0.3, tl * 0.2)
  const along = bOut.clone().sub(aOut).normalize()
  const downA = aOut.clone().sub(aIn).normalize()
  const downB = bOut.clone().sub(bIn).normalize()
  return [
    aIn,
    bIn,
    bOut.clone().addScaledVector(downB, -c),
    bOut.clone().addScaledVector(along, -c),
    aOut.clone().addScaledVector(along, c),
    aOut.clone().addScaledVector(downA, -c),
  ]
}

/** 把整排石柱建成一份几何（非索引，逐面平直着色、逐面上色）。 */
export function buildColumns(columns: readonly Column[]): THREE.BufferGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const colour = new THREE.Color()
  const v = (p: THREE.Vector2, y: number) => new THREE.Vector3(p.x, y, p.y)
  for (const column of columns) {
    for (const block of column.blocks) {
      const section = blockSection(column.site, block)
      const centre2 = section
        .reduce((sum, p) => sum.add(p), new THREE.Vector2())
        .divideScalar(section.length)
      const height = block.top - block.bottom
      const bevel = Math.min(CHAMFER, height * 0.3)
      const shoulder = block.top - bevel
      const cap = section.map((p) =>
        p.clone().lerp(centre2, Math.min(0.35, bevel / Math.max(0.5, block.depth))),
      )
      const centre = new THREE.Vector3(centre2.x, (block.bottom + block.top) / 2, centre2.y)
      const n = section.length
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        // 侧面：颜色按面中心的高度压暗。
        columnShade((block.bottom + shoulder) / 2, block.tint, colour)
        pushTriangle(
          positions,
          colors,
          v(section[i]!, block.bottom),
          v(section[j]!, block.bottom),
          v(section[j]!, shoulder),
          centre,
          colour,
        )
        pushTriangle(
          positions,
          colors,
          v(section[i]!, block.bottom),
          v(section[j]!, shoulder),
          v(section[i]!, shoulder),
          centre,
          colour,
        )
        // 倒角：比侧面略亮，受光的钝边。
        columnShade(block.top, block.tint, colour).multiplyScalar(1.06)
        pushTriangle(
          positions,
          colors,
          v(section[i]!, shoulder),
          v(section[j]!, shoulder),
          v(cap[j]!, block.top),
          centre,
          colour,
        )
        pushTriangle(
          positions,
          colors,
          v(section[i]!, shoulder),
          v(cap[j]!, block.top),
          v(cap[i]!, block.top),
          centre,
          colour,
        )
      }
      // 块顶：最亮，是一道岩架。
      columnShade(block.top, block.tint, colour).multiplyScalar(1.12)
      const capCentre = new THREE.Vector3(centre2.x, block.top, centre2.y)
      const below = new THREE.Vector3(centre2.x, block.top - 1, centre2.y)
      for (let i = 0; i < n; i++)
        pushTriangle(
          positions,
          colors,
          capCentre,
          v(cap[i]!, block.top),
          v(cap[(i + 1) % n]!, block.top),
          below,
          colour,
        )
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}
