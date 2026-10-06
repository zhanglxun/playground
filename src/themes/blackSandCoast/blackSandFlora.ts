import * as THREE from 'three'

import { seedUnit, wobble } from '../shared/proceduralMath'
import { inColumnBand } from './blackSandHeadland'
import {
  GROUND_Y,
  tundraOutcropRelief,
  TARN,
  tarnDepression,
  VOLCANO,
  blackSandHeight,
  blackSandTerrainAt,
  coastEdgeAt,
  headlandAt,
  lavaAt,
  shapedRadius,
  shoreAt,
  volcanoRelief,
} from './blackSandTerrain'

/**
 * 苔原植被：草丛（tussock）与羽扇豆。北方调，**不种树**。
 *
 * 只种在**不可建**的绿地上——可建格一棵都不放（设施会盖在上面穿模，翡翠孤峰同规矩）：
 * 火山下坡还没秃的那一圈、石柱岬角顶上的草坡、苔原外缘与沙滩/岩岸交界的那一圈。
 * 可建平地的细节交给地表着色器（草丛起伏、色斑、花点）。
 *
 * 宁少勿多：草丛按噪声成片，羽扇豆只在几处成簇。
 */

export interface PlantSpot {
  kind: 'tussock' | 'lupine'
  position: [number, number, number]
  scale: number
  yaw: number
  tint: number
}

const isBuildableGround = (x: number, z: number) =>
  Math.abs(blackSandHeight(x, z) - GROUND_Y) < 0.01

/** 是不是长草的不可建绿地。 */
function greenWild(x: number, z: number): boolean {
  const h = blackSandHeight(x, z)
  if (h < 1.2 || isBuildableGround(x, z) || lavaAt(x, z) > 0.02) return false
  const knoll = tundraOutcropRelief(x, z)
  if (knoll > 0.01 && knoll < 0.15) return true
  // 湖岸一圈：水面以上、可建面以下的那道缓坡长莎草，不进水里。
  const tarn = tarnDepression(x, z)
  if (tarn > 0) return h > TARN.water + 0.12
  const angle = Math.atan2(z, x)
  const r = shapedRadius(x, z)
  const edge = coastEdgeAt(angle)
  const frame = { edge, shore: shoreAt(angle) }
  if (inColumnBand(angle, r, frame)) return false
  // 火山：只到苔线（约四分之一山高）。
  const relief = volcanoRelief(x, z)
  if (relief > 0.15) return relief / VOLCANO.height < 0.2 + 0.06 * wobble(x, z, 0.07)
  // 岬角草坡、苔原外缘一圈。
  return headlandAt(x, z) > 0.01 || (r > edge - 2 && r < edge + 0.8)
}

export function blackSandPlantSpots(): PlantSpot[] {
  const spots: PlantSpot[] = []
  const step = 1.05
  let salt = 0
  for (let z = -150; z <= 150; z += step)
    for (let x = -150; x <= 150; x += step) {
      salt++
      const jx = x + (seedUnit(salt * 1.3) - 0.5) * step,
        jz = z + (seedUnit(salt * 2.9) - 0.5) * step
      if (!greenWild(jx, jz)) continue
      const patch = 0.5 + 0.5 * wobble(jx, jz, 0.22)
      // 岩组四周的一圈草丛不按片区稀疏：石头脚下长草，石头才扎在地里。
      const onKnoll = tundraOutcropRelief(jx, jz) > 0.01 || tarnDepression(jx, jz) > 0
      if (!onKnoll && patch < 0.62) continue
      const roll = seedUnit(salt * 5.1)
      const lupineField = 0.5 + 0.5 * wobble(jx + 300, jz, 0.05)
      const kind = lupineField > 0.7 && roll < 0.45 ? 'lupine' : 'tussock'
      if (kind === 'tussock' && roll > 0.2 + 0.7 * patch) continue
      const scale = kind === 'lupine' ? 0.8 + roll * 0.6 : 0.7 + seedUnit(salt * 7.7) * 0.7
      const margin = scale * 0.95
      if (
        [-1, 1].some((dx) =>
          [-1, 1].some(
            (dz) => blackSandTerrainAt(jx + dx * margin, jz + dz * margin) === 'buildable',
          ),
        )
      )
        continue
      spots.push({
        kind,
        position: [jx, blackSandHeight(jx, jz) - 0.05, jz],
        scale,
        yaw: seedUnit(salt * 3.7) * Math.PI * 2,
        tint: seedUnit(salt * 8.3),
      })
    }
  return spots
}

type Point = [number, number, number]

/** Curved strips with a raised midrib, matching the shared coastal foliage's volume. */
function curvedBlade(
  width: number,
  height: number,
  lean: number,
  yaw: number,
  origin: Point = [0, 0, 0],
): number[] {
  const points: Point[][] = []
  const segments = 3
  const dx = Math.cos(yaw),
    dz = Math.sin(yaw)
  for (let j = 0; j <= segments; j++) {
    const t = j / segments
    const w = width * (0.18 + 0.82 * Math.sin(Math.PI * t)) * (1 - t)
    const x = origin[0] + dx * lean * t * t,
      z = origin[2] + dz * lean * t * t
    const y = origin[1] + height * Math.sin(t * 1.85)
    points.push([
      [x - dz * w, y, z + dx * w],
      [x, y + Math.sin(Math.PI * t) * width * 0.3, z],
      [x + dz * w, y, z - dx * w],
    ])
  }
  const positions: number[] = []
  for (let j = 0; j < segments; j++) {
    const row = points[j]!,
      next = points[j + 1]!
    for (const [a, b] of [
      [0, 1],
      [1, 2],
    ] as const) {
      positions.push(...row[a]!, ...next[a]!, ...row[b]!)
      if (j < segments - 1) positions.push(...row[b]!, ...next[a]!, ...next[b]!)
    }
  }
  return positions
}

