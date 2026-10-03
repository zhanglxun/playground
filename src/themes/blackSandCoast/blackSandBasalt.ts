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
  { id: 'broad', angle: SOUTH + 0.84, radius: 166, size: 11, height: 22, peaks: 3 },
  { id: 'spire', angle: SOUTH + 1.02, radius: 160, size: 6, height: 26, peaks: 2 },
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
      Math.round(surface / HEADLAND_STEP) * HEADLAND_STEP + (seedUnit(seed) - 0.3) * 0.8 - broken
    const roll = seedUnit(seed + 4.4)
    const cap: Column['cap'] = roll < 0.1 && top > 1.5 ? 2 : roll < 0.78 ? 1 : 0
    const tiltAngle = seedUnit(seed + 8.8) * Math.PI * 2
    columns.push({
      outline,
      centre: site,
      top,
      base: -4,
      cap,
      tilt: [Math.cos(tiltAngle) * 0.23, Math.sin(tiltAngle) * 0.23],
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

/** A shared rocky foot and tapering, weathered spires; not an extrusion histogram. */
export function seaStackGeometry(stack: (typeof SEA_STACKS)[number]): THREE.BufferGeometry {
  const [cx, cz] = seaStackCentre(stack)
  const positions: number[] = [],
    colors: number[] = []
  const fractions = [-0.14, 0, 0.09, 0.19, 0.31, 0.45, 0.57, 0.69, 0.8, 0.9, 0.97, 1]
  const radii = [1.03, 1, 0.87, 0.92, 0.76, 0.8, 0.61, 0.59, 0.38, 0.34, 0.14, 0.025]
  const peaks = stack.id === 'broad' ? 3 : 1
  for (let peak = 0; peak < peaks; peak++) {
    const yaw = peak * 2.4 + 0.3
    const offset = peaks > 1 ? stack.size * 0.43 : 0
    const x0 = cx + Math.cos(yaw) * offset,
      z0 = cz + Math.sin(yaw) * offset
    const height = stack.height * (peak === 0 ? 1 : peak === 1 ? 0.88 : 0.69)
    const radius = stack.size * (peaks > 1 ? 0.57 : 0.91)
    const sides = 14
    const rings = fractions.map((f, j) =>
      Array.from({ length: sides }, (_, k) => {
        const a = (k / sides) * Math.PI * 2 + 0.07 * Math.sin(j * 1.6 + peak)
        const jag = 0.83 + 0.3 * seedUnit(k * 13.7 + peak * 9.3)
        const r = radius * radii[j]! * jag * (0.92 + 0.16 * seedUnit(k * 17.1 + j * 8.4 + peak))
        return new THREE.Vector3(
          x0 + Math.cos(a) * r + Math.sin(f * 4.6 + peak) * radius * f * 0.3,
          (f +
            (j > 1 && j < fractions.length - 1 ? (seedUnit(k * 13 + j * 3.1) - 0.5) * 0.035 : 0)) *
            height,
          z0 + Math.sin(a) * r + Math.sin(f * 3.4 + peak) * radius * f * 0.18,
        )
      }),
    )
    for (let j = 0; j < rings.length - 1; j++) {
      for (let k = 0; k < sides; k++) {
        const next = (k + 1) % sides
        const a = rings[j]![k]!,
          b = rings[j]![next]!,
          c = rings[j + 1]![k]!,
          d = rings[j + 1]![next]!
        const shade = new THREE.Color(0x57595b).multiplyScalar(
          0.78 + 0.28 * seedUnit(k * 3.1 + peak) + 0.08 * seedUnit(j * 13.2 + k),
        )
        for (const v of [a, c, b, b, c, d]) {
          positions.push(v.x, v.y, v.z)
          const colour = shade.clone().multiplyScalar(v.y < 0.3 ? 0.65 : 1)
          if (v.y > height * 0.7 && seedUnit(k * 9.8 + peak) > 0.64)
            colour.lerp(new THREE.Color(0x64704b), 0.6)
          colors.push(colour.r, colour.g, colour.b)
        }
      }
    }
  }
  // Low irregular fragments anchor the tall silhouettes instead of a clean conical foot.
  const fragment = new THREE.IcosahedronGeometry(1, 0)
  const fp = fragment.getAttribute('position')
  for (let k = 0; k < 9; k++) {
    const a = k * 2.4 + stack.radius
    const size = 0.8 + seedUnit(k * 7.3 + stack.radius) * 1.7
    const r = stack.size * (0.72 + seedUnit(k * 3.8) * 0.35)
    const shade = new THREE.Color(0x44494c).multiplyScalar(0.8 + seedUnit(k * 2.1) * 0.3)
    for (let i = 0; i < fp.count; i++) {
      positions.push(
        cx + Math.cos(a) * r + fp.getX(i) * size,
        0.1 + fp.getY(i) * size * 0.85,
        cz + Math.sin(a) * r + fp.getZ(i) * size,
      )
      colors.push(shade.r, shade.g, shade.b)
    }
  }
  fragment.dispose()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

/** Sparse bent grass tufts sit on actual column caps, not the lowered terrain underneath. */
function capTufts(columns: readonly Column[]): THREE.BufferGeometry {
  const positions: number[] = [],
    colors: number[] = []
  const base = new THREE.Color(0x596b39),
    tip = new THREE.Color(0x9ba466)
  for (const column of columns) {
    const [x, z] = column.centre
    const seed = seedUnit(x * 3.7 + z * 9.1)
    if (column.moss < 0.35 || seed < 0.68) continue
    const y = column.top - (column.cap === 2 ? 0.3 : 0) + 0.015
    for (let k = 0; k < 6; k++) {
      const a = k * 2.4 + seed * 4
      const dx = Math.cos(a),
        dz = Math.sin(a),
        w = 0.06
      const h = 0.65 + seedUnit(k * 8.1 + x) * 0.4
      const p = [
        [x - dz * w, y, z + dx * w],
        [x + dz * w, y, z - dx * w],
        [x + dx * 0.2 - dz * w, y + h * 0.7, z + dz * 0.2 + dx * w],
        [x + dx * 0.2 + dz * w, y + h * 0.7, z + dz * 0.2 - dx * w],
        [x + dx * 0.55, y + h, z + dz * 0.55],
      ]
      for (const order of [
        [0, 1, 2],
        [1, 3, 2],
        [2, 3, 4],
      ]) {
        for (const face of [order, [...order].reverse()])
          for (const n of face) {
            positions.push(...p[n]!)
            const c = n === 4 ? tip : base
            colors.push(c.r, c.g, c.b)
          }
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

export function createBlackSandBasalt(surfMaterial: THREE.Material) {
  const group = new THREE.Group()
  group.name = '玄武岩石柱岬角与海蚀柱'
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.88,
  })
  const headland = headlandColumns()
  const columns = mergeGeometries([
    columnGeometry([...headland, ...stumps()], true),
    capTufts(headland),
    ...fallen(),
    ...SEA_STACKS.map(seaStackGeometry),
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
