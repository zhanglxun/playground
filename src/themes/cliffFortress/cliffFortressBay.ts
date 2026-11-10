import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

import { nearestOnPolyline } from '../shared/polygonField'
import { seedUnit } from '../shared/proceduralMath'
import { ROCK_VARIANTS, type RockChunk } from './cliffFortressColumns'
import { GROUND_Y, BEACH_TOP_Y, bayHeadWeight } from './cliffFortressLand'
import { CLIFF_LAYOUT } from './cliffFortressTerrain'

/**
 * 湾头度假区：沙滩、石砌码头台、小船、遮阳伞与躺椅、棕榈。
 *
 * 概念图的视觉中心：村落顺着缓坡落到一弯沙滩，沙滩东头靠着崖脚有一座石砌码头台，几条小船
 * 泊在玉绿色的浅湾里，沙滩上撑着几把遮阳伞。R2b 已经把湾头的地形降下来了，这里只放东西。
 *
 * - **沙滩**铺在 `bay.beachInnerEdge`（崖沿/坡脚）与 `bay.beachWetEdge`（水线）之间，
 *   再往外没入水下一截，从水面看得到沙底；只在湾头度够高的那段铺，两端交给礁石。
 * - **码头台**（`bay.harbor`）：方整的石砌平台，平顶正好在 `PIER_TOP_Y`，是海防打捞码头
 *   （码头位 dock-1）的地基；台脚有几块抛石护脚。原先那道伸进湾里的乱石堤撤掉了。
 * - 小船避开 `bay.boatWaterCenter` 与进湾航道——那是留给以后会动的船的。
 */

const INNER: readonly (readonly number[])[] = CLIFF_LAYOUT.bay.beachInnerEdge
const WET: readonly (readonly number[])[] = CLIFF_LAYOUT.bay.beachWetEdge

/** 沙滩只铺在湾头度不低于这个值的那段。 */
export const BEACH_MIN_WEIGHT = 0.5

const DRY_SAND = new THREE.Color(0xe9d5a4)
const WET_SAND = new THREE.Color(0xcdb487)
const SUNK_SAND = new THREE.Color(0xb8a57f)

/** 沙滩内缘上第 i 点的湾头度与崖沿高度。 */
export function beachProfile(i: number): { weight: number; rim: number } {
  const [x, z] = INNER[i]!
  const weight = bayHeadWeight(nearestOnPolyline(x!, z!, INNER).t)
  return { weight, rim: GROUND_Y - (GROUND_Y - BEACH_TOP_Y) * weight }
}

/** 沙滩：每个内缘点往水线方向扫四排——坡脚、干沙、水线、水下。 */
export function buildBeach(): THREE.BufferGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const rows = 4
  const count = Math.min(INNER.length, WET.length)
  const weights: number[] = []
  for (let i = 0; i < count; i++) {
    const { weight, rim } = beachProfile(i)
    weights.push(weight)
    const [ix, iz] = INNER[i]!
    const [wx, wz] = WET[i]!
    let dx = wx! - ix!,
      dz = wz! - iz!
    const length = Math.hypot(dx, dz) || 1
    dx /= length
    dz /= length
    // 沙滩内缘最高到 1.2：两端崖沿还有 3～4 高，沙若一直铺上去会顺着崖面爬成一道陡坡，
    // 读成几级浅色台阶。更高的部分交给崖面石块。
    const top = Math.min(rim, 1.2)
    const points: Array<[number, number, number, THREE.Color]> = [
      [ix! - dx * 0.2, top + 0.03, iz! - dz * 0.2, DRY_SAND],
      [ix! + (wx! - ix!) * 0.55, (top + 0.12) / 2 + 0.05, iz! + (wz! - iz!) * 0.55, DRY_SAND],
      [wx!, 0.06, wz!, WET_SAND],
      [wx! + dx * 3, -1.1, wz! + dz * 3, SUNK_SAND],
    ]
    for (const [x, y, z, colour] of points) {
      positions.push(x, y, z)
      const c = colour.clone().multiplyScalar(0.96 + seedUnit(x * 3.1 + z * 1.3) * 0.06)
      colors.push(c.r, c.g, c.b)
    }
  }
  for (let i = 0; i < count - 1; i++) {
    if (weights[i]! < BEACH_MIN_WEIGHT || weights[i + 1]! < BEACH_MIN_WEIGHT) continue
    for (let r = 0; r < rows - 1; r++) {
      const a = i * rows + r,
        b = (i + 1) * rows + r
      indices.push(a, b, b + 1, a, b + 1, a + 1)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  // 绕向不定：按第一块面的法线朝上摆正。
  geometry.computeVertexNormals()
  const normal = geometry.getAttribute('normal')
  const firstUsed = indices[0] ?? 0
  if (normal.getY(firstUsed) < 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const swap = indices[i + 1]!
      indices[i + 1] = indices[i + 2]!
      indices[i + 2] = swap
    }
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
  }
  return geometry
}

