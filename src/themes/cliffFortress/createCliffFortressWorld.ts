import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { WorldDefinition, WorldRuntime } from '../types'
import { placeLandmark } from '../shared/landmarkPlacement'
import { createCliffSea } from './cliffFortressSea'
import { createCliffMaterial } from './cliffFortressMaterials'
import { buildPlants, collectPlants } from './cliffFortressFlora'
import { collectReefs, reefFootprints } from './cliffFortressReefs'
import { collectShelves } from './cliffFortressShelves'
import { GROUND_MASK_RECT, createGroundMask } from './cliffFortressGround'
import { PILLAR, buildBridge, buildFort, pillarCap, pillarChunks } from './cliffFortressFort'
import { buildLighthouse, createCliffLighthouseBeam } from './cliffFortressLighthouse'
import { createSwell } from './cliffFortressSwell'
import { readWorldAmbient } from '../shared/softMist'
import {
  BOATS,
  HULLS,
  beachOutline,
  boatGeometry,
  buildBeach,
  palmGeometry,
  palmSpots,
  pierChunks,
  umbrellaGeometry,
  umbrellaSpots,
} from './cliffFortressBay'
import { buildVillage } from './cliffFortressVillage'
import { ISLANDS, buildIsland, cliffHeightAt, islandColumns } from './cliffFortressLand'
import { buildRockWall } from './cliffFortressColumns'
import { createBiplaneRunwayModel } from '../../rendering/facilities/facilityModels/biplaneRunwayModel'
import { disposeFacilityModelParts } from '../../rendering/facilities/facilityModels/facilityModelCtx'

/**
 * 崖岛要塞的世界：0.9.0 起全部由代码生成、同步就位——地形是轮廓函数（`cliffFortressLand.ts`），
 * 崖壁、礁石、植被、村落、海湾、要塞、桥、灯塔各有自己的模块。旧 Blender 网格
 * （`public/models/cliff-fortress.glb`）与它的加载链路已经撤掉，归档在 git tag
 * `archive/cliff-fortress-blender-terrain`。
 */
/** 崖壁石块、礁石、海蚀柱共用一种材质：平直着色，颜色全走顶点色 × 实例色。 */
function rockWallMaterialFor(
  materials: Map<string, THREE.MeshStandardMaterial>,
): THREE.MeshStandardMaterial {
  let material = materials.get('cliff-rock-wall')
  if (!material) {
    material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.92,
    })
    materials.set('cliff-rock-wall', material)
  }
  return material
}

