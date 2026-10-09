import * as THREE from 'three'

import { seedUnit } from '../shared/proceduralMath'
import { createRockFoam } from './blackSandRockFoam'
import { rivuletPaths } from './blackSandLavaFx'
import {
  beachWeight,
  TUNDRA_OUTCROPS,
  VOLCANO,
  blackSandHeight,
  blackSandTerrainAt,
  volcanoRelief,
  coastEdgeAt,
  headlandAt,
  lavaAt,
  lobe,
  shoreAt,
} from './blackSandTerrain'

/**
 * 岸石：黑色圆钝的玄武岩块。
 *
 * 概念图里两处：沙滩上缘一排（黑沙和苔原的交界，挡住两者的硬接缝），以及南滩以外的
 * 整圈低矮岩岸——石头散在水线上下，浪在石缝里碎开。**宁少勿多**：岩岸段按沿岸噪声
 * 成簇、簇间留空，避免读成一圈均匀的石头项链。
 *
 * 三种形变，各一个实例化批次。
 */

const VARIANTS = 3

export interface RockSpot {
  position: [number, number, number]
  size: number
  yaw: number
  variant: number
  tint: number
  heightScale?: number
  /** 内陆风化石：颜色更浅。 */
  pale?: boolean
  /** 熔岩地结壳板块：压扁的黑岩，顶面略亮才读得出隆起。 */
  crust?: boolean
}

