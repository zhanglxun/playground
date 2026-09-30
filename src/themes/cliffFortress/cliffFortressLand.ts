import * as THREE from 'three'

import {
  containsPoint,
  distanceToPolygon,
  outwardNormals,
  resamplePolygon,
  type Polygon,
} from '../shared/polygonField'
import { seedUnit, smoothstep, wobble } from '../shared/proceduralMath'
import { CLIFF_LAYOUT } from './cliffFortressTerrain'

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
 */

export const GROUND_Y = CLIFF_LAYOUT.groundY
/** 崖面扫到水下多深为止；海床在岸边约 -1.2，这里要埋过它。 */
export const CLIFF_FOOT_Y = -3

export type IslandId = 'main' | 'outer' | 'fort'

export interface Island {
  id: IslandId
  /** 平顶的轮廓，也是崖沿。 */
  outline: Polygon
}

export const ISLANDS: readonly Island[] = [
  { id: 'main', outline: CLIFF_LAYOUT.main },
  { id: 'outer', outline: CLIFF_LAYOUT.outer },
  { id: 'fort', outline: CLIFF_LAYOUT.fort },
]

/** 轮廓重采样间距：崖面一列一个间距，R3 的石柱宽度要在这之上分块。 */
const OUTLINE_SPACING = 1.2

/**
 * 初版断面：`[离崖沿向外的水平距离, 相对崖沿的高度]`。
 * 唇口圆一下，陡壁微微外倾，脚下裙摆外扩后埋进海床——不是竖直挤出的一圈石帽。
 */
export const CLIFF_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0.3, -0.24],
  [0.5, -1.3],
  [0.64, -3.4],
  [0.92, -5.8],
  [1.45, -7.4],
  [2.5, -8.7],
  [3.6, CLIFF_FOOT_Y - GROUND_Y],
]

/** 陡壁那几排的外扩抖动，按位置取值，陡壁不会是一张平整的板。 */
function faceJitter(x: number, z: number, row: number): number {
  if (row < 2 || row > 5) return 0
  return (wobble(x, z, 0.37) * 0.5 + (seedUnit(x * 3.1 + z * 1.7 + row) - 0.5) * 0.5) * 0.42
}

/** 某点属于哪块岛的平顶；都不是则 `undefined`。 */
export function islandAt(x: number, z: number): Island | undefined {
  return ISLANDS.find((island) => containsPoint(x, z, island.outline))
}

/**
 * 地形高度：平顶上正好是 `GROUND_Y`；崖沿之外按初版断面（不含抖动）下降，
 * 断面走完就是崖脚高度。村落、占位地标、测试都读它，不再对网格做射线取高。
 */
export function cliffHeightAt(x: number, z: number): number {
  if (islandAt(x, z)) return GROUND_Y
  let distance = Infinity
  for (const island of ISLANDS) distance = Math.min(distance, distanceToPolygon(x, z, island.outline))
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

const GRASS = new THREE.Color(0x8ea651)
const DRY_GRASS = new THREE.Color(0xa9a35c)
const ROCK_TOP = new THREE.Color(0xcdb994)
const ROCK_FACE = new THREE.Color(0xb48f63)
const ROCK_LOW = new THREE.Color(0x87705b)
const ROCK_WET = new THREE.Color(0x46424a)

/** 崖面按高度分层上色：顶缘浅灰、崖面暖黄、下部转暗，水线附近近黑的湿岩。 */
export function cliffFaceColour(y: number, x: number, z: number, out = new THREE.Color()): THREE.Color {
  out.copy(ROCK_WET)
  out.lerp(ROCK_LOW, smoothstep(y, 0.2, 1.8))
  out.lerp(ROCK_FACE, smoothstep(y, 2.2, 4.6))
  out.lerp(ROCK_TOP, smoothstep(y, 6.2, 7.8))
  // 按列的小幅色差：同一段崖面不会是一个颜色。
  out.multiplyScalar(0.92 + seedUnit(Math.round(x * 0.6) * 7.1 + Math.round(z * 0.6) * 3.3) * 0.14)
  return out
}

export interface IslandGeometry {
  top: THREE.BufferGeometry
  cliff: THREE.BufferGeometry
}

/** 平顶：按轮廓三角化，每个顶点都正好在 `GROUND_Y`。 */
function buildTop(outline: ReadonlyArray<[number, number]>): THREE.BufferGeometry {
  const contour = outline.map(([x, z]) => new THREE.Vector2(x, z))
  const faces = THREE.ShapeUtils.triangulateShape(contour, [])
  const positions: number[] = []
  const colors: number[] = []
  const tint = new THREE.Color()
  for (const [x, z] of outline) {
    positions.push(x, GROUND_Y, z)
    tint.copy(GRASS).lerp(DRY_GRASS, 0.5 + 0.5 * wobble(x, z, 0.09))
    colors.push(tint.r, tint.g, tint.b)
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

/** 崖面：沿轮廓的每个点向外扫一遍断面，逐列连成条带。 */
function buildCliff(outline: ReadonlyArray<[number, number]>): THREE.BufferGeometry {
  const normals = outwardNormals(outline)
  const rows = CLIFF_PROFILE.length
  const count = outline.length
  const positions: number[] = []
  const colors: number[] = []
  const tint = new THREE.Color()
  outline.forEach(([x, z], i) => {
    const [nx, nz] = normals[i]!
    for (let row = 0; row < rows; row++) {
      const [out, dy] = CLIFF_PROFILE[row]!
      const reach = out + faceJitter(x, z, row)
      const px = x + nx * reach
      const pz = z + nz * reach
      const py = GROUND_Y + dy
      positions.push(px, py, pz)
      cliffFaceColour(py, x, z, tint)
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
  const faceNormal = p(b).sub(p(a)).cross(p(c).sub(p(a)))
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
  return { top: buildTop(outline), cliff: buildCliff(outline) }
}
