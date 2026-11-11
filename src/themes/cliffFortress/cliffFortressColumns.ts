import * as THREE from 'three'
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js'

import { seedUnit, smoothstep } from '../shared/proceduralMath'
// 直接读数据：地形模块引用本模块，反过来引用会成环。
import CLIFF_LAYOUT from './cliffFortressLayout.json'

const GROUND_Y = CLIFF_LAYOUT.groundY

/**
 * 崖壁：沿岸线堆起来的倒角石块。
 *
 * 概念图的崖是一整面由大石块咬合而成的岩体：石块宽窄不一、前后错落、上块比下块收进，
 * 块与块之间是阴影里的裂缝，一直到水边都是暖亮的石色，只在水线附近压暗。
 *
 * 第一版（R3 初稿）把每根柱子做成整根竖直的平面板，块间留缝露出背板——在游戏镜头下读成
 * 一排立着的木板，米白与橙黄交替很扎眼。这一版改成：
 *
 * - **石块是倒角的实心块**，不是平板：模板是一个八角都削掉的方块（凸包），再按种子
 *   扰动角点，做出几种形变；每块按实例缩放、偏转、微倾。
 * - **块与块咬合**：沿岸方向每块比槽位宽 15～40%，上下相邻块互相压一截，没有漏光的缝，
 *   裂缝只剩倒角形成的阴影。
 * - **上块收进、偶尔探出**：层理是真实的台阶。
 * - **颜色**：暖砂岩为主，间以灰白、橙色地衣；只有最底一块压暗，水线附近是湿岩。
 *
 * 全岛几百块石头只用几次绘制：每种形变一个 `InstancedMesh`，颜色走实例色。
 *
 * 1.18.3（2026-11-11，用户要求）：**块更大、层更少、数量更少**——槽位从 2.2～4.6 放宽到 3.2～6.0，
 * 每层高度从 2.4～3.8 加到 3.6～5.2（整面崖从四五层减到两三层），一层最多拆两块（原来最多三块），
 * 零碎小石减半。全岛石块约 1500 → 600，崖壁三角面约 7.6 万 → 3 万。咬合、收进、配色的规矩不变。
 */

export interface ColumnSite {
  a: readonly [number, number]
  b: readonly [number, number]
  na: readonly [number, number]
  nb: readonly [number, number]
  rim: number
  head: number
}

export interface RockChunk {
  position: readonly [number, number, number]
  /** 沿岸、竖直、向外三个方向的尺寸。 */
  size: readonly [number, number, number]
  /** 石块局部坐标系：x 沿岸、y 向上、z 向外（已含偏转与微倾）。 */
  quaternion: readonly [number, number, number, number]
  variant: number
  tint: THREE.Color
  /** 卡在崖面或岩架上的零碎小石（不参与"堆顶"的计算）。 */
  debris?: boolean
  /** 石块堆里的第几层（从下往上，0 起）。 */
  level?: number
}

export interface Column {
  site: ColumnSite
  width: number
  exposure: number
  /** 从下往上。 */
  chunks: RockChunk[]
}

export const COLUMN_FOOT_Y = -1.6
/** 湾头度超过这个就不堆石块。与沙滩（湾头度 ≥ 0.5）两端重叠，读成沙滩两头的礁石。 */
export const COLUMN_HEAD_LIMIT = 0.7
export const ROCK_VARIANTS = 8

const WINDWARD = new THREE.Vector2(0.8, -0.6).normalize()

const PALETTE = [
  new THREE.Color(0xd9b78a), // 暖砂岩
  new THREE.Color(0xcfa373), // 深一点的砂岩
  new THREE.Color(0xdcc7a6), // 米白
  new THREE.Color(0xc2b3a0), // 灰白
  new THREE.Color(0xd3a877), // 偏暖的砂岩
]
/** 橙色地衣只作斑：少数块往它靠一半，不整块刷成橙色。 */
const LICHEN = new THREE.Color(0xd08c4c)

export function columnWidth(seed: number): number {
  const u = seedUnit(seed)
  return 3.2 + 2.8 * u * u * (3 - 2 * u)
}