/** 沙滩的平面轮廓（内缘 + 反向水线），海岸距离场把它算作陆地，冲刷带从水线起。 */
export function beachOutline(): Array<[number, number]> {
  const inner: Array<[number, number]> = []
  const wet: Array<[number, number]> = []
  for (let i = 0; i < Math.min(INNER.length, WET.length); i++) {
    if (beachProfile(i).weight < BEACH_MIN_WEIGHT) continue
    inner.push([INNER[i]![0]!, INNER[i]![1]!])
    wet.push([WET[i]![0]!, WET[i]![1]!])
  }
  return [...inner, ...wet.reverse()]
}

// ---------------------------------------------------------------------------------------------
// 打捞码头的石砌码头台（2026-11-10 用户决定：海防码头位 dock-1 从西北崖顶挪到湾头东角）。
// ---------------------------------------------------------------------------------------------

const PIER_STONE = [0xcdbfa6, 0xc4b394, 0xd6c9ae].map((c) => new THREE.Color(c))
/** 码头台顶面高度（世界 y）。海防码头位的台面高 = 这里（`GROUND_Y + pad.lift`），见 `defensePads.ts`。 */
export const PIER_TOP_Y = 1.15

/**
 * 码头台：一块方整的石砌台子，背靠湾头东角的崖脚、西北角挨着沙滩尽头，正面朝 `heading`
 * 伸进湾里。码头位（建好后是小码头 → 船坞 → 港务站）坐在台面正中，木栈桥从台子正面接出去。
 *
 * 局部坐标：`u` 沿 `heading`（朝水为正），`v` 是 `heading` 逆时针转 90°（与码头模型的局部 +z
 * 同向——渲染器按 `rotation.y = atan2(-dz, dx)` 摆模型，局部 +z 落在世界 (-dz, dx)）。
 * 台面范围：`u ∈ [-back, front]`、`v ∈ [-half, half]`。
 */
export const HARBOR = (() => {
  const h = CLIFF_LAYOUT.bay.harbor
  const length = Math.hypot(h.heading[0]!, h.heading[1]!) || 1
  return {
    x: h.centre[0]!,
    z: h.centre[1]!,
    heading: [h.heading[0]! / length, h.heading[1]! / length] as const,
    back: h.back,
    front: h.front,
    half: h.half,
    top: PIER_TOP_Y,
  }
})()

/** 世界坐标 → 码头台局部 (u, v)。 */
export function harborLocal(x: number, z: number): [number, number] {
  const [dx, dz] = HARBOR.heading
  const ox = x - HARBOR.x,
    oz = z - HARBOR.z
  return [ox * dx + oz * dz, -ox * dz + oz * dx]
}

/** 码头台局部 (u, v) → 世界坐标。 */
export function harborWorld(u: number, v: number): [number, number] {
  const [dx, dz] = HARBOR.heading
  return [HARBOR.x + u * dx - v * dz, HARBOR.z + u * dz + v * dx]
}

/** 台子正面往外保留多远的水面：栈桥（模型里最长伸到 ~5.8）+ 下水点（离台心 ≤ 8）+ 艇身。 */
const HARBOR_REACH = 7.5

