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
import { buildFort } from './cliffFortressFort'
import { buildLighthouse, createCliffLighthouseBeam } from './cliffFortressLighthouse'
import { createSwell } from './cliffFortressSwell'
import { readWorldAmbient } from '../shared/softMist'
import { beachOutline, buildBeach, buildQuay, harborObstacles, pierChunks } from './cliffFortressBay'
import { buildVillage } from './cliffFortressVillage'
import {
  ISLANDS,
  buildIsland,
  buildNeckArches,
  cliffHeightAt,
  islandColumns,
} from './cliffFortressLand'
import { buildRockWall } from './cliffFortressColumns'
import { createBiplaneRunwayModel } from '../../rendering/facilities/facilityModels/biplaneRunwayModel'
import { disposeFacilityModelParts } from '../../rendering/facilities/facilityModels/facilityModelCtx'
import { attachDefense, createDefenseController } from './defense/defenseController'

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
  // 陆地颈中段的天然石拱：拱顶内壁与（要塞那条颈的）拱下沙滩（与崖面同材质：顶点色、平直着色）。
  for (const arch of buildNeckArches())
    for (const [name, geometry] of [
      ['陆地颈石拱', arch.vault],
      ['石拱下沙滩', arch.beach],
    ] as const) {
      if (!geometry) continue
      geometries.push(geometry)
      const mesh = new THREE.Mesh(geometry, rockMaterial)
      mesh.name = name
      mesh.castShadow = name === '陆地颈石拱'
      mesh.receiveShadow = true
      // 放进原「石拱桥」地标组：两岛之间的连接仍是这个地标（组原点在世界原点，几何按世界坐标）。
      groups.get('cliff-bridge')!.add(mesh)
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

  const airfield = createBiplaneRunwayModel({ worldWidth: 28, worldDepth: 8, flightRange: 0 })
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
  // 湾头码头台（与护脚乱石）也进距离场：泡沫绕台子一圈。
  const water = createCliffSea([...reefFootprints(reefs), ...harborObstacles()], beachOutline())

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
  // 石拱桥撤了：两座岛现在在地面上由陆地颈连成一块（颈就是主岛轮廓的一部分，见 layout.json 的 `neck`），
  // 颈的中线仍存在 `bridge` 里，给要塞开门朝向、行军路线与植被让路用。岩柱留作海里的礁柱。
  // 桥中岩柱随石拱桥一起撤掉（用户 2026-11-10：原桥一带的石头清理干净）。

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
  // 码头台挂在「沿海步道与观景配套」地标组下（组在原点，按世界坐标摆）：海防的打捞码头
  // （码头位 dock-1）就坐在它的平顶上，台脚是几块护脚乱石。
  const amenities = groups.get('cliff-paths')!
  const quay = new THREE.Mesh(buildQuay(), bayMaterial)
  quay.name = '石砌码头台'
  quay.castShadow = true
  quay.receiveShadow = true
  geometries.push(quay.geometry)
  amenities.add(quay)
  for (const mesh of buildRockWall(pierChunks(), rockWallMaterialFor(materials), '石砌码头')) {
    geometries.push(mesh.geometry)
    amenities.add(mesh)
  }
  // 1.17.0：海湾里原来的度假小船、遮阳伞、棕榈撤掉——这里现在是海防前线，船只由海盗航线负责。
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

  // 海防塔防：控制器挂在世界根上（Game 用 getDefense 找到它），逻辑步由世界的 update 驱动，
  // 所以暂停与倍速都自动跟着游戏时钟走。
  const defense = createDefenseController()
  root.add(defense.root)
  attachDefense(root, defense)
  let lastTime: number | null = null

  let disposed = false
  return {
    root,
    update(time) {
      if (disposed || !Number.isFinite(time)) return
      const dt = lastTime === null ? 0 : Math.min(1, Math.max(0, time - lastTime))
      lastTime = time
      defense.step(dt)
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
      defense.dispose()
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
