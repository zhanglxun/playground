import * as THREE from 'three'

import { seedUnit, wobble } from '../shared/proceduralMath'
import { inColumnBand } from './blackSandHeadland'
import {
  GROUND_Y,
  VOLCANO,
  blackSandHeight,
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
  const step = 1.5
  let salt = 0
  for (let z = -150; z <= 150; z += step)
    for (let x = -150; x <= 150; x += step) {
      salt++
      const jx = x + (seedUnit(salt * 1.3) - 0.5) * step,
        jz = z + (seedUnit(salt * 2.9) - 0.5) * step
      if (!greenWild(jx, jz)) continue
      const patch = 0.5 + 0.5 * wobble(jx, jz, 0.09)
      const roll = seedUnit(salt * 5.1)
      const lupineField = 0.5 + 0.5 * wobble(jx + 300, jz, 0.05)
      const kind = lupineField > 0.82 && roll < 0.45 ? 'lupine' : 'tussock'
      if (kind === 'tussock' && roll > 0.25 + 0.6 * patch) continue
      spots.push({
        kind,
        position: [jx, blackSandHeight(jx, jz) - 0.05, jz],
        scale: kind === 'lupine' ? 0.8 + roll * 0.6 : 0.7 + seedUnit(salt * 7.7) * 0.7,
        yaw: seedUnit(salt * 3.7) * Math.PI * 2,
        tint: seedUnit(salt * 8.3),
      })
    }
  return spots
}

function blade(width: number, height: number, lean: number, yaw: number): number[] {
  // 一片叶：底宽顶尖的三角，向外倾斜。
  const cx = Math.cos(yaw),
    cz = Math.sin(yaw)
  const px = -cz * width,
    pz = cx * width
  return [px, 0, pz, -px, 0, -pz, cx * lean, height, cz * lean]
}

/** 草丛：七八片外倾的细叶，底深顶黄（枯梢）。 */
function tussockGeometry(): THREE.BufferGeometry {
  const positions: number[] = [],
    colors: number[] = []
  const base = new THREE.Color(0x4d6a35),
    tip = new THREE.Color(0xb7ad6a)
  for (let k = 0; k < 8; k++) {
    const yaw = (k / 8) * Math.PI * 2 + seedUnit(k) * 0.6
    const h = 0.55 + seedUnit(k * 3.1) * 0.35
    positions.push(...blade(0.09, h, 0.28 + seedUnit(k * 1.7) * 0.2, yaw))
    for (const c of [base, base, tip]) colors.push(c.r, c.g, c.b)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

/** 羽扇豆：一根紫色花穗（细锥）加底部几片绿叶。 */
function lupineGeometry(): THREE.BufferGeometry {
  const spike = new THREE.ConeGeometry(0.11, 0.75, 6).toNonIndexed()
  spike.translate(0, 0.62, 0)
  const purple = new THREE.Color(0x7a5bb4),
    pale = new THREE.Color(0xb59ad8)
  const spikeColors: number[] = []
  const sp = spike.getAttribute('position')
  for (let i = 0; i < sp.count; i++) {
    // 花穗下深上浅。
    const c = purple.clone().lerp(pale, THREE.MathUtils.clamp((sp.getY(i) - 0.25) / 0.75, 0, 1))
    spikeColors.push(c.r, c.g, c.b)
  }
  spike.setAttribute('color', new THREE.Float32BufferAttribute(spikeColors, 3))
  spike.deleteAttribute('uv')
  const leaves = new THREE.BufferGeometry()
  const leafPositions: number[] = [],
    leafColors: number[] = []
  const green = new THREE.Color(0x56763c)
  for (let k = 0; k < 5; k++) {
    leafPositions.push(...blade(0.07, 0.3, 0.35, (k / 5) * Math.PI * 2))
    for (let v = 0; v < 3; v++) leafColors.push(green.r, green.g, green.b)
  }
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(leafPositions, 3))
  leaves.setAttribute('color', new THREE.Float32BufferAttribute(leafColors, 3))
  leaves.computeVertexNormals()
  spike.computeVertexNormals()
  const merged = new THREE.BufferGeometry()
  const pos = [...(spike.getAttribute('position').array as Float32Array), ...leafPositions]
  const col = [...spikeColors, ...leafColors]
  merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  merged.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  merged.computeVertexNormals()
  spike.dispose()
  leaves.dispose()
  return merged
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
    mesh.castShadow = false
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
