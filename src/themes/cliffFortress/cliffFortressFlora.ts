import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

import { distanceToPolygon } from '../shared/polygonField'
import { seedUnit, smoothstep, wobble } from '../shared/proceduralMath'
import { trailStrength } from './cliffFortressGround'
import { collectShelves } from './cliffFortressShelves'
import { villageGardens, villageLayout } from './cliffFortressVillage'
import { ISLANDS, baySlopeHeight, cliffHeightAt, islandAt, nearBridge } from './cliffFortressLand'
import { CLIFF_LAYOUT, inFort, isGrove, terrainAt } from './cliffFortressTerrain'

/**
 * 崖顶植被：海风灌木与少量伞冠小树。
 *
 * 概念图俯视里，顶面上最显眼的是几百团深绿的圆冠灌木：沿崖沿一圈最密（崖顶风大、
 * 只有低矮灌木扎得住），往内陆渐稀，成团不成行；另有少量伞形冠的小树
 * （地中海石松、橄榄一类）点在岬角和步道旁。
 *
 * 规则：
 * - **不上可建格**（与新西兰同一条规矩：树是玩家挪不走的障碍）。可建格之外的崖沿保留带、
 *   灯塔岬、离岛、要塞礁岛才种。
 * - 离崖沿至少 0.7：灌木要坐在平顶上，不能半截悬在崖外。
 * - 避开灯塔、要塞内院、村落、跑道。
 * - 位置全部由位置哈希决定，刷新不变。
 */

/**
 * 灌木、伞冠石松，以及村子一带的橄榄（圆冠、银绿）与意大利柏（细高深绿）——
 * 地中海海岛的植被；第一版满村棕榈读成了热带。
 */
export type PlantKind = 'shrub' | 'tree' | 'olive' | 'cypress'

export interface Plant {
  kind: PlantKind
  x: number
  z: number
  y: number
  scale: number
  yaw: number
  tint: THREE.Color
}

const SHRUB_GREENS = [0x3f6a27, 0x4b7a2e, 0x365c24, 0x5a8034, 0x6b7a2f].map(
  (c) => new THREE.Color(c),
)
const TREE_TINTS = [0xffffff, 0xf0f4e8, 0xe6ecd8].map((c) => new THREE.Color(c))

const LIGHTHOUSE = CLIFF_LAYOUT.lighthouse
const HOUSES = villageLayout()
const SHELVES = collectShelves()
const FORT_KEEP = 3.2

function nearestRim(x: number, z: number): number {
  let distance = Infinity
  for (const island of ISLANDS)
    distance = Math.min(distance, distanceToPolygon(x, z, island.outline))
  return distance
}

/**
 * 灌木颜色：大多是深浅不一的绿，一部分开花——村落附近多是紫红的三角梅，
 * 崖顶零星是黄色的金雀花与浅黄绿的花丛（概念图的前景；纯白的花团在这个尺度读成一坨坨雪）。
 */
const BLOOMS = { village: [0xc24f8e, 0xd66aa3, 0xe0c04a], cliff: [0xd9b43c, 0xb9c25a] }
function shrubTint(x: number, z: number, seed: number): THREE.Color {
  const nearVillage = HOUSES.some((house) => Math.hypot(x - house.x, z - house.z) < 7)
  const bloom = seedUnit(seed + 9.7)
  if (nearVillage && bloom < 0.35)
    return new THREE.Color(
      BLOOMS.village[Math.floor(seedUnit(seed + 10.1) * BLOOMS.village.length)]!,
    )
  if (!nearVillage && bloom < 0.07)
    return new THREE.Color(BLOOMS.cliff[Math.floor(seedUnit(seed + 10.1) * BLOOMS.cliff.length)]!)
  return SHRUB_GREENS[Math.floor(seedUnit(seed + 7.3) * SHRUB_GREENS.length)]!.clone()
}

/** 团块噪声：0～1，灌木成团长在高值处。 */
function clump(x: number, z: number): number {
  return 0.5 + 0.5 * (wobble(x, z, 0.21) * 0.65 + wobble(x + 40, z - 17, 0.53) * 0.35)
}