/** 沿岸一周的岸石摆位（确定性）。 */
export function blackSandRockSpots(): RockSpot[] {
  const spots: RockSpot[] = []
  const add = (angle: number, shapedR: number, size: number, salt: number, heightScale = 1) => {
    const scale = lobe(angle)
    const x = Math.cos(angle) * shapedR * scale,
      z = Math.sin(angle) * shapedR * scale
    // 埋进地里三成：石头是从地里长出来的，不是摆在上面。
    // 石柱岬角上不摆圆石。
    if (headlandAt(x, z) > 0.02 || lavaAt(x, z) > 0.02) return
    // 占地（水平半径约 1.3 倍尺寸）不许压到可建格：设施会和石头穿模。
    for (let dx = -size * 1.3; dx <= size * 1.3; dx += 1)
      for (let dz = -size * 1.3; dz <= size * 1.3; dz += 1)
        if (blackSandTerrainAt(x + dx, z + dz) === 'buildable') return
    const y = blackSandHeight(x, z) - size * 0.3
    spots.push({
      position: [x, y, z],
      size,
      yaw: seedUnit(salt * 3.1) * Math.PI * 2,
      variant: Math.floor(seedUnit(salt * 5.7) * VARIANTS),
      tint: seedUnit(salt * 9.3),
      heightScale,
    })
  }
  let salt = 1
  const steps = 2200
  for (let i = 0; i < steps; i++) {
    const angle = (i / steps) * Math.PI * 2
    const beach = beachWeight(angle)
    const edge = coastEdgeAt(angle),
      shore = shoreAt(angle)
    salt++
    const roll = seedUnit(salt * 1.37)
    if (beach > 0.6) {
      // 滩顶一排：每 ~1.7 单位一块，偶尔断开；后排小一些。
      const cluster = Math.sin(angle * 19 + 0.7) + 0.45 * Math.sin(angle * 43)
      if (i % 3 !== 0 || roll < 0.18 || cluster < -0.1) continue
      add(angle, edge + 0.9 + seedUnit(salt * 2.3) * 1.6, 1.1 + roll * 1.2, salt)
      if (roll > 0.55) add(angle + 0.004, edge - 0.1, 0.7 + roll * 0.6, salt + 0.5)
      continue
    }
    // 岩岸：概念图里整圈是**一条厚厚的大黑岩带**——大块岩石骑在水线上，中等的散在岸坡，
    // 小的泡在浅礁里，每块外面绕一圈白沫。全景的黑白蓝对比几乎都集中在这一圈，
    // 上一版只有一条细黑线加零星石头，对比全被中间那片草地抢走了。
    // 带子按沿岸噪声有疏有密（不是均匀项链），偶尔断开露出草坡伸到水边。
    if (beach > 0.3) continue
    const band =
      0.55 +
      0.32 * Math.sin(angle * 7 + 1.1) +
      0.24 * Math.sin(angle * 13 - 0.7) +
      0.14 * Math.sin(angle * 29)
    // 缺口处没有大岩，只留零星小石：草坡一直伸到水边，岸线才有节奏。
    if (band < 0.42) {
      if (seedUnit(salt * 8.8) < 0.08)
        add(angle, shore + seedUnit(salt * 6.6) * 4, 0.6 + seedUnit(salt * 3.9) * 0.7, salt + 0.6)
      continue
    }
    const roll2 = seedUnit(salt * 2.71)
    // 大岩：骑在水线上，一半在水里。
    if (roll < 0.34 * band)
      add(
        angle,
        shore - 1.5 + seedUnit(salt * 4.1) * 4,
        1.8 + roll2 * roll2 * 4.2,
        salt,
        1.15 + seedUnit(salt * 7.3) * 0.5,
      )
    // 中岩：岸坡上与水线外。
    if (roll2 < 0.5 * band)
      add(
        angle + 0.003,
        THREE.MathUtils.lerp(edge + 1.5, shore + 5, seedUnit(salt * 5.9)),
        1.1 + roll * 1.6,
        salt + 0.3,
      )
    // 小石：泡在浅礁里。
    if (seedUnit(salt * 8.8) < 0.3 * band)
      add(
        angle - 0.003,
        shore + 3 + seedUnit(salt * 6.6) * 7,
        0.6 + seedUnit(salt * 3.9) * 0.9,
        salt + 0.6,
      )
  }
  // 熔岩地与苔原的交界：一圈碎黑石把边收硬（不然只是一圈颜色糊开）。
  for (let z = -15; z <= 40; z += 1.4)
    for (let x = 78; x <= 135; x += 1.4) {
      salt++
      const lava = lavaAt(x, z)
      if (lava < 0.12 || lava > 0.6 || seedUnit(salt * 3.3) > 0.55) continue
      const size = 0.5 + seedUnit(salt * 6.1) * 1.1
      spots.push({
        position: [x, blackSandHeight(x, z) - size * 0.3, z],
        size,
        yaw: seedUnit(salt * 3.1) * Math.PI * 2,
        variant: Math.floor(seedUnit(salt * 5.7) * VARIANTS),
        tint: 0.5,
      })
    }
  // 熔岩地上的结壳板块：低矮压扁的黑岩，疏密成片、避开细流。没有它三角洲只是一块平的黑色贴纸，
  // 白天看不出是一片凝固的熔岩；有了它，表面有隆起、断面和阴影，细流从板块缝里穿过。
  const rivulets = rivuletPaths()
  for (let z = -15; z <= 40; z += 1.25)
    for (let x = 80; x <= 140; x += 1.25) {
      salt++
      const lava = lavaAt(x, z)
      if (lava < 0.75) continue
      const patch = Math.sin(x * 0.21 + 1.3) * Math.sin(z * 0.27 - 0.4) + 0.5 * Math.sin(x * 0.53 + z * 0.41)
      if (patch < -0.15 || seedUnit(salt * 3.3) > 0.34) continue
      const jx = x + (seedUnit(salt * 1.9) - 0.5) * 1.1,
        jz = z + (seedUnit(salt * 2.9) - 0.5) * 1.1
      const size = 1.2 + seedUnit(salt * 6.1) * 1.6
      if (
        rivulets.some((path) =>
          path.points.some(([px, , pz]) => Math.hypot(px - jx, pz - jz) < size * 0.95 + 0.7),
        )
      )
        continue
      spots.push({
        position: [jx, blackSandHeight(jx, jz) - size * 0.12, jz],
        size,
        yaw: seedUnit(salt * 3.1) * Math.PI * 2,
        variant: Math.floor(seedUnit(salt * 5.7) * VARIANTS),
        tint: 0.3 + seedUnit(salt * 9.1) * 0.3,
        heightScale: 0.45 + seedUnit(salt * 4.4) * 0.3,
        crust: true,
      })
    }
  // A few rock groups on protected lower slopes break the flower-ring silhouette.
  // Check the full footprint against the terrain classification, not only its centre.
  for (let z = -104; z < -15; z += 5) {
    for (let x = -56; x < 53; x += 5) {
      salt++
      const relief = volcanoRelief(x, z)
      if (relief < 0.8 || relief > 6 || seedUnit(salt * 4.7) > 0.14) continue
      const size = 1.1 + seedUnit(salt * 6.2) * 1.5
      if (
        [-1, 1].some((dx) =>
          [-1, 1].some(
            (dz) => blackSandTerrainAt(x + dx * size * 1.3, z + dz * size * 1.3) !== 'background',
          ),
        )
      )
        continue
      spots.push({
        position: [x, blackSandHeight(x, z) - size * 0.25, z],
        size,
        yaw: salt,
        variant: salt % VARIANTS,
        tint: seedUnit(salt),
      })
    }
  }
  // 岩组：主岩带四块伴生石，大小拉开。每簇随机转个角度、缩放一点，免得八簇一个模样。
  // 颜色比岸石浅（风化的灰，概念图里内陆石头是中灰带亮顶），草地上读成石头，不是黑洞。
  TUNDRA_OUTCROPS.forEach(([cx, cz], index) => {
    const turn = seedUnit(index * 7.3 + 1) * Math.PI * 2
    const spread = 0.85 + seedUnit(index * 3.1 + 2) * 0.4
    for (const [ox, oz, size] of [
      // 伴生石要落在主岩**外面**（主岩水平半径约 1.15 × 尺寸），否则全埋进主岩里只看得见一块。
      [0, 0, 1.9],
      [2.7, 0.6, 1.0],
      [-2.4, 1.3, 0.85],
      [0.6, -2.7, 0.7],
      [-1.6, -2.1, 0.5],
    ] as const) {
      salt++
      const dx = (ox * Math.cos(turn) - oz * Math.sin(turn)) * spread
      const dz = (ox * Math.sin(turn) + oz * Math.cos(turn)) * spread
      const x = cx + dx,
        z = cz + dz
      spots.push({
        position: [x, blackSandHeight(x, z) - size * 0.3, z],
        size,
        yaw: salt * 1.3,
        variant: salt % VARIANTS,
        tint: 0.8,
        heightScale: size > 2 ? 1.35 : 1,
        pale: true,
      })
    }
  })
  // Collapse debris sits inside the crater, leaving the central steam vent clear.
  // Reuse the same faceted rock batches and sample the actual interior height.
  for (let i = 0; i < 18; i++) {
    const a = i * 2.39996
    const centre = [
      [-6, -2],
      [4, 4.5],
      [3, -6],
    ][Math.floor(i / 6)]!
    const radius = i % 6 === 0 ? 0 : 1.2 + seedUnit(i + 6100) * 1.2
    const x = VOLCANO.x + centre[0]! + Math.cos(a) * radius
    const z = VOLCANO.z + centre[1]! + Math.sin(a) * radius * 0.75
    const size = i % 6 === 0 ? 2.3 : 0.45 + seedUnit(i + 6200) * 0.8
    spots.push({
      position: [x, blackSandHeight(x, z) - size * 0.35, z],
      size,
      yaw: a + 0.4,
      variant: i % VARIANTS,
      tint: 0.25 + seedUnit(i + 6300) * 0.35,
    })
  }
  return spots
}