/**
 * 港池保留区：码头台本身，外加台子正面栈桥与下水点那一片水（`reach` 往外、`side` 两侧）。
 * 礁石不长在这里（`cliffFortressReefs.ts`），否则会顶穿台面、堵住栈桥和下水点。
 * 返回点到保留区的水平距离（区内为 0）。
 */
export function harborReserveDistance(x: number, z: number): number {
  const [u, v] = harborLocal(x, z)
  const du = Math.max(0, -HARBOR.back - u, u - (HARBOR.front + HARBOR_REACH)),
    dv = Math.max(0, Math.abs(v) - (HARBOR.half + 1.2))
  return Math.hypot(du, dv)
}

/** 台面的石板：沿 u、v 各切几行，外圈一圈压边石（颜色更浅）、里面错缝铺。 */
const SLAB = [0xcbbd9f, 0xc2b293, 0xd3c6aa, 0xbcae92].map((c) => new THREE.Color(c))
const COPING = new THREE.Color(0xddd2b8)
const WALL = [0xb9a988, 0xae9d7d, 0xc3b493].map((c) => new THREE.Color(c))
const WALL_WET = new THREE.Color(0x5d554b)
/** 台壁的水线色带：从这里往下是湿石。 */
const WET_LINE_Y = 0.32
const QUAY_FOOT_Y = -1.8
/** 台壁下宽上窄（收分）：每 1 高度往外放这么多。 */
const BATTER = 0.12

/**
 * 码头台几何（世界坐标、非索引、带顶点色）：平顶正好在 `PIER_TOP_Y`——码头位的台面高就是它，
 * 与「可建地面的可见顶面 = 地面高」是同一条契约，差一点就会底盘闪烁或贴花被埋。
 */