export function collectPlants(): Plant[] {
  const plants: Plant[] = []
  const step = 1.45
  for (let z = -118; z <= 99; z += step)
    for (let x = -28; x <= 66; x += step) {
      const seed = x * 12.9898 + z * 78.233
      const px = x + (seedUnit(seed) - 0.5) * step * 0.9
      const pz = z + (seedUnit(seed + 1.7) - 0.5) * step * 0.9
      const island = islandAt(px, pz)
      if (!island) continue
      const rim = nearestRim(px, pz)
      if (rim < 0.7) continue
      if (terrainAt(px, pz) === 'buildable') continue
      if (Math.hypot(px - LIGHTHOUSE[0]!, pz - LIGHTHOUSE[1]!) < 6.5) continue
      // 村落：只让开每栋房子周围，房子之间的空地与村边的坡照样长灌木。
      if (
        HOUSES.some(
          (house) =>
            Math.hypot(px - house.x, pz - house.z) < Math.max(house.w, house.d) * 0.75 + 0.6,
        )
      )
        continue
      // 要塞礁岛：内院是要塞，只在礁岛边缘一圈长灌木。
      if (inFort(px, pz) && rim > FORT_KEEP) continue
      // 跑道两侧：跑道本体与机坪之外才长。
      if (Math.abs(px - CLIFF_LAYOUT.runway[0]!) < 7 && Math.abs(pz - CLIFF_LAYOUT.runway[1]!) < 19)
        continue
      // 岩盘上不长灌木（缝里可以，所以只让开石块中心一圈）。
      if (
        SHELVES.some(
          (shelf) =>
            Math.hypot(px - shelf.position[0], pz - shelf.position[2]) < shelf.size[0] * 0.4,
        )
      )
        continue
      // 石拱桥上不长东西。
      if (nearBridge(px, pz, 2.6)) continue
      // 土路上不长灌木。
      if (trailStrength(px, pz) > 0.25) continue
      // 内陆林地（不可建的团块，见 `isGrove`）：成片的灌木与小树，是岛上植被的主体；
      // 崖沿一带是防守的建造带，只剩贴着崖沿的一线灌木。
      const grove = isGrove(px, pz)
      const rimBoost = 1 - smoothstep(rim, 1.2, 7)
      const density = grove ? 0.85 : (0.26 + 0.78 * rimBoost) * smoothstep(clump(px, pz), 0.2, 0.62)
      if (seedUnit(seed + 3.1) > density) continue
      const tree = grove ? seedUnit(seed + 4.3) > 0.55 : rim > 4 && seedUnit(seed + 4.3) > 0.9
      // 湾头缓坡（村子与村子上方）：以橄榄为主、夹几棵柏树，而不是崖顶的灌木丛。
      if (baySlopeHeight(px, pz) !== undefined && seedUnit(seed + 4.9) < 0.55) {
        const cypress = seedUnit(seed + 5.1) < 0.25
        plants.push({
          kind: cypress ? 'cypress' : 'olive',
          x: px,
          z: pz,
          y: cliffHeightAt(px, pz),
          scale: cypress ? 0.85 + seedUnit(seed + 5.9) * 0.4 : 0.75 + seedUnit(seed + 5.9) * 0.4,
          yaw: seedUnit(seed + 6.7) * Math.PI * 2,
          tint: new THREE.Color(1, 1, 1).multiplyScalar(0.92 + seedUnit(seed + 7.3) * 0.12),
        })
        continue
      }
      plants.push({
        kind: tree ? 'tree' : 'shrub',
        x: px,
        z: pz,
        y: cliffHeightAt(px, pz),
        scale: tree ? 0.9 + seedUnit(seed + 5.9) * 0.5 : 0.55 + seedUnit(seed + 5.9) * 0.75,
        yaw: seedUnit(seed + 6.7) * Math.PI * 2,
        tint: tree
          ? TREE_TINTS[Math.floor(seedUnit(seed + 7.3) * TREE_TINTS.length)]!.clone()
          : shrubTint(px, pz, seed),
      })
    }
  // 村里空出来的花园格：一棵柏树（偶尔是橄榄），村子的竖向点缀。
  villageGardens().forEach(({ x, z }, i) => {
    if (nearBridge(x, z, 2.6)) return
    const cypress = i % 3 !== 2
    plants.push({
      kind: cypress ? 'cypress' : 'olive',
      x,
      z,
      y: cliffHeightAt(x, z),
      scale: cypress ? 1 + (i % 2) * 0.2 : 0.9,
      yaw: i * 1.3,
      tint: new THREE.Color(1, 1, 1),
    })
  })
  return plants
}

/** 往几何上烘一层顶点色：顶部亮、底部暗，平直着色下给出体积。 */
function paint(
  geometry: THREE.BufferGeometry,
  colour: (y: number, normalY: number) => THREE.Color,
): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  g.computeVertexNormals()
  const position = g.getAttribute('position')
  const normal = g.getAttribute('normal')
  const colors: number[] = []
  for (let i = 0; i < position.count; i++) {
    const c = colour(position.getY(i), normal.getY(i))
    colors.push(c.r, c.g, c.b)
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.deleteAttribute('uv')
  return g
}

/** 灌木：三团扁球挤在一起，高约 1、宽约 2。颜色由实例色给，这里只烘明暗。 */
export function shrubGeometry(): THREE.BufferGeometry {
  const lobes = [
    [0, 0.45, 0, 0.75],
    [0.55, 0.35, 0.2, 0.55],
    [-0.45, 0.33, -0.3, 0.6],
    [0.1, 0.3, -0.55, 0.5],
  ].map(([x, y, z, r]) => {
    const lobe = new THREE.IcosahedronGeometry(r!, 0)
    lobe.scale(1, 0.72, 1)
    lobe.translate(x!, y!, z!)
    return paint(lobe, (vy, ny) => {
      const shade = 0.72 + 0.28 * THREE.MathUtils.clamp(vy / 0.9, 0, 1) + (ny > 0.5 ? 0.12 : 0)
      return new THREE.Color(shade, shade, shade)
    })
  })
  return mergeGeometries(lobes)!
}

