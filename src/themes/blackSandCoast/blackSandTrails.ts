import * as THREE from 'three'

import type { WorldDefinition } from '../types'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { seedUnit } from '../shared/proceduralMath'
import {
  BLACK_SAND_GRID,
  GROUND_Y,
  blackSandHeight,
  blackSandTerrainAt,
  lavaAt,
} from './blackSandTerrain'

/**
 * 苔原步道：入口出发的三条踩出来的土路，加上山路上的石堆路标（varða）。
 *
 * - **上山**：入口 → 火山脚下的草皮农舍 → 之字形爬上南坡 → 火山口边。
 * - **去小教堂**：入口 → 西南 → 沙滩顶上的小教堂。
 * - **去熔岩**：入口 → 一路向东穿过苔原 → 熔岩观景塔前 → 绕过熔岩北缘到观景台。
 *
 * 和翡翠孤峰的贴地石径一样是**场景美术**：它贴着地面（+0.025，低于所有道路样式的
 * 0.06），走在可建苔原上那几段可以被玩家的道路和设施直接盖住；石堆只立在不可建地上。
 * 路线端点从入口、地标位置现算，挪了地标、重载以后步道跟着走。
 */

const LIFT = 0.025
const SPACING = 0.6
const DIRT = new THREE.Color(0x6e6252)
const WORN = new THREE.Color(0x7c6f5c)
const VERGE = new THREE.Color(0x76844f)

type Point = readonly [number, number]

function landmarkAt(definition: Readonly<WorldDefinition>, id: string): Point {
  const placement = definition.landmarks?.find((landmark) => landmark.id === id)
  if (!placement) throw new Error(`黑沙火山岸缺少地标 ${id}`)
  return [placement.position[0], placement.position[2]]
}

function entranceAt(definition: Readonly<WorldDefinition>): Point {
  const { cellSize, originWorldX, originWorldZ } = BLACK_SAND_GRID
  return [
    originWorldX + (definition.entrance.x + 0.5) * cellSize,
    originWorldZ + (definition.entrance.y + 0.5) * cellSize,
  ]
}

/** 三条路线的折线控制点（世界 xz）。导出给测试：路线不得踩进熔岩或下海。 */
export function blackSandTrailRoutes(definition: Readonly<WorldDefinition>): Point[][] {
  const [ex, ez] = entranceAt(definition)
  const [fx, fz] = landmarkAt(definition, 'black-sand-farmstead')
  const [cx, cz] = landmarkAt(definition, 'black-sand-chapel')
  const [lx, lz] = landmarkAt(definition, 'black-sand-lookout')
  const [vx, vz] = landmarkAt(definition, 'black-sand-volcano')
  const rimZ = vz + 15.5
  return [
    // 上山：门北 → 农舍正面 → 绕到农舍东侧 → 南坡之字形 → 火山口边。
    [
      [ex, ez - 3],
      [ex + 5, ez - 17],
      [ex - 4, ez - 35],
      [ex + 4, ez - 53],
      [fx - 3, fz + 14],
      [fx + 1, fz + 5],
      [fx + 7.5, fz + 1],
      [fx + 9, fz - 4],
      [vx - 6, rimZ + 13],
      [vx + 6, rimZ + 9],
      [vx - 5, rimZ + 5],
      [vx + 3, rimZ + 1.5],
      [vx - 1, rimZ - 0.5],
    ],
    // 去小教堂：门南 → 西南下到沙滩顶 → 教堂北墙外。
    [
      [ex - 1, ez + 3],
      [ex - 7, ez + 14],
      [ex - 14, ez + 26],
      [cx + 2, cz - 7.5],
    ],
    // 去熔岩：门内 → 拐向东（让开门东侧的石堆）→ 穿过苔原 → 观景塔南侧 → 熔岩北缘 → 观景台背后。
    [
      [ex, ez - 2.5],
      [ex + 9, ez - 5.5],
      [ex + 26, ez - 7],
      [ex + 50, ez - 14],
      [ex + 74, ez - 26],
      [ex + 92, ez - 38],
      [ex + 103, ez - 34],
      [lx - 14, lz - 12],
      [lx - 6, lz - 4],
      [lx - 2.5, lz],
    ],
  ]
}

function sampleRoute(route: readonly Point[]): THREE.Vector2[] {
  const curve = new THREE.CatmullRomCurve3(
    route.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'centripetal',
  )
  const count = Math.max(2, Math.ceil(curve.getLength() / SPACING))
  return curve.getSpacedPoints(count).map((p) => new THREE.Vector2(p.x, p.z))
}