export function buildQuay(): THREE.BufferGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const push = (u: number, y: number, v: number, c: THREE.Color) => {
    const [x, z] = harborWorld(u, v)
    positions.push(x, y, z)
    colors.push(c.r, c.g, c.b)
  }
  // 朝上的一块四边形（u0..u1 × v0..v1，平顶），绕序让法线朝上。
  const quadTop = (u0: number, u1: number, v0: number, v1: number, c: THREE.Color) => {
    push(u0, PIER_TOP_Y, v0, c)
    push(u0, PIER_TOP_Y, v1, c)
    push(u1, PIER_TOP_Y, v1, c)
    push(u0, PIER_TOP_Y, v0, c)
    push(u1, PIER_TOP_Y, v1, c)
    push(u1, PIER_TOP_Y, v0, c)
  }
  const { back, front, half } = HARBOR
  // 台面：压边石一圈 0.45 宽，里面按 ~1.1 × ~0.95 的石板错缝。
  const rim = 0.45
  const inner = { u0: -back + rim, u1: front - rim, v0: -half + rim, v1: half - rim }
  const rows = Math.max(2, Math.round((inner.u1 - inner.u0) / 1.1))
  for (let r = 0; r < rows; r++) {
    const u0 = inner.u0 + ((inner.u1 - inner.u0) * r) / rows,
      u1 = inner.u0 + ((inner.u1 - inner.u0) * (r + 1)) / rows
    // 每行错开半块。
    const step = (inner.v1 - inner.v0) / 5
    const cuts = [inner.v0]
    for (let k = r % 2 ? 0.5 : 1; inner.v0 + k * step < inner.v1 - 0.2; k++)
      cuts.push(inner.v0 + k * step)
    cuts.push(inner.v1)
    for (let k = 0; k < cuts.length - 1; k++) {
      const tint = SLAB[Math.floor(seedUnit(r * 13.1 + k * 7.3) * SLAB.length)]!.clone()
      quadTop(u0, u1, cuts[k]!, cuts[k + 1]!, tint.multiplyScalar(0.97 + seedUnit(r + k * 3.7) * 0.06))
    }
  }
  // 压边石：四条边，按 ~1.3 一块分段、深浅交替。
  const edge = (
    a: readonly [number, number],
    b: readonly [number, number],
    inA: readonly [number, number],
    inB: readonly [number, number],
    salt: number,
  ) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    const n = Math.max(1, Math.round(length / 1.3))
    for (let k = 0; k < n; k++) {
      const t0 = k / n,
        t1 = (k + 1) / n
      const lerp = (p: readonly [number, number], q: readonly [number, number], t: number) =>
        [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t] as const
      const p0 = lerp(a, b, t0),
        p1 = lerp(a, b, t1),
        q0 = lerp(inA, inB, t0),
        q1 = lerp(inA, inB, t1)
      const c = COPING.clone().multiplyScalar(0.94 + seedUnit(salt + k * 2.9) * 0.08)
      // 两个三角形，绕序在下面统一按法线摆正。
      for (const [pu, pv] of [p0, p1, q1, p0, q1, q0]) push(pu, PIER_TOP_Y, pv, c)
    }
  }
  const corners = [
    [-back, -half],
    [front, -half],
    [front, half],
    [-back, half],
  ] as const
  const innerCorners = [
    [inner.u0, inner.v0],
    [inner.u1, inner.v0],
    [inner.u1, inner.v1],
    [inner.u0, inner.v1],
  ] as const
  for (let i = 0; i < 4; i++)
    edge(corners[i]!, corners[(i + 1) % 4]!, innerCorners[i]!, innerCorners[(i + 1) % 4]!, i * 17)
  // 台壁：四面，下宽上窄；水线以上按条石分段着色，水线以下一条湿石带。
  for (let i = 0; i < 4; i++) {
    const a = corners[i]!,
      b = corners[(i + 1) % 4]!
    // 外法线（局部）：边的方向转 -90°。
    const eu = b[0] - a[0],
      ev = b[1] - a[1]
    const el = Math.hypot(eu, ev)
    const nu = ev / el,
      nv = -eu / el
    const out = (p: readonly [number, number], y: number) =>
      [p[0] + nu * BATTER * (PIER_TOP_Y - y), p[1] + nv * BATTER * (PIER_TOP_Y - y)] as const
    const n = Math.max(1, Math.round(el / 1.2))
    for (let k = 0; k < n; k++) {
      const t0 = k / n,
        t1 = (k + 1) / n
      const s0 = [a[0] + eu * t0, a[1] + ev * t0] as const,
        s1 = [a[0] + eu * t1, a[1] + ev * t1] as const
      const bands: Array<[number, number, THREE.Color]> = [
        [PIER_TOP_Y, WET_LINE_Y + 0.38 * seedUnit(i * 5 + k), WALL[(k + i) % WALL.length]!],
        [WET_LINE_Y + 0.38 * seedUnit(i * 5 + k), QUAY_FOOT_Y, WALL_WET],
      ]
      for (const [y0, y1, colour] of bands) {
        const c = colour.clone().multiplyScalar(0.94 + seedUnit(i * 11 + k * 3.1 + y0) * 0.1)
        const A = out(s0, y0),
          B = out(s1, y0),
          C = out(s1, y1),
          D = out(s0, y1)
        for (const [p, y] of [
          [A, y0],
          [B, y0],
          [C, y1],
          [A, y0],
          [C, y1],
          [D, y1],
        ] as const)
          push(p[0], y, p[1], c)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  // 每个三角形按"台面朝上、台壁朝外"摆正绕序（上面拼的时候不必逐个算）。
  const p = geometry.getAttribute('position') as THREE.BufferAttribute
  const ta = new THREE.Vector3(),
    tb = new THREE.Vector3(),
    tc = new THREE.Vector3(),
    centre = new THREE.Vector3()
  for (let i = 0; i < p.count; i += 3) {
    ta.fromBufferAttribute(p, i)
    tb.fromBufferAttribute(p, i + 1)
    tc.fromBufferAttribute(p, i + 2)
    const normal = tb.clone().sub(ta).cross(tc.clone().sub(ta))
    centre.copy(ta).add(tb).add(tc).divideScalar(3)
    const flat = Math.abs(normal.y) > 0.5 * normal.length()
    const want = flat
      ? normal.y > 0
      : normal.x * (centre.x - HARBOR.x) + normal.z * (centre.z - HARBOR.z) > 0
    if (!want) {
      p.setXYZ(i + 1, tc.x, tc.y, tc.z)
      p.setXYZ(i + 2, tb.x, tb.y, tb.z)
      const col = geometry.getAttribute('color') as THREE.BufferAttribute
      const c1 = [col.getX(i + 1), col.getY(i + 1), col.getZ(i + 1)] as const
      col.setXYZ(i + 1, col.getX(i + 2), col.getY(i + 2), col.getZ(i + 2))
      col.setXYZ(i + 2, ...c1)
    }
  }
  geometry.computeVertexNormals()
  return geometry
}

/**
 * 码头台的护脚乱石：台子两个侧面和正面两角的水线上堆几块，顶都压在台面以下（不挡贴花、
 * 不顶穿码头模型），读成"石台下面是抛石护脚"。正面中段留空给栈桥的桩。
 * 函数名沿用旧的 `pierChunks`（原先那道伸进湾里的乱石堤已经换成码头台）。
 */
export function pierChunks(): RockChunk[] {
  const chunks: RockChunk[] = []
  const { back, front, half } = HARBOR
  const spots: Array<[number, number]> = []
  // 两个侧面：沿 u 每 ~1.9 一块，紧贴台壁外侧。靠崖的东侧（-v）最里一块埋在崖脚石块里，不放。
  for (const side of [-1, 1])
    for (let u = -back + 1.0; u <= front - 0.4; u += 1.9) {
      if (side < 0 && u < -back + 1.5) continue
      spots.push([u, side * (half + 0.45)])
    }
  // 正面两角：块小一点、贴着台角外侧，给栈桥（最宽的 T 形头部半宽 1.9）让出水面。
  const sides = spots.length
  for (const side of [-1, 1]) spots.push([front + 0.3, side * (half - 0.1)])
  spots.forEach(([u, v], k) => {
    const seed = 41.3 + k * 9.7
    const width = (k < sides ? 1.3 : 0.9) + seedUnit(seed) * (k < sides ? 0.6 : 0.4)
    const top = 0.35 + seedUnit(seed + 1) * 0.35
    const height = top - (QUAY_FOOT_Y + 0.2)
    const [x, z] = harborWorld(u, v)
    const q = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        (seedUnit(seed + 2) - 0.5) * 0.3,
        seedUnit(seed + 3) * Math.PI * 2,
        (seedUnit(seed + 4) - 0.5) * 0.3,
      ),
    )
    chunks.push({
      position: [x, top - height / 2, z],
      size: [width, height, width * (0.75 + seedUnit(seed + 5) * 0.2)],
      quaternion: [q.x, q.y, q.z, q.w],
      variant: Math.floor(seedUnit(seed + 6) * ROCK_VARIANTS),
      tint: PIER_STONE[k % PIER_STONE.length]!.clone().multiplyScalar(0.78),
    })
  })
  return chunks
}