export function createCliffFortressWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = '崖岛要塞'
  const geometries: THREE.BufferGeometry[] = []
  const materials = new Map<string, THREE.MeshStandardMaterial>()
  const groups = new Map<string, THREE.Group>()
  // Retain stable editor roots even when a region has no separate meshes yet.
  for (const placement of definition.landmarks) {
    if (placement.id === 'cliff-runway') continue
    const group = new THREE.Group()
    group.name = placement.id
    placeLandmark(group, definition, placement.id)
    groups.set(placement.id, group)
    root.add(group)
  }

  // 崖顶植被：挂在原来的 `cliff-planting` 地标组里（组在原点，植被按世界坐标生成）。
  const plantMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.9,
  })
  materials.set('cliff-plants', plantMaterial)
  for (const mesh of buildPlants(collectPlants(), plantMaterial)) {
    geometries.push(mesh.geometry)
    groups.get('cliff-planting')!.add(mesh)
  }

  // 陆地：三块岛各一张平顶 + 一圈崖面，同材质合批（草、石各一次绘制）。
  const terrain = new THREE.Group()
  terrain.name = 'cliff-terrain'
  terrain.userData.sceneElementId = 'cliff-terrain'
  // 草地带一张地表遮罩：土路网与裸露地烘成贴图，按世界坐标取样，不加几何。
  const groundMask = createGroundMask()
  const grassMaterial = createCliffMaterial('grass', {
    texture: groundMask,
    rect: GROUND_MASK_RECT,
  })
  // 背板不再叠旧石材那套横带着色器：它现在只在石块之间的裂缝里露出来。
  const rockMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.95,
  })
  materials.set('grass', grassMaterial)
  materials.set('cliff-rock', rockMaterial)
  const islandParts = ISLANDS.map(buildIsland)
  for (const [kind, material] of [
    ['top', grassMaterial],
    ['cliff', rockMaterial],
  ] as const) {
    // 湾头缓坡与平顶同材质，并进同一批。
    const parts =
      kind === 'top'
        ? islandParts.flatMap((part) => [part.top, part.slope])
        : islandParts.map((part) => part.cliff)
    const merged = mergeGeometries(parts.filter((part) => part.getIndex()!.count > 0))
    geometries.push(merged)
    const mesh = new THREE.Mesh(merged, material)
    mesh.name = `cliff-terrain/${kind}`
    mesh.castShadow = kind === 'cliff'
    mesh.receiveShadow = true
    terrain.add(mesh)
  }
  // 崖壁石块：几百块倒角石头，每种形变一个实例化批次；平直着色，颜色走实例色。
  const rockWallMaterial = rockWallMaterialFor(materials)
  for (const mesh of buildRockWall(
    ISLANDS.flatMap((island) => islandColumns(island).flatMap((column) => column.chunks)),
    rockWallMaterial,
  )) {
    geometries.push(mesh.geometry)
    terrain.add(mesh)
  }
  // 各岛的零件已经并进三批，原件释放。
  for (const part of islandParts)
    for (const geometry of [part.top, part.slope, part.cliff]) geometry.dispose()
  root.add(terrain)

  // 湾头村落：按地形函数取高（旧版要等网格到位再做射线，网格一撤就全掉到默认高度）。
  // 房子本身到 R8 重新设计。
  const villageGroup = groups.get('cliff-village')!
  // `buildVillage()` 按**世界坐标**生成，地标组自带摆位变换；先乘组变换的逆，几何落回组内。
  villageGroup.updateMatrix()
  const toVillageLocal = new THREE.Matrix4().copy(villageGroup.matrix).invert()
  for (const [kind, geometry] of Object.entries(buildVillage(cliffHeightAt))) {
    geometry.applyMatrix4(toVillageLocal)
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    let material = materials.get(kind)
    if (!material) {
      material = createCliffMaterial(kind)
      materials.set(kind, material)
    }
    geometries.push(geometry)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = `cliff-village/${kind}`
    mesh.castShadow = true
    mesh.receiveShadow = true
    villageGroup.add(mesh)
  }

  const airfield = createBiplaneRunwayModel({ worldWidth: 44, worldDepth: 10, flightRange: 0 })
  const runway = new THREE.Group()
  runway.name = '共享双翼机 · 静态停机样板'
  // Parked aircraft and hangar face the village end of the island.
  airfield.group.rotation.y = -Math.PI / 2
  runway.add(airfield.group)
  placeLandmark(runway, definition, 'cliff-runway')
  root.add(runway)
  // 崖顶岩盘：灯塔岬朝外海一侧成片，别处零星。挂在原来的 `cliff-shelves` 地标组（在原点）。
  for (const mesh of buildRockWall(collectShelves(), rockWallMaterialFor(materials), '崖顶岩盘')) {
    geometries.push(mesh.geometry)
    groups.get('cliff-shelves')!.add(mesh)
  }

  // 礁石带：露出水面的礁岩与海蚀柱并进海岸距离场，泡沫绕着它们转。
  const reefs = collectReefs()
  const water = createCliffSea(
    [...reefFootprints(reefs), [PILLAR.x, PILLAR.z, PILLAR.radius * 1.05]],
    beachOutline(),
  )

  // 礁岛要塞（地标组局部坐标）、石拱桥与岩柱（原点组，世界坐标）。
  const fortMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.9,
  })
  materials.set('cliff-fort-stone', fortMaterial)
  const fort = new THREE.Mesh(buildFort(), fortMaterial)
  fort.name = '礁岛要塞'
  fort.castShadow = true
  fort.receiveShadow = true
  geometries.push(fort.geometry)
  groups.get('cliff-fort')!.add(fort)
  const bridge = new THREE.Mesh(buildBridge(), fortMaterial)
  bridge.name = '绕岩柱石拱桥'
  bridge.castShadow = true
  bridge.receiveShadow = true
  geometries.push(bridge.geometry)
  groups.get('cliff-bridge')!.add(bridge)
  const pillarTop = new THREE.Mesh(pillarCap(), fortMaterial)
  pillarTop.name = '岩柱顶草'
  geometries.push(pillarTop.geometry)
  groups.get('cliff-bridge')!.add(pillarTop)
  for (const mesh of buildRockWall(pillarChunks(), rockWallMaterialFor(materials), '桥中岩柱')) {
    geometries.push(mesh.geometry)
    groups.get('cliff-bridge')!.add(mesh)
  }

  // 湾头度假区：沙滩、石砌码头、小船、遮阳伞、棕榈（见 `cliffFortressBay.ts`）。
  const bayMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.9,
  })
  materials.set('cliff-bay', bayMaterial)
  const beach = new THREE.Mesh(buildBeach(), bayMaterial)
  beach.name = '湾头沙滩'
  beach.receiveShadow = true
  geometries.push(beach.geometry)
  terrain.add(beach)
  // 码头、小船、遮阳伞、棕榈挂在「沿海步道与观景配套」地标组下（组在原点，按世界坐标摆）。
  const amenities = groups.get('cliff-paths')!
  for (const mesh of buildRockWall(pierChunks(), rockWallMaterialFor(materials), '石砌码头')) {
    geometries.push(mesh.geometry)
    amenities.add(mesh)
  }
  const place = (
    geometry: THREE.BufferGeometry,
    spots: ReadonlyArray<{ x: number; y: number; z: number; yaw: number; scale?: number }>,
    name: string,
  ) => {
    const mesh = new THREE.InstancedMesh(geometry, bayMaterial, Math.max(1, spots.length))
    mesh.count = spots.length
    mesh.name = name
    const matrix = new THREE.Matrix4()
    spots.forEach((spot, i) =>
      mesh.setMatrixAt(
        i,
        matrix.compose(
          new THREE.Vector3(spot.x, spot.y, spot.z),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spot.yaw),
          new THREE.Vector3().setScalar(spot.scale ?? 1),
        ),
      ),
    )
    mesh.instanceMatrix.needsUpdate = true
    mesh.castShadow = true
    mesh.receiveShadow = true
    geometries.push(geometry)
    amenities.add(mesh)
  }
  HULLS.forEach((colour, hull) =>
    place(
      boatGeometry(colour),
      BOATS.filter((boat) => boat.hull === hull).map((boat) => ({ ...boat, y: -0.12 })),
      `小船/${hull}`,
    ),
  )
  const umbrellas = umbrellaSpots()
  for (const colour of new Set(umbrellas.map((spot) => spot.colour)))
    place(
      umbrellaGeometry(new THREE.Color(colour)),
      umbrellas
        .filter((spot) => spot.colour === colour)
        .map((spot) => ({
          x: spot.x,
          y: cliffHeightAt(spot.x, spot.z) + 0.2,
          z: spot.z,
          yaw: spot.x,
        })),
      `遮阳伞/${colour.toString(16)}`,
    )
  place(
    palmGeometry(),
    palmSpots().map(([x, z], i) => ({
      x,
      y: cliffHeightAt(x, z),
      z,
      yaw: i * 1.7,
      scale: 1.1 + (i % 3) * 0.12,
    })),
    '棕榈',
  )
  for (const mesh of [
    ...buildRockWall(reefs.rocks, rockWallMaterialFor(materials), '礁岩'),
    ...buildRockWall(reefs.stacks, rockWallMaterialFor(materials), '海蚀柱'),
  ]) {
    geometries.push(mesh.geometry)
    terrain.add(mesh)
  }
  // 迎浪外岸：几道一路推向崖脚的浪脊（概念图右侧外海）。
  // 直接挂在世界根下、由自己释放：挂进海的子树会被 `coastSea.dispose()` 顺手释放一次，
  // 所有权就成了两份。
  const swell = createSwell()
  root.add(water.root, swell.mesh)

  // 岬角灯塔与守塔人小屋（地标组局部坐标），夜里有一道扫过海面的光束。
  const lighthouseGroup = groups.get('cliff-lighthouse')!
  const lighthouse = new THREE.Mesh(buildLighthouse(), fortMaterial)
  lighthouse.name = '岬角灯塔'
  lighthouse.castShadow = true
  lighthouse.receiveShadow = true
  geometries.push(lighthouse.geometry)
  lighthouseGroup.add(lighthouse)
  const beam = createCliffLighthouseBeam()
  lighthouseGroup.add(beam.root)

  let disposed = false
  return {
    root,
    update(time) {
      if (disposed || !Number.isFinite(time)) return
      water.update(time)
      swell.update(time, readWorldAmbient(root).daylight)
      beam.update(time, root)
    },
    dispose() {
      if (disposed) return
      disposed = true
      water.dispose()
      swell.dispose()
      beam.dispose()
      groundMask.dispose()
      disposeFacilityModelParts(airfield)
      geometries.forEach((g) => g.dispose())
      materials.forEach((m) => {
        for (const texture of new Set([m.map, m.normalMap, m.roughnessMap])) texture?.dispose()
        m.dispose()
      })
      root.removeFromParent()
      root.clear()
    },
  }
}