const TRUNK = new THREE.Color(0x6b4f36)
const OLIVE_LEAF = new THREE.Color(0x7f9256)
const OLIVE_LIGHT = new THREE.Color(0x9fae74)
const CYPRESS = new THREE.Color(0x2f4f26)
const CYPRESS_LIGHT = new THREE.Color(0x44683a)

/** 橄榄：一截扭曲的矮干，上面三四团偏银灰的圆冠，比石松低、冠更圆更松。 */
export function oliveGeometry(): THREE.BufferGeometry {
  const trunk = new THREE.CylinderGeometry(0.1, 0.2, 1.1, 5)
  trunk.rotateZ(0.12)
  trunk.translate(0.05, 0.55, 0)
  const parts = [paint(trunk, () => TRUNK)]
  for (const [x, y, z, r] of [
    [0, 1.45, 0, 0.75],
    [0.55, 1.3, 0.25, 0.55],
    [-0.45, 1.35, -0.3, 0.6],
    [0.1, 1.25, -0.55, 0.5],
  ]) {
    const blob = new THREE.IcosahedronGeometry(r!, 0)
    blob.scale(1.1, 0.8, 1.1)
    blob.translate(x!, y!, z!)
    parts.push(paint(blob, (_vy, ny) => (ny > 0.4 ? OLIVE_LIGHT.clone() : OLIVE_LEAF.clone())))
  }
  return mergeGeometries(parts)!
}

/** 意大利柏：细高的深绿纺锤，两节叠起，地中海海岸最有辨识度的竖线。 */
export function cypressGeometry(): THREE.BufferGeometry {
  const trunk = new THREE.CylinderGeometry(0.07, 0.1, 0.5, 5)
  trunk.translate(0, 0.25, 0)
  const parts = [paint(trunk, () => TRUNK)]
  const lower = new THREE.CylinderGeometry(0.42, 0.5, 1.6, 7)
  lower.translate(0, 1.2, 0)
  const upper = new THREE.ConeGeometry(0.42, 2.4, 7)
  upper.translate(0, 3.2, 0)
  for (const g of [lower, upper])
    parts.push(paint(g, (_vy, ny) => (ny > 0.2 ? CYPRESS_LIGHT.clone() : CYPRESS.clone())))
  return mergeGeometries(parts)!
}

const CANOPY = new THREE.Color(0x3d6428)
const CANOPY_LIGHT = new THREE.Color(0x5d8736)

/** 伞冠小树：一截树干、上面两三团压扁的树冠，概念图里的地中海石松/橄榄。 */
export function treeGeometry(): THREE.BufferGeometry {
  const trunk = new THREE.CylinderGeometry(0.12, 0.18, 1.6, 5)
  trunk.translate(0, 0.8, 0)
  const parts = [paint(trunk, () => TRUNK)]
  for (const [x, y, z, r] of [
    [0, 1.9, 0, 1.05],
    [0.6, 1.75, 0.3, 0.7],
    [-0.55, 1.8, -0.2, 0.75],
  ]) {
    const blob = new THREE.IcosahedronGeometry(r!, 0)
    blob.scale(1.15, 0.55, 1.15)
    blob.translate(x!, y!, z!)
    parts.push(paint(blob, (_vy, ny) => (ny > 0.4 ? CANOPY_LIGHT.clone() : CANOPY.clone())))
  }
  return mergeGeometries(parts)!
}

export function buildPlants(
  plants: readonly Plant[],
  material: THREE.Material,
): THREE.InstancedMesh[] {
  const meshes: THREE.InstancedMesh[] = []
  const matrix = new THREE.Matrix4()
  const quaternion = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const names: Record<PlantKind, string> = {
    shrub: '海风灌木',
    tree: '伞冠小树',
    olive: '橄榄树',
    cypress: '意大利柏',
  }
  for (const [kind, geometry] of [
    ['shrub', shrubGeometry()],
    ['tree', treeGeometry()],
    ['olive', oliveGeometry()],
    ['cypress', cypressGeometry()],
  ] as const) {
    const own = plants.filter((plant) => plant.kind === kind)
    const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, own.length))
    mesh.count = own.length
    mesh.name = names[kind]
    own.forEach((plant, i) => {
      quaternion.setFromAxisAngle(up, plant.yaw)
      matrix.compose(
        new THREE.Vector3(plant.x, plant.y - 0.05, plant.z),
        quaternion,
        new THREE.Vector3(plant.scale, plant.scale, plant.scale),
      )
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, plant.tint)
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.castShadow = true
    mesh.receiveShadow = true
    meshes.push(mesh)
  }
  return meshes
}
