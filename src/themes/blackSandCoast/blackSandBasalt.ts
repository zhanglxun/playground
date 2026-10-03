import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

import { seedUnit, smoothstep } from '../shared/proceduralMath'
import {
  HEADLAND,
  HEADLAND_STEP,
  HEADLAND_SPACING,
  columnGeometry,
  headlandAngle,
  inColumnBand,
  voronoiColumns,
  type Column,
} from './blackSandHeadland'
import { buildFoamRing } from './blackSandSurf'
import {
  GROUND_Y,
  blackSandSurfaceHeight,
  coastEdgeAt,
  lobe,
  shapedRadius,
  shoreAt,
} from './blackSandTerrain'

/**
 * 石柱岬角、柱脚断柱与两根海蚀柱的装配（形状规则见 `blackSandHeadland.ts`）。
 */

const SOUTH = Math.PI / 2 + 0.02

/** 两根海蚀柱：一粗多峰、一细高尖。离岸在岬角西南外。 */
export const SEA_STACKS = [
  { id: 'broad', angle: SOUTH + 0.84, radius: 166, size: 11, height: 24, peaks: 3 },
  { id: 'spire', angle: SOUTH + 1.02, radius: 160, size: 5, height: 30, peaks: 2 },
] as const

export function seaStackCentre(stack: (typeof SEA_STACKS)[number]): [number, number] {
  return [Math.cos(stack.angle) * stack.radius, Math.sin(stack.angle) * stack.radius]
}

/** 岬角上的柱子。柱头高度 = 地面剖面按 0.45 一档量化，邻柱再错开一点。 */
export function headlandColumns(): Column[] {
  // 岬角的包围盒：方位 0.45～1.05、半径到外缘。
  const xs: number[] = [],
    zs: number[] = []
  for (let a = HEADLAND.east - 0.05; a <= HEADLAND.west + 0.05; a += 0.02)
    for (const r of [coastEdgeAt(SOUTH + a) - 12, shoreAt(SOUTH + a) + HEADLAND.reach + 2]) {
      const world = r * lobe(SOUTH + a)
      xs.push(Math.cos(SOUTH + a) * world)
      zs.push(Math.sin(SOUTH + a) * world)
    }
  const bounds = {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minZ: Math.min(...zs),
    maxZ: Math.max(...zs),
  }
  const cells = voronoiColumns(bounds, HEADLAND_SPACING, 3.7, (x, z) => {
    const angle = Math.atan2(z, x)
    const r = shapedRadius(x, z)
    return inColumnBand(angle, r, { edge: coastEdgeAt(angle), shore: shoreAt(angle) })
  })
  const columns: Column[] = []
  for (const { site, outline, seed } of cells) {
    const surface = blackSandSurfaceHeight(site[0], site[1])
    // 没在水里的柱子不立（水下那段由海床承担）。
    if (surface < -0.5) continue
    // 崖面上约 9% 的柱子断掉一截（矮一到三档），崖面才有缺口（顶面不断，否则读成草地上的坑）；其余在台阶上错落 ±0.15。
    const broken =
      seedUnit(seed + 6.6) < 0.09 && surface > 2 && surface < GROUND_Y + HEADLAND.rise - 1
        ? (1 + Math.floor(seedUnit(seed + 7.7) * 3)) * HEADLAND_STEP
        : 0
    const top =
      Math.round(surface / HEADLAND_STEP) * HEADLAND_STEP + (seedUnit(seed) - 0.5) * 0.3 - broken
    const roll = seedUnit(seed + 4.4)
    const cap: Column['cap'] = roll < 0.1 && top > 1.5 ? 2 : roll < 0.3 ? 1 : 0
    const tiltAngle = seedUnit(seed + 8.8) * Math.PI * 2
    columns.push({
      outline,
      centre: site,
      top,
      base: -4,
      cap,
      tilt: [Math.cos(tiltAngle) * 0.12, Math.sin(tiltAngle) * 0.12],
      moss: smoothstep(top, GROUND_Y + 5, GROUND_Y + 8) * (0.45 + 0.4 * seedUnit(seed + 2.2)),
    })
  }
  return columns
}

/** 柱脚的断柱：几截矮桩立在沙上。 */
function stumps(): Column[] {
  const columns: Column[] = []
  for (let k = 0; k < 9; k++) {
    const a = HEADLAND.east - 0.04 + seedUnit(k * 3.3) * 0.06
    const angle = SOUTH + a
    const r = THREE.MathUtils.lerp(coastEdgeAt(angle) + 4, shoreAt(angle) - 6, seedUnit(k * 7.1))
    const world = r * lobe(angle)
    const x = Math.cos(angle) * world,
      z = Math.sin(angle) * world
    const ground = blackSandSurfaceHeight(x, z)
    const radius = 0.45 + seedUnit(k * 1.9) * 0.3
    const sides = 5 + Math.floor(seedUnit(k * 5.5) * 2)
    const outline: Array<[number, number]> = []
    for (let i = 0; i < sides; i++) {
      const t = (i / sides) * Math.PI * 2 + seedUnit(k) * 2
      outline.push([x + Math.cos(t) * radius, z + Math.sin(t) * radius])
    }
    columns.push({
      outline,
      centre: [x, z],
      top: ground + 0.3 + seedUnit(k * 2.7) * 0.7,
      base: ground - 0.6,
      cap: 1,
      tilt: [0.15, -0.1],
      moss: 0,
    })
  }
  return columns
}