/**
 * 码头台在海岸距离场与海图里的占地（圆盘 `[x, z, r]`）：泡沫绕着台子转，巡逻艇与海盗船的水路
 * 不会从台子上穿过去。圆心往里收一个半径，圆盘不越出台面。
 */
export function harborFootprints(): Array<[number, number, number]> {
  const r = 1.4
  const { back, front, half } = HARBOR
  const discs: Array<[number, number, number]> = []
  const us = [-back + r, (front - back) / 2, front - r]
  const vs = [-half + r, 0, half - r]
  for (const u of us)
    for (const v of vs) {
      const [x, z] = harborWorld(u, v)
      discs.push([x, z, r])
    }
  return discs
}

/** 泊在湾里的小船：避开停船处与航道，两条靠码头。 */
export const BOATS: ReadonlyArray<{ x: number; z: number; yaw: number; hull: number }> = [
  { x: 12.8, z: 16.5, yaw: 0.1, hull: 0 },
  { x: 13.2, z: 19.6, yaw: -0.05, hull: 1 },
  { x: 7.2, z: 21.2, yaw: 0.9, hull: 2 },
  { x: -0.8, z: 19.4, yaw: -0.6, hull: 0 },
  { x: 8.6, z: 30.5, yaw: 1.4, hull: 1 },
]

export const HULLS = [0xf4f1ea, 0x2f6fa8, 0xd24c35].map((c) => new THREE.Color(c))