const UP = new THREE.Vector3(0, 1, 0)

/** 一个槽位上的石块堆。 */
export function layoutColumn(site: ColumnSite, width: number, maxTop = Infinity): Column {
  const mx = (site.a[0] + site.b[0]) / 2,
    mz = (site.a[1] + site.b[1]) / 2
  const seed = mx * 1.37 + mz * 2.91
  const along = new THREE.Vector3(site.b[0] - site.a[0], 0, site.b[1] - site.a[1]).normalize()
  const normal = new THREE.Vector3(site.na[0] + site.nb[0], 0, site.na[1] + site.nb[1])
  normal.addScaledVector(along, -normal.dot(along)).normalize()
  const exposure = smoothstep(normal.x * WINDWARD.x + normal.z * WINDWARD.y, 0.05, 0.75)
  const relief = Math.max(0, (site.rim - COLUMN_FOOT_Y) / (GROUND_Y - COLUMN_FOOT_Y))

  // 整堆的外凸厚度：迎浪侧更厚。
  const thickness = (1.5 + 1.1 * seedUnit(seed + 1.1) + 0.8 * exposure) * Math.max(0.55, relief)
  // 堆顶：约八成藏在崖沿下面（草一直长到崖边、崖沿是草的边），
  // 两成高出崖沿 0.2～0.6，成为崖边偶尔露出的一块岩板。若每块都齐着崖沿，
  // 浅色的块顶会沿岸连成一圈"马路牙子"，把草地框起来。
  const lift = seedUnit(seed + 2.3)
  const top = Math.min(
    maxTop,
    site.rim + (lift > 0.8 ? 0.2 + (lift - 0.8) * 2 : -0.2 - lift * 1.1) * relief,
  )
  const span = top - COLUMN_FOOT_Y
  const count = Math.max(1, Math.round(span / (3.6 + seedUnit(seed + 3.7) * 1.6)))
  const weights: number[] = []
  for (let k = 0; k < count; k++) weights.push(0.7 + seedUnit(seed + 5.1 + k * 1.3) * 0.6)
  const total = weights.reduce((sum, value) => sum + value, 0)

  const base = PALETTE[Math.floor(seedUnit(seed + 7.9) * PALETTE.length)]!
  const chunks: RockChunk[] = []
  const basis = new THREE.Matrix4()
  const x = new THREE.Vector3()
  x.crossVectors(UP, normal)
  basis.makeBasis(x, UP, normal)
  const facing = new THREE.Quaternion().setFromRotationMatrix(basis)
  const orient = (s: number, pitch: number, yaw: number, roll: number) => {
    const q = facing.clone()
    q.multiply(
      new THREE.Quaternion().setFromEuler(
        new THREE.Euler(
          (seedUnit(s) - 0.5) * pitch,
          (seedUnit(s + 0.37) - 0.5) * yaw,
          (seedUnit(s + 0.71) - 0.5) * roll,
        ),
      ),
    )
    return [q.x, q.y, q.z, q.w] as const
  }
  let bottom = COLUMN_FOOT_Y
  let recede = 0
  for (let k = 0; k < count; k++) {
    const h = (span * weights[k]!) / total
    const s = seed + 11 + k * 4.3
    if (k > 0) recede += seedUnit(s) < 0.2 ? -0.15 : 0.12 + seedUnit(s + 0.7) * 0.3
    // 一层是一整块大石，约三成拆成两块宽窄不一的：接缝不再整齐地落在槽位边上。
    const pieces = 1 + (seedUnit(s + 9.1) < 0.32 ? 1 : 0)
    const shares: number[] = []
    for (let p = 0; p < pieces; p++) shares.push(0.6 + seedUnit(s + 10.3 + p) * 0.8)
    const shareTotal = shares.reduce((sum, value) => sum + value, 0)
    let cursor = -width / 2
    for (let p = 0; p < pieces; p++) {
      const ps = s + p * 17.9
      const pieceWidth = (width * shares[p]!) / shareTotal
      const centreAlong = cursor + pieceWidth / 2 + (seedUnit(ps + 1.9) - 0.5) * 0.5
      cursor += pieceWidth
      // 每块自己的高矮、进出与歪斜：参差不齐靠的是这些各不相同。
      const pieceHeight = h * (0.88 + seedUnit(ps + 2.3) * 0.42)
      const depth = Math.max(0.8, thickness - recede + (seedUnit(ps + 2.9) - 0.5) * 1.1)
      // 石块内侧压进岛里 0.7，与背板、平顶边缘重叠，永远不露缝。
      const out = depth / 2 - 0.7 - recede * 0.3 + (seedUnit(ps + 3.3) - 0.5) * 0.35
      // 有封顶（桥下）时，单块也不许冒过封顶：拆块后各块高矮不一，只压堆顶压不住。
      const cappedHeight = Math.max(0.4, Math.min(pieceHeight, (maxTop - bottom + 0.5) / 1.12))
      // 最底一层一律从柱脚起：上下错位只给上面几层，水线附近不能露出空当。
      let centreY =
        k === 0
          ? COLUMN_FOOT_Y - 0.1 + (cappedHeight * 1.12) / 2
          : bottom + h / 2 + (seedUnit(ps + 3.9) - 0.5) * 0.3 * h
      centreY = Math.min(centreY, maxTop - (cappedHeight * 1.12) / 2)
      const centre = new THREE.Vector3(mx, centreY, mz)
        .addScaledVector(normal, out)
        .addScaledVector(along, centreAlong)
      const tint = base.clone()
      tint.multiplyScalar(0.86 + seedUnit(ps + 5.7) * 0.22)
      if (seedUnit(ps + 6.1) > 0.8) tint.lerp(LICHEN, 0.4)
      // 只有最底一层压暗：水线附近常年湿。
      if (k === 0) tint.multiplyScalar(0.62 + 0.25 * smoothstep(bottom + h, 1.5, 4))
      chunks.push({
        position: [centre.x, centre.y, centre.z],
        // 沿岸比所占份额宽（与相邻咬合），竖直多压一截（上下咬合）。
        size: [pieceWidth * (1.2 + seedUnit(ps + 7.3) * 0.3), cappedHeight * 1.12, depth],
        quaternion: orient(ps + 4.1, 0.34, 0.6, 0.3),
        variant: Math.floor(seedUnit(ps + 8.9) * ROCK_VARIANTS),
        tint,
        level: k,
      })
    }
    bottom += h
  }
  // 零碎小石：卡在崖面上、停在岩架上，打破成排的块面。
  const debris = Math.floor(seedUnit(seed + 21.7) * 1.5)
  for (let d = 0; d < debris; d++) {
    const ds = seed + 23 + d * 7.7
    const size = 0.45 + seedUnit(ds) * 0.75
    const y = COLUMN_FOOT_Y + 0.6 + seedUnit(ds + 1.1) * (span - 1.2)
    const centre = new THREE.Vector3(mx, y, mz)
      .addScaledVector(normal, thickness * (0.45 + seedUnit(ds + 1.7) * 0.4) - 0.5)
      .addScaledVector(along, (seedUnit(ds + 2.3) - 0.5) * width)
    const tint = base.clone().multiplyScalar(0.8 + seedUnit(ds + 2.9) * 0.25)
    if (y < 1.5) tint.multiplyScalar(0.7)
    chunks.push({
      position: [centre.x, centre.y, centre.z],
      size: [
        size * (0.8 + seedUnit(ds + 3.3) * 0.6),
        size * (0.6 + seedUnit(ds + 3.7) * 0.5),
        size * (0.8 + seedUnit(ds + 4.1) * 0.5),
      ],
      quaternion: orient(ds + 4.7, 1.2, 3.1, 1.2),
      variant: Math.floor(seedUnit(ds + 5.3) * ROCK_VARIANTS),
      tint,
      debris: true,
    })
  }
  return { site, width, exposure, chunks }
}