/** 横躺在沙上的断柱：一段六棱柱，竖着生成后放倒。 */
function fallen(): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = []
  for (let k = 0; k < 6; k++) {
    const a = HEADLAND.east - 0.02 + seedUnit(k * 4.7 + 1) * 0.08
    const angle = SOUTH + a
    const r = THREE.MathUtils.lerp(
      coastEdgeAt(angle) + 3,
      shoreAt(angle) - 8,
      seedUnit(k * 6.3 + 2),
    )
    const world = r * lobe(angle)
    const x = Math.cos(angle) * world,
      z = Math.sin(angle) * world
    const radius = 0.4 + seedUnit(k * 2.1) * 0.25
    const length = 1.6 + seedUnit(k * 8.1) * 1.8
    const outline: Array<[number, number]> = []
    for (let i = 0; i < 6; i++) {
      const t = (i / 6) * Math.PI * 2
      outline.push([Math.cos(t) * radius, Math.sin(t) * radius])
    }
    const geometry = columnGeometry([
      {
        outline,
        centre: [0, 0],
        top: length / 2,
        base: -length / 2,
        cap: 0,
        tilt: [0, 0],
        moss: 0,
      },
    ])
    geometry.rotateZ(Math.PI / 2)
    geometry.rotateY(seedUnit(k * 9.9) * Math.PI)
    geometry.translate(x, blackSandSurfaceHeight(x, z) + radius * 0.6, z)
    parts.push(geometry)
  }
  return parts
}

/** 海蚀柱的柱子：一个圆盘里的 Voronoi 柱，柱高按尖峰剖面。 */
export function seaStackColumns(stack: (typeof SEA_STACKS)[number]): Column[] {
  const [cx, cz] = seaStackCentre(stack)
  const spacing = stack.size > 8 ? 2 : 1.5
  const peaks = Array.from({ length: stack.peaks }, (_, k) => {
    const t = (k / stack.peaks) * Math.PI * 2 + 0.7
    const offset = stack.peaks > 1 ? stack.size * 0.38 : 0
    return {
      x: cx + Math.cos(t) * offset,
      z: cz + Math.sin(t) * offset,
      h: stack.height * (k === 0 ? 1 : 0.72 - k * 0.08),
    }
  })
  const cells = voronoiColumns(
    { minX: cx - stack.size, maxX: cx + stack.size, minZ: cz - stack.size, maxZ: cz + stack.size },
    spacing,
    stack.radius,
    // 岩脚不是一个圆盘：按方位起伏，被浪啃出几个凹口。
    (x, z) => {
      const theta = Math.atan2(z - cz, x - cx)
      const edge =
        0.82 + 0.16 * Math.sin(theta * 3 + stack.radius) + 0.08 * Math.sin(theta * 7 - stack.radius)
      return Math.hypot(x - cx, z - cz) < stack.size * edge
    },
  )
  return cells.map(({ site, outline, seed }) => {
    let height = 0
    for (const peak of peaks) {
      const d = Math.hypot(site[0] - peak.x, site[1] - peak.z) / stack.size
      // 尖塔剖面：中间高、四周陡落，外圈留一圈矮柱当岩脚。
      height = Math.max(height, peak.h * Math.max(0, 1 - d * 1.15) ** 2.6, 1.2 * (1 - d))
    }
    // 海蚀柱被浪啃得参差：每根柱 ±15% 的高差，约一成断成矮桩。
    const jag =
      height * (0.8 + 0.2 * seedUnit(seed + 4.2)) * (seedUnit(seed + 5.3) < 0.1 ? 0.45 : 1)
    const top = Math.max(0.6, Math.round(jag / 0.9) * 0.9 + (seedUnit(seed) - 0.5) * 0.5)
    return {
      outline,
      centre: site,
      top,
      base: -13,
      cap: seedUnit(seed + 1) < 0.35 ? 1 : 0,
      tilt: [0.2 * (seedUnit(seed + 2) - 0.5), 0.2 * (seedUnit(seed + 3) - 0.5)],
      moss: smoothstep(top / stack.height, 0.8, 0.96) * 0.75,
    } satisfies Column
  })
}

export function createBlackSandBasalt(surfMaterial: THREE.Material) {
  const group = new THREE.Group()
  group.name = '玄武岩石柱岬角与海蚀柱'
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.88,
  })
  const columns = mergeGeometries([
    columnGeometry([...headlandColumns(), ...stumps()]),
    ...fallen(),
    ...SEA_STACKS.map((stack) => columnGeometry(seaStackColumns(stack))),
  ])!
  const mesh = new THREE.Mesh(columns, material)
  mesh.name = '石柱 · 岬角、断柱与海蚀柱'
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.userData.sceneElementId = 'black-sand-headland'
  group.add(mesh)
  const rings = SEA_STACKS.map((stack) => {
    const [cx, cz] = seaStackCentre(stack)
    const ring = buildFoamRing(
      cx,
      cz,
      (angle) => stack.size * (0.85 + 0.12 * Math.sin(angle * 3 + stack.radius)),
      stack.size > 8 ? 8 : 6,
    )
    const foam = new THREE.Mesh(ring, surfMaterial)
    foam.name = `海蚀柱浪花 · ${stack.id}`
    foam.renderOrder = 4
    group.add(foam)
    return ring
  })
  return {
    group,
    dispose() {
      columns.dispose()
      rings.forEach((ring) => ring.dispose())
      material.dispose()
    },
  }
}

export { headlandAngle }
