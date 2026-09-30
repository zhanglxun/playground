import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { WorldDefinition, WorldRuntime } from '../types'
import { placeLandmark } from '../shared/landmarkPlacement'
import { loadCliffMeshBatches } from './cliffFortressMeshAsset'
import { createCliffSea } from './cliffFortressSea'
import { createCliffMaterial } from './cliffFortressMaterials'
import { buildPlants, collectPlants } from './cliffFortressFlora'
import { collectReefs, reefFootprints } from './cliffFortressReefs'
import { GROUND_MASK_RECT, createGroundMask } from './cliffFortressGround'
import { buildVillage } from './cliffFortressVillage'
import { ISLANDS, buildIsland, cliffHeightAt, islandColumns } from './cliffFortressLand'
import { buildRockWall } from './cliffFortressColumns'
import { createBiplaneRunwayModel } from '../../rendering/facilities/facilityModels/biplaneRunwayModel'
import { disposeFacilityModelParts } from '../../rendering/facilities/facilityModels/facilityModelCtx'

/**
 * 0.9.0 起地形由代码生成（`cliffFortressLand.ts`），同步就位。
 *
 * 旧 Blender 网格里只剩灯塔、要塞建筑、折桥三组还在用，当作**占位**，到 R6 / R9 各自重建后
 * 再撤；它们仍是异步挂进来的（见 {@link loadCliffMeshBatches}）。旧网格里的地形和步道两组
 * 不再挂：前者被代码地形取代，后者贴着旧地形的起伏，放到平顶上会悬空或穿地。
 */
const PLACEHOLDER_GROUPS = new Set(['cliff-lighthouse', 'cliff-fort', 'cliff-bridge'])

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
  // 礁石带：露出水面的礁岩与海蚀柱并进海岸距离场，泡沫绕着它们转。
  const reefs = collectReefs()
  const water = createCliffSea(reefFootprints(reefs))
  for (const mesh of [
    ...buildRockWall(reefs.rocks, rockWallMaterialFor(materials), '礁岩'),
    ...buildRockWall(reefs.stacks, rockWallMaterialFor(materials), '海蚀柱'),
  ]) {
    geometries.push(mesh.geometry)
    terrain.add(mesh)
  }
  root.add(water.root)

  let disposed = false
  const ready = loadCliffMeshBatches().then((batches) => {
    // 加载期间世界可能已经被销毁（切主题、编辑器重建），此时不能再往树上挂东西，
    // 也不能把几何体记进 `geometries`——那份清单已经释放过了。
    if (disposed) {
      for (const batch of batches) batch.geometry.dispose()
      return
    }
    for (const batch of batches) {
      if (!PLACEHOLDER_GROUPS.has(batch.group)) {
        batch.geometry.dispose()
        continue
      }
      const group = groups.get(batch.group)!
      let material = materials.get(batch.material)
      if (!material) {
        material = createCliffMaterial(batch.material)
        materials.set(batch.material, material)
      }
      geometries.push(batch.geometry)
      const mesh = new THREE.Mesh(batch.geometry, material)
      mesh.name = `${batch.group}/${batch.material}`
      mesh.castShadow = true
      mesh.receiveShadow = true
      group.add(mesh)
    }
  })

  return {
    root,
    ready,
    update(time) {
      if (!disposed && Number.isFinite(time)) water.update(time)
    },
    dispose() {
      if (disposed) return
      disposed = true
      water.dispose()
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