/** 一条小船：船身是收尖的楔形，内舱、座板与一道色带。 */
export function boatGeometry(hullColour: THREE.Color): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  shape.moveTo(0, -1.3)
  shape.quadraticCurveTo(0.62, -0.7, 0.6, 0.55)
  shape.lineTo(0.5, 1.1)
  shape.lineTo(-0.5, 1.1)
  shape.lineTo(-0.6, 0.55)
  shape.quadraticCurveTo(-0.62, -0.7, 0, -1.3)
  const hull = new THREE.ExtrudeGeometry(shape, {
    depth: 0.42,
    bevelEnabled: false,
    curveSegments: 4,
  })
  hull.rotateX(-Math.PI / 2)
  const inner = new THREE.ExtrudeGeometry(shape, {
    depth: 0.05,
    bevelEnabled: false,
    curveSegments: 4,
  })
  inner.rotateX(-Math.PI / 2)
  inner.scale(0.8, 1, 0.8)
  inner.translate(0, 0.33, 0)
  const seat = new THREE.BoxGeometry(1.0, 0.06, 0.28)
  seat.translate(0, 0.4, 0.1)
  const colour = (g: THREE.BufferGeometry, c: THREE.Color) => {
    const n = g.index ? g.toNonIndexed() : g
    const colors = new Float32Array(n.getAttribute('position').count * 3)
    for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i)
    n.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    n.deleteAttribute('uv')
    n.computeVertexNormals()
    return n
  }
  return mergeGeometries([
    colour(hull, hullColour),
    colour(inner, new THREE.Color(0x9b7a55)),
    colour(seat, new THREE.Color(0x7b5a3a)),
  ])!
}

/** 沙滩上的遮阳伞与躺椅：在湾头度最高那段、干沙上。 */
export function umbrellaSpots(): Array<{ x: number; z: number; colour: number }> {
  const spots: Array<{ x: number; z: number; colour: number }> = []
  const colours = [0xd9533f, 0x2f7fb8, 0xf2c14e, 0xf4f1ea, 0x3aa37a]
  for (let i = 0; i < Math.min(INNER.length, WET.length); i += 4) {
    const { weight } = beachProfile(i)
    if (weight < 0.95) continue
    const [ix, iz] = INNER[i]!,
      [wx, wz] = WET[i]!
    spots.push({
      x: ix! + (wx! - ix!) * 0.4,
      z: iz! + (wz! - iz!) * 0.4,
      colour: colours[spots.length % colours.length]!,
    })
  }
  return spots
}

export function umbrellaGeometry(canopy: THREE.Color): THREE.BufferGeometry {
  const pole = new THREE.CylinderGeometry(0.05, 0.05, 1.7, 5)
  pole.translate(0, 0.85, 0)
  const top = new THREE.ConeGeometry(0.95, 0.42, 8)
  top.translate(0, 1.75, 0)
  const lounger = new THREE.BoxGeometry(0.5, 0.14, 1.3)
  lounger.translate(0.75, 0.12, 0.2)
  const paint = (g: THREE.BufferGeometry, c: THREE.Color) => {
    const n = g.index ? g.toNonIndexed() : g
    const colors = new Float32Array(n.getAttribute('position').count * 3)
    for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i)
    n.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    n.deleteAttribute('uv')
    n.computeVertexNormals()
    return n
  }
  return mergeGeometries([
    paint(pole, new THREE.Color(0xeeeeee)),
    paint(top, canopy),
    paint(lounger, new THREE.Color(0xf3ead6)),
  ])!
}

/**
 * 一片棕榈叶：沿长度拱起再下垂的宽叶，横截面是一道浅 V（中脉略高），平直着色下
 * 两半受光不同，读成一片有体积的叶子。第一版用细长的三棱锥，整棵树又尖又细像一把刺。
 */
