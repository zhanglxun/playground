import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

import { nearestOnPolyline } from '../shared/polygonField'
import { seedUnit } from '../shared/proceduralMath'
import { ROCK_VARIANTS, type RockChunk } from './cliffFortressColumns'
import { GROUND_Y, BEACH_TOP_Y, bayHeadWeight } from './cliffFortressLand'
import { CLIFF_LAYOUT } from './cliffFortressTerrain'

/**
 * 湾头度假区：沙滩、石砌码头、小船、遮阳伞与躺椅、棕榈。
 *
 * 概念图的视觉中心：村落顺着缓坡落到一弯沙滩，沙滩一端伸出一道石砌码头，几条小船
 * 泊在玉绿色的浅湾里，沙滩上撑着几把遮阳伞。R2b 已经把湾头的地形降下来了，这里只放东西。
 *
 * - **沙滩**铺在 `bay.beachInnerEdge`（崖沿/坡脚）与 `bay.beachWetEdge`（水线）之间，
 *   再往外没入水下一截，从水面看得到沙底；只在湾头度够高的那段铺，两端交给礁石。
 * - **码头**沿 `bay.pier` 用崖壁同款的倒角石块堆出，顶面平、略高于水面。
 * - 小船避开 `bay.boatWaterCenter` 与进湾航道——那是留给以后会动的船的。
 */

const INNER: readonly (readonly number[])[] = CLIFF_LAYOUT.bay.beachInnerEdge
const WET: readonly (readonly number[])[] = CLIFF_LAYOUT.bay.beachWetEdge
const PIER: readonly (readonly number[])[] = CLIFF_LAYOUT.bay.pier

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

const PIER_STONE = [0xcdbfa6, 0xc4b394, 0xd6c9ae].map((c) => new THREE.Color(c))
export const PIER_TOP_Y = 1.15

/** 码头：沿 `bay.pier` 每隔约 2 单位一块石头，块顶齐平，宽 2.2。 */
export function pierChunks(): RockChunk[] {
  const chunks: RockChunk[] = []
  for (let i = 0; i < PIER.length - 1; i++) {
    const [ax, az] = PIER[i]!,
      [bx, bz] = PIER[i + 1]!
    const length = Math.hypot(bx! - ax!, bz! - az!)
    const steps = Math.max(1, Math.round(length / 2))
    const yaw = Math.atan2(bx! - ax!, bz! - az!)
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps
      const seed = i * 31 + s * 7.7
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(0, yaw + (seedUnit(seed) - 0.5) * 0.08, 0),
      )
      const bottom = -1.8
      chunks.push({
        position: [ax! + (bx! - ax!) * t, (PIER_TOP_Y + bottom) / 2, az! + (bz! - az!) * t],
        size: [2.3, PIER_TOP_Y - bottom, (length / steps) * 1.12],
        quaternion: [q.x, q.y, q.z, q.w],
        variant: Math.floor(seedUnit(seed + 1) * ROCK_VARIANTS),
        tint: PIER_STONE[Math.floor(seedUnit(seed + 2) * PIER_STONE.length)]!.clone(),
      })
    }
  }
  return chunks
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
