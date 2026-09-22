import * as THREE from 'three'
import type { WorldDefinition, WorldRuntime } from '../types'
import { placeLandmark } from '../shared/landmarkPlacement'
import { loadCliffMeshBatches } from './cliffFortressMeshAsset'
import { createCliffWater } from './cliffFortressWater'
import { createCliffMaterial } from './cliffFortressMaterials'
import { buildRockShelves } from './cliffFortressRockShelves'
import { buildVillage } from './cliffFortressVillage'
import { createBiplaneRunwayModel } from '../../rendering/facilities/facilityModels/biplaneRunwayModel'
import { disposeFacilityModelParts } from '../../rendering/facilities/facilityModels/facilityModelCtx'

/**
 * Blender 分组保持各自可选中；组内按材质合批。
 *
 * 地形网格是**异步**挂进来的（见 {@link loadCliffMeshBatches}）：工厂同步返回 root，水体和
 * 飞机立刻就位，地形在 `ready` 兑现时补挂。`WorldFactory` 契约本身仍是同步的，八个主题和
 * SceneManager 都不用改。
 */
export function createCliffFortressWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = '崖岛要塞 · Blender 建模样板'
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

  // 崖顶岩盘：阶段 1 从网格里剥掉，这里程序化重建，挂回原来的地标组保住编辑粒度。
  const shelfGeometry = buildRockShelves()
  const shelfMaterial = createCliffMaterial('stone')
  materials.set('stone', shelfMaterial)
  geometries.push(shelfGeometry)
  const shelves = new THREE.Mesh(shelfGeometry, shelfMaterial)
  shelves.name = 'cliff-shelves/stone'
  shelves.castShadow = true
  shelves.receiveShadow = true
  groups.get('cliff-shelves')!.add(shelves)

  const airfield = createBiplaneRunwayModel({ worldWidth: 44, worldDepth: 10, flightRange: 0 })
  const runway = new THREE.Group()
  runway.name = '共享双翼机 · 静态停机样板'
  // Parked aircraft and hangar face the village end of the island.
  airfield.group.rotation.y = -Math.PI / 2
  runway.add(airfield.group)
  placeLandmark(runway, definition, 'cliff-runway')
  root.add(runway)
  const water = createCliffWater()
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
      let group = groups.get(batch.group)
      if (!group) {
        group = new THREE.Group()
        group.name = batch.group
        if (batch.group === 'cliff-terrain') group.userData.sceneElementId = batch.group
        else placeLandmark(group, definition, batch.group)
        groups.set(batch.group, group)
        root.add(group)
      }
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

    // 湾头村落：阶段 1 剥掉后由代码重建。原件是 12 栋同尺寸盒子摆成 5 单位网格、
    // 墙比占地还高；这里按概念图改成矮墙大坡顶的簇状聚落，外加一座钟楼。
    //
    // **必须等地形到位再建**：每栋要按真实地面高度落基座。先前用一条只按 z 拟合的
    // 近似曲线，忽略了 x 向起伏，结果整片房子吊在半空。
    const terrain = groups.get('cliff-terrain')
    root.updateMatrixWorld(true)
    const raycaster = new THREE.Raycaster()
    const down = new THREE.Vector3(0, -1, 0)
    const from = new THREE.Vector3()
    const sampleGround = (x: number, z: number): number => {
      if (!terrain) return definition.environment.groundSurfaceY
      from.set(x, 60, z)
      raycaster.set(from, down)
      const hit = raycaster.intersectObject(terrain, true)[0]
      return hit ? hit.point.y : definition.environment.groundSurfaceY
    }
    const villageGroup = groups.get('cliff-village')!
    // `buildVillage()` 按**世界坐标**生成（它要对世界里的地形投射取高），但地标组自带
    // 摆位变换（这里是 3.73, 8, 11）。直接挂进去会被再偏移一次——整片房子抬高 8 个单位
    // 吊在半空。所以先乘一次组变换的逆，几何落回组内局部坐标，和 Blender 导出的口径一致。
    villageGroup.updateMatrix()
    const toVillageLocal = new THREE.Matrix4().copy(villageGroup.matrix).invert()
    for (const [kind, geometry] of Object.entries(buildVillage(sampleGround))) {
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
  })

  return {
    root,
    ready,
    update(time) {
      if (!disposed) water.update(time)
    },
    dispose() {
      if (disposed) return
      disposed = true
      water.dispose()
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
