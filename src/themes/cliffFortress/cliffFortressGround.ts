import * as THREE from 'three'

import { seedUnit, smoothstep, wobble } from '../shared/proceduralMath'
import { CLIFF_LAYOUT } from './cliffFortressTerrain'

/**
 * 地表遮罩：土路网与裸露地，烘成一张贴图给草地着色器采样。
 *
 * 概念图俯视里，崖顶上除了灌木，最显眼的是一张细细的土路网——从村落出发，沿岛的长轴
 * 走到北端，绕跑道一圈，向南穿过灯塔、沿岬角走到尽头——还有岩盘四周裸露的土石地。
 *
 * 不用几何做：贴地的路条会和平顶共面闪烁（新西兰的田块就是这么被否掉的），抬高又违反
 * 地面契约。这里把路线按世界坐标光栅化成一张 RGBA 遮罩：
 *
 * - **R = 土路**：路中心 1，两侧柔和收边；路宽沿线缓慢变化。
 * - **G = 裸露地**：岩盘周围的土石，草在这里变稀变黄。
 * - **B = 铺装**：跑道南端的机坪，浅灰水泥色。
 *
 * 草地着色器按世界坐标取样、混色，地面高度一点不变。
 */

export const GROUND_MASK_RECT = { x: -30, z: -120, width: 100, height: 220 }
/** 每世界单位几个像素。0.2 单位一像素，路宽 1 单位约 5 像素，收边足够柔和。 */
const TEXELS_PER_UNIT = 5

type Path = ReadonlyArray<readonly [number, number]>

const L = CLIFF_LAYOUT.lighthouse as readonly number[]
const R = CLIFF_LAYOUT.runway as readonly number[]

/** 路网骨架（世界 x, z）。控制点落在台地上，中间用 Catmull-Rom 连成曲线。 */
export const TRAIL_NETWORK: readonly Path[] = [
  // 脊线主路：北端 → 跑道东侧 → 村落上沿。
  [
    [-6, -58],
    [-2, -48],
    [2, -36],
    [4, -24],
    [5, -14],
    [3, -9],
  ],
  // 跑道西侧环线。
  [
    [-6, -58],
    [-16, -52],
    [-21, -40],
    [-21, -24],
    [-18, -12],
    [-12, -8],
    [-4, -9],
    [3, -9],
  ],
  // 村落西侧下到灯塔。
  [
    [-12, -8],
    [-17, 4],
    [-19, 18],
    [-18, 32],
    [-15, 44],
    [L[0]!, L[1]!],
  ],
  // 灯塔沿岬角到尽头。
  [
    [L[0]!, L[1]!],
    [-10, 58],
    [-2, 66],
    [7, 72],
    [16, 80],
    [23, 88],
    [26, 94],
  ],
  // 灯塔西侧崖边小路（观海蚀柱）。
  [
    [L[0]!, L[1]!],
    [-16.5, 55],
    [-14.5, 60],
    [-10.5, 64],
  ],
  // 岬角中段一条支路下到湾口。
  [
    [-2, 66],
    [2, 58],
    [2, 50],
  ],
  // 村落上沿接到石拱桥桥头。
  [
    [3, -9],
    [8, -11],
    [12.5, -10.2],
    [15.5, -8.5],
  ],
  // 跑道南端连机坪。
  [
    [-4, -9],
    [R[0]! + 3, R[1]! + 24],
  ],
  // 离岛上的环形小路。
  [
    [-3, -80],
    [5, -86],
    [7, -98],
    [2, -110],
    [-5, -104],
    [-6, -90],
    [-3, -80],
  ],
]

/** 裸露地的中心 `[x, z, 半径]`：岩盘四周、灯塔脚下。 */
export const BARE_PATCHES: ReadonlyArray<readonly [number, number, number]> = [
  [L[0]!, L[1]!, 5.5],
  [-8, 74, 7],
  [4, 82, 6],
  [14, 90, 6],
  [-20, 60, 4.5],
  [-22, 30, 4],
  [0, -104, 5],
]

/** 跑道南端、朝村落一侧的机坪（世界坐标矩形），概念图里机库与飞机停在这里。 */
export const APRON = {
  minX: R[0]! - 5.5,
  maxX: R[0]! + 5.5,
  minZ: R[1]! + 17,
  maxZ: R[1]! + 25,
}

export function apronStrength(x: number, z: number): number {
  const inside = (value: number, min: number, max: number) =>
    smoothstep(value, min - 0.25, min + 0.25) * (1 - smoothstep(value, max - 0.25, max + 0.25))
  return inside(x, APRON.minX, APRON.maxX) * inside(z, APRON.minZ, APRON.maxZ)
}