function foliageGeometry(positions: number[], colors: number[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

/** Two height layers spread from a compact rooted clump; broad bases taper to bent tips. */
function tussockGeometry(): THREE.BufferGeometry {
  const positions: number[] = [],
    colors: number[] = []
  const base = new THREE.Color(0x4d683a),
    tip = new THREE.Color(0x81954f)
  for (let k = 0; k < 9; k++) {
    const inner = k > 5
    const h = (inner ? 0.62 : 0.36) + seedUnit(k * 3.1) * 0.25
    const leaf = curvedBlade(
      inner ? 0.075 : 0.11,
      h,
      inner ? 0.48 : 0.88,
      k * 2.4 + seedUnit(k) * 0.4,
    )
    positions.push(...leaf)
    for (let i = 0; i < leaf.length; i += 3) {
      const c = base.clone().lerp(tip, THREE.MathUtils.clamp(leaf[i + 1]! / h, 0, 1) * 0.8)
      colors.push(c.r, c.g, c.b)
    }
  }
  return foliageGeometry(positions, colors)
}

/** Two staggered flower spikes: visible stems, individual florets and palmate basal leaves. */
function lupineGeometry(): THREE.BufferGeometry {
  const positions: number[] = [],
    colors: number[] = []
  const green = new THREE.Color(0x526c3e),
    purple = new THREE.Color(0x8061a7),
    pale = new THREE.Color(0xb1a0cf)
  const append = (vertices: number[], colour: THREE.Color) => {
    positions.push(...vertices)
    for (let i = 0; i < vertices.length; i += 3) colors.push(colour.r, colour.g, colour.b)
  }
  for (const [sx, sz, h] of [
    [-0.15, 0.02, 1.8],
    [0.23, 0.16, 1.3],
  ]) {
    const stemSource = new THREE.CylinderGeometry(0.014, 0.024, h!, 5)
    const stem = stemSource.toNonIndexed()
    stemSource.dispose()
    stem.translate(sx!, h! / 2, sz!)
    append(Array.from(stem.getAttribute('position').array), green)
    stem.dispose()
    // 6 层 × 4 朵：游戏镜头下单朵小花不到一个像素，8 × 5 只是多出来的面。
    for (let tier = 0; tier < 6; tier++) {
      const t = tier / 6,
        y = h! * (0.43 + 0.55 * t)
      const radius = 0.13 * (1 - t * 0.7)
      const colour = purple.clone().lerp(pale, t * 0.8)
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI * 2) / 4 + tier * 0.7,
          dx = Math.cos(a),
          dz = Math.sin(a)
        const w = radius * 0.75
        const root: Point = [sx!, y - 0.045, sz!]
        const left: Point = [sx! + dx * radius - dz * w, y + 0.025, sz! + dz * radius + dx * w]
        const right: Point = [sx! + dx * radius + dz * w, y + 0.025, sz! + dz * radius - dx * w]
        const peak: Point = [sx! + dx * radius * 1.2, y + 0.1, sz! + dz * radius * 1.2]
        append([...root, ...left, ...peak, ...root, ...peak, ...right], colour)
      }
    }
  }
  for (let palm = 0; palm < 3; palm++) {
    const a = palm * 2.4,
      origin: Point = [Math.cos(a) * 0.22, 0.18 + palm * 0.07, Math.sin(a) * 0.22]
    for (let k = 0; k < 5; k++)
      append(curvedBlade(0.09, 0.24, 0.48, a - 0.9 + k * 0.45, origin), green)
  }
  return foliageGeometry(positions, colors)
}

export function createBlackSandFlora() {
  const spots = blackSandPlantSpots()
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    side: THREE.DoubleSide,
  })
  const group = new THREE.Group()
  group.name = '苔原植被 · 草丛与羽扇豆'
  const geometries: THREE.BufferGeometry[] = []
  const matrix = new THREE.Matrix4(),
    quaternion = new THREE.Quaternion(),
    colour = new THREE.Color()
  for (const [kind, build] of [
    ['tussock', tussockGeometry],
    ['lupine', lupineGeometry],
  ] as const) {
    const mine = spots.filter((spot) => spot.kind === kind)
    if (!mine.length) continue
    const geometry = build()
    geometries.push(geometry)
    const mesh = new THREE.InstancedMesh(geometry, material, mine.length)
    mesh.name = kind === 'tussock' ? '草丛' : '羽扇豆'
    mine.forEach((spot, index) => {
      quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), spot.yaw)
      matrix.compose(
        new THREE.Vector3(...spot.position),
        quaternion,
        new THREE.Vector3(spot.scale, spot.scale * (0.85 + spot.tint * 0.3), spot.scale),
      )
      mesh.setMatrixAt(index, matrix)
      // 草丛有黄有绿；羽扇豆有深紫有浅紫，偶尔一株粉白。
      if (kind === 'tussock') colour.setScalar(0.85 + spot.tint * 0.3)
      else colour.setHex(spot.tint > 0.85 ? 0xf2d6e6 : 0xffffff)
      mesh.setColorAt(index, colour)
    })
    mesh.castShadow = kind === 'lupine'
    mesh.receiveShadow = true
    group.add(mesh)
  }
  return {
    group,
    count: spots.length,
    dispose() {
      geometries.forEach((g) => g.dispose())
      material.dispose()
    },
  }
}