/** 一条路的贴地带子：横截面四个点（外缘—车辙—车辙—外缘），宽度沿路起伏。 */
function ribbon(points: readonly THREE.Vector2[], seed: number) {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const across = [-1, -0.35, 0.35, 1] as const
  const colour = new THREE.Color()
  points.forEach((p, i) => {
    const before = points[Math.max(0, i - 1)]!,
      after = points[Math.min(points.length - 1, i + 1)]!
    const tangent = after.clone().sub(before).normalize()
    const normal = new THREE.Vector2(-tangent.y, tangent.x)
    const wobble = seedUnit(seed + i * 0.37) * 0.5 + seedUnit(seed * 3 + Math.floor(i / 6)) * 0.5
    const half = 0.55 + 0.28 * wobble
    for (const [k, t] of across.entries()) {
      // 两侧边缘各自抖动，路边是被踩秃的不规则草线，不是一刀切。
      const edgeJitter = k === 0 || k === 3 ? (seedUnit(seed + i * 1.7 + k) - 0.5) * 0.3 : 0
      const x = p.x + normal.x * t * (half + edgeJitter),
        z = p.y + normal.y * t * (half + edgeJitter)
      positions.push(x, blackSandHeight(x, z) + LIFT, z)
      const edge = k === 0 || k === 3
      colour.copy(edge ? VERGE : DIRT)
      if (!edge) colour.lerp(WORN, seedUnit(seed + i * 0.9 + k * 5))
      colour.multiplyScalar(0.92 + 0.12 * seedUnit(seed + i * 2.3 + k))
      colors.push(colour.r, colour.g, colour.b)
    }
    if (i < points.length - 1) {
      const a = i * 4
      for (let k = 0; k < 3; k++)
        indices.push(a + k, a + k + 1, a + k + 4, a + k + 1, a + k + 5, a + k + 4)
    }
  })
  return { positions, colors, indices }
}

/** 石堆路标落在哪：只立在不可建、不在熔岩上的高地（苔原上会挡玩家建造）。 */
export function cairnSpots(definition: Readonly<WorldDefinition>): Point[] {
  const spots: Point[] = []
  blackSandTrailRoutes(definition).forEach((route, r) => {
    const points = sampleRoute(route)
    let travelled = 0
    for (let i = 1; i < points.length; i++) {
      travelled += points[i]!.distanceTo(points[i - 1]!)
      if (travelled < 7) continue
      const p = points[i]!,
        q = points[i - 1]!
      const side = spots.length % 2 ? 1 : -1
      const dir = p.clone().sub(q).normalize()
      const x = p.x - dir.y * side * 1.35,
        z = p.y + dir.x * side * 1.35
      if (blackSandTerrainAt(x, z) !== 'background') continue
      if (blackSandHeight(x, z) < GROUND_Y + 0.15 || lavaAt(x, z) > 0.02) continue
      spots.push([x, z])
      travelled = r === 0 ? 0 : -3
    }
  })
  return spots
}

export function createBlackSandTrails(definition: Readonly<WorldDefinition>) {
  const group = new THREE.Group()
  group.name = '苔原步道与石堆路标'
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  blackSandTrailRoutes(definition).forEach((route, r) => {
    const part = ribbon(sampleRoute(route), 17 + r * 41)
    const offset = positions.length / 3
    positions.push(...part.positions)
    colors.push(...part.colors)
    indices.push(...part.indices.map((index) => index + offset))
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
  const path = new THREE.Mesh(geometry, material)
  path.name = '苔原步道'
  path.receiveShadow = true
  group.add(path)

  const ctx = new LowPolyModelContext(blackSandHeight)
  const stones = [0x4a4d52, 0x3d4045, 0x5a5650] as const
  cairnSpots(definition).forEach(([x, z], n) => {
    ctx.onGround(x, z, () => {
      let y = 0
      for (let k = 0; k < 4; k++) {
        const radius = 0.5 - k * 0.1,
          height = 0.3 - k * 0.03
        ctx.add(
          group,
          ctx.rock,
          stones[(n + k) % 3]!,
          [x + (k % 2 ? 0.04 : -0.03), y + height / 2, z],
          [radius, height, radius * 0.9],
          [0, n + k * 1.7, 0],
        )
        y += height * 0.82
      }
    })
  })
  ctx.flush()
  return {
    group,
    dispose() {
      geometry.dispose()
      material.dispose()
      ctx.dispose()
    },
  }
}