function palmFrond(length: number, width: number): THREE.BufferGeometry {
  const positions: number[] = []
  const segments = 6
  const row = (t: number) => {
    const half = width * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05)), 0.7) * (1 - 0.35 * t)
    const x = length * t
    const y = 0.32 * length * t - 0.95 * length * t * t
    return [
      [x, y - 0.02, -half],
      [x, y + 0.07, 0],
      [x, y - 0.02, half],
    ] as const
  }
  for (let k = 0; k < segments; k++) {
    const a = row(k / segments),
      b = row((k + 1) / segments)
    for (const [p, q, r, u] of [
      [a[0], b[0], b[1], a[1]],
      [a[1], b[1], b[2], a[2]],
    ] as const) {
      positions.push(...p, ...q, ...r, ...p, ...r, ...u)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  return geometry
}

/** 棕榈：一根微弯的树干，顶上九片拱起下垂的宽叶，叶心一簇深色果。 */
export function palmGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const trunkColour = new THREE.Color(0x8a6a48)
  const leafColour = new THREE.Color(0x4f8a34)
  const paint = (g: THREE.BufferGeometry, c: THREE.Color) => {
    const n = g.index ? g.toNonIndexed() : g
    const colors = new Float32Array(n.getAttribute('position').count * 3)
    for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i)
    n.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    if (n.getAttribute('uv')) n.deleteAttribute('uv')
    n.computeVertexNormals()
    return n
  }
  // 三节树干，每节往一侧偏一点，读成弯的。
  let x = 0,
    y = 0
  for (let k = 0; k < 3; k++) {
    const segment = new THREE.CylinderGeometry(0.12 - k * 0.015, 0.15 - k * 0.015, 1.05, 6)
    segment.rotateZ(-0.08 * (k + 1))
    segment.translate(x + 0.05, y + 0.52, 0)
    parts.push(paint(segment, trunkColour))
    x += 0.09 * (k + 1)
    y += 1.02
  }
  const nuts = new THREE.IcosahedronGeometry(0.22, 0)
  nuts.translate(x, y - 0.12, 0)
  parts.push(paint(nuts, new THREE.Color(0x5a4a2a)))
  for (let k = 0; k < 9; k++) {
    const frond = palmFrond(1.55 + (k % 3) * 0.18, 0.36)
    // 内圈几片朝上翘，外圈下垂：冠是一把撑开的伞，不是一圈平摆的叶。
    frond.rotateZ(k % 2 === 0 ? 0.25 : -0.05)
    frond.rotateY((k / 9) * Math.PI * 2 + (k % 2) * 0.2)
    frond.translate(x, y, 0)
    parts.push(paint(frond, leafColour.clone().multiplyScalar(0.82 + (k % 3) * 0.1)))
  }
  return mergeGeometries(parts)!
}

/**
 * 棕榈只种在海滨步道（沙滩内缘往坡上一点），零星几棵。村里的花园格改种橄榄与柏树
 * （见 `cliffFortressFlora.ts`）——这是地中海的岛，满村棕榈读成了热带。
 */
export function palmSpots(): Array<[number, number]> {
  const spots: Array<[number, number]> = []
  for (let i = 6; i < Math.min(INNER.length, WET.length); i += 7) {
    const { weight } = beachProfile(i)
    if (weight < 0.9) continue
    const [ix, iz] = INNER[i]!,
      [wx, wz] = WET[i]!
    // 沙滩内缘往坡上退 1.2。
    const dx = ix! - wx!,
      dz = iz! - wz!
    const l = Math.hypot(dx, dz) || 1
    spots.push([ix! + (dx / l) * 1.2, iz! + (dz / l) * 1.2])
  }
  return spots
}

/**
 * 码头台连同护脚乱石的全部占地圆盘：并进海岸距离场（泡沫绕台子一圈），也是海图里巡逻艇
 * 寻路的障碍（`seaMap.ts`：艇的下水点与水路不穿过台子）。海盗的走廊与登陆泊位不读它——
 * 它们离台子都在 7 以外，这样码头台不会改动敌船航线（`defenseLogistics.test.ts` 核对距离）。
 */
export function harborObstacles(): Array<[number, number, number]> {
  return [
    ...pierChunks()
      .filter((rock) => rock.position[1] + rock.size[1] / 2 > 0.1)
      .map((rock): [number, number, number] => [
        rock.position[0],
        rock.position[2],
        Math.max(rock.size[0], rock.size[2]) * 0.42 + 0.35,
      ]),
    ...harborFootprints(),
  ]
}