function rockGeometry(variant: number): THREE.BufferGeometry {
  const base = new THREE.IcosahedronGeometry(1, 1)
  const position = base.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    // 按方向（而不是顶点序号）取扰动：共享位置的顶点扰动一致，网格不会裂开。
    const k = seedUnit(
      Math.round(x * 97) * 0.31 +
        Math.round(y * 89) * 0.57 +
        Math.round(z * 83) * 0.73 +
        variant * 11,
    )
    const r = 0.82 + 0.3 * k
    // 底平、顶圆钝：压扁一点，底部再收平。
    position.setXYZ(i, x * r * 1.15, Math.max(-0.45, y * r * 0.72), z * r)
  }
  const geometry = base.toNonIndexed()
  base.dispose()
  geometry.computeVertexNormals()
  const normal = geometry.getAttribute('normal')
  const colors = new Float32Array(normal.count * 3)
  for (let i = 0; i < normal.count; i++) {
    // 顶面风化发灰、侧面深、底面最暗。
    const up = normal.getY(i)
    const shade = up > 0.55 ? 1.25 : up < -0.3 ? 0.6 : 0.92
    colors.set([shade, shade, shade], i * 3)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geometry
}

export function createBlackSandRocks(clock: { value: number }) {
  const spots = blackSandRockSpots()
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.92,
  })
  const group = new THREE.Group()
  group.name = '岸石 · 滩顶一排与岩岸碎石'
  const geometries: THREE.BufferGeometry[] = []
  const matrix = new THREE.Matrix4(),
    quaternion = new THREE.Quaternion(),
    colour = new THREE.Color()
  for (let variant = 0; variant < VARIANTS; variant++) {
    const mine = spots.filter((spot) => spot.variant === variant)
    if (!mine.length) continue
    const geometry = rockGeometry(variant)
    geometries.push(geometry)
    const mesh = new THREE.InstancedMesh(geometry, material, mine.length)
    mine.forEach((spot, index) => {
      quaternion.setFromEuler(new THREE.Euler(0, spot.yaw, 0))
      matrix.compose(
        new THREE.Vector3(...spot.position),
        quaternion,
        new THREE.Vector3(spot.size, spot.size * (spot.heightScale ?? 1), spot.size),
      )
      mesh.setMatrixAt(index, matrix)
      // 黑里带一点冷灰与暖褐。
      colour
        .setHex(0x47494e)
        .lerp(new THREE.Color(spot.tint > 0.5 ? 0x63625c : 0x41464a), Math.abs(spot.tint - 0.5))
      if (spot.position[1] < 1.2) colour.multiplyScalar(0.7)
      if (spot.pale) colour.multiplyScalar(1.45)
      if (spot.crust) colour.multiplyScalar(1.35)
      mesh.setColorAt(index, colour)
    })
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
  }
  const foam = createRockFoam(spots, clock)
  group.add(foam.mesh)
  return {
    group,
    dispose() {
      geometries.forEach((g) => g.dispose())
      material.dispose()
      foam.dispose()
    },
  }
}