export function layoutColumns(
  outline: ReadonlyArray<readonly [number, number]>,
  normals: ReadonlyArray<readonly [number, number]>,
  rims: readonly number[],
  heads: readonly number[],
  salt: number,
  /** 某处石块堆顶的上限（桥面下方要压低，否则石块会顶穿桥面）。 */
  maxTopAt: (x: number, z: number) => number = () => Infinity,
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
    if (Math.max(mid.head, start.head, end.head) > COLUMN_HEAD_LIMIT) continue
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
        maxTopAt(mid.point[0], mid.point[1]),
      ),
    )
  }
  return columns
}

/**
 * 石块模板：单位方块八个角各削成三个点（深浅不一的倒角，部分角整个塌进去），
 * 面上再鼓出几个点，
 * 做出不规整的块。顶面略亮、底面暗，靠顶点色给一点体积感；实例色再乘上去。
 */
export function rockChunkGeometry(variant: number): THREE.BufferGeometry {
  const points: THREE.Vector3[] = []
  const r = (k: number) => seedUnit(variant * 31.7 + k * 5.3)
  let n = 0
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      for (const sz of [-1, 1]) {
        // 每个角削得深浅不一，约两成的角整个塌进去（像断掉一块）。
        const broken = r(n * 7 + 1) < 0.22
        const pull = broken ? 0.62 + r(n * 7 + 2) * 0.15 : 0.9 + r(n * 7 + 2) * 0.18
        const corner = new THREE.Vector3(
          sx * 0.5 * pull * (0.9 + r(n * 7 + 3) * 0.2),
          sy * 0.5 * pull * (0.9 + r(n * 7 + 4) * 0.2),
          sz * 0.5 * pull * (0.9 + r(n * 7 + 5) * 0.2),
        )
        const cut = 0.06 + r(n * 7 + 6) * 0.26
        points.push(
          corner.clone().setX(corner.x - sx * cut),
          corner.clone().setY(corner.y - sy * cut * (0.6 + r(n * 7 + 7) * 0.8)),
          corner.clone().setZ(corner.z - sz * cut),
        )
        n++
      }
  // 面上再鼓出几个点：大平面被打碎成几块朝向不同的小面。
  for (let k = 0; k < 6; k++) {
    const axis = k % 3
    const sign = k < 3 ? 1 : -1
    const bulge = new THREE.Vector3(
      (r(100 + k * 3) - 0.5) * 0.5,
      (r(101 + k * 3) - 0.5) * 0.5,
      (r(102 + k * 3) - 0.5) * 0.5,
    )
    bulge.setComponent(axis, sign * (0.47 + r(120 + k) * 0.08))
    points.push(bulge)
  }
  const geometry = new ConvexGeometry(points)
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const colors: number[] = []
  for (let i = 0; i < position.count; i++) {
    const up = normal.getY(i)
    const shade = up > 0.6 ? 1.1 : up < -0.6 ? 0.6 : 0.88 + 0.12 * (position.getY(i) + 0.5)
    colors.push(shade, shade, shade)
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  return geometry
}

/** 把一批石块建成按形变分组的实例化网格（每种形变一次绘制）。 */
export function buildRockWall(
  chunks: readonly RockChunk[],
  material: THREE.Material,
  name = '崖壁石块',
): THREE.InstancedMesh[] {
  const meshes: THREE.InstancedMesh[] = []
  const matrix = new THREE.Matrix4()
  const position = new THREE.Vector3()
  const quaternion = new THREE.Quaternion()
  const scale = new THREE.Vector3()
  for (let variant = 0; variant < ROCK_VARIANTS; variant++) {
    const own = chunks.filter((chunk) => chunk.variant === variant)
    if (own.length === 0) continue
    const mesh = new THREE.InstancedMesh(rockChunkGeometry(variant), material, own.length)
    mesh.name = `${name}/${variant}`
    own.forEach((chunk, i) => {
      position.fromArray(chunk.position)
      quaternion.fromArray(chunk.quaternion)
      scale.fromArray(chunk.size)
      mesh.setMatrixAt(i, matrix.compose(position, quaternion, scale))
      mesh.setColorAt(i, chunk.tint)
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.castShadow = true
    mesh.receiveShadow = true
    meshes.push(mesh)
  }
  return meshes
}