function catmullRom(points: Path, samplesPerSegment = 12): Array<[number, number]> {
  const out: Array<[number, number]> = []
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]!,
      p1 = points[i]!,
      p2 = points[i + 1]!,
      p3 = points[Math.min(points.length - 1, i + 2)]!
    for (let s = 0; s < samplesPerSegment; s++) {
      const t = s / samplesPerSegment,
        t2 = t * t,
        t3 = t2 * t
      const at = (k: 0 | 1) =>
        0.5 *
        (2 * p1[k] +
          (-p0[k] + p2[k]) * t +
          (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 +
          (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)
      out.push([at(0), at(1)])
    }
  }
  out.push([points.at(-1)![0], points.at(-1)![1]])
  return out
}

/**
 * 路面半宽 0.28～0.46 沿线缓变，外缘 0.3 收边：概念图里是细细的踩出来的小径，
 * 第一版半宽 0.55～0.9 读成了一条条马路。
 */
function trailHalfWidth(x: number, z: number): number {
  return 0.28 + 0.18 * (0.5 + 0.5 * wobble(x, z, 0.13))
}
const TRAIL_FADE = 0.3

/** 按世界坐标查询土路强度（0～1）。测试与植被避让都读它。 */
export function trailStrength(x: number, z: number): number {
  let best = 0
  for (const curve of TRAIL_CURVES) {
    for (let i = 0; i < curve.length - 1; i++) {
      const [ax, az] = curve[i]!,
        [bx, bz] = curve[i + 1]!
      const dx = bx - ax,
        dz = bz - az
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
      const d = Math.hypot(x - ax - t * dx, z - az - t * dz)
      best = Math.max(
        best,
        1 - smoothstep(d, trailHalfWidth(ax, az), trailHalfWidth(ax, az) + TRAIL_FADE),
      )
    }
  }
  return best
}

const TRAIL_CURVES = TRAIL_NETWORK.map((path) => catmullRom(path))

export function bareStrength(x: number, z: number): number {
  let best = 0
  for (const [cx, cz, r] of BARE_PATCHES) {
    // 边缘用噪声打散，不是一个正圆。
    const edge = r * (0.75 + 0.35 * (0.5 + 0.5 * wobble(x, z, 0.45)))
    best = Math.max(best, 1 - smoothstep(Math.hypot(x - cx, z - cz), edge * 0.5, edge))
  }
  return best
}

/** 烘遮罩贴图。只按路网包围盒逐像素算，其余像素为 0。 */
export function createGroundMask(): THREE.DataTexture {
  const width = GROUND_MASK_RECT.width * TEXELS_PER_UNIT
  const height = GROUND_MASK_RECT.height * TEXELS_PER_UNIT
  const data = new Uint8Array(width * height * 4)
  const write = (x: number, z: number, channel: 0 | 1 | 2, value: number) => {
    const i = Math.floor((x - GROUND_MASK_RECT.x) * TEXELS_PER_UNIT)
    const j = Math.floor((z - GROUND_MASK_RECT.z) * TEXELS_PER_UNIT)
    if (i < 0 || j < 0 || i >= width || j >= height) return
    const k = (j * width + i) * 4 + channel
    data[k] = Math.max(data[k]!, Math.round(value * 255))
  }
  const stamp = (
    cx: number,
    cz: number,
    reach: number,
    channel: 0 | 1 | 2,
    value: (x: number, z: number) => number,
  ) => {
    for (let z = cz - reach; z <= cz + reach; z += 1 / TEXELS_PER_UNIT)
      for (let x = cx - reach; x <= cx + reach; x += 1 / TEXELS_PER_UNIT) {
        const v = value(x, z)
        if (v > 0.004) write(x, z, channel, v)
      }
  }
  for (const curve of TRAIL_CURVES) {
    for (let i = 0; i < curve.length - 1; i++) {
      const [ax, az] = curve[i]!,
        [bx, bz] = curve[i + 1]!
      const half = trailHalfWidth(ax, az)
      const dx = bx - ax,
        dz = bz - az
      const length = Math.hypot(dx, dz) || 1
      stamp((ax + bx) / 2, (az + bz) / 2, length / 2 + half + TRAIL_FADE + 0.2, 0, (x, z) => {
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (length * length)))
        const d = Math.hypot(x - ax - t * dx, z - az - t * dz)
        // 路面不是一块匀色：夹一点颗粒，像被踩出来的土。
        const grain = 0.85 + 0.15 * seedUnit(Math.floor(x * 3) * 7.1 + Math.floor(z * 3) * 3.7)
        return (1 - smoothstep(d, half, half + TRAIL_FADE)) * grain
      })
    }
  }
  for (const [cx, cz, r] of BARE_PATCHES) stamp(cx, cz, r * 1.2, 1, bareStrength)
  stamp(
    (APRON.minX + APRON.maxX) / 2,
    (APRON.minZ + APRON.maxZ) / 2,
    Math.max(APRON.maxX - APRON.minX, APRON.maxZ - APRON.minZ) / 2 + 0.5,
    2,
    apronStrength,
  )
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}
