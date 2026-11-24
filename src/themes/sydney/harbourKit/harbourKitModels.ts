import * as THREE from 'three'
import type {
  DecorationModelBuilder,
  DecorationModelInstance,
} from '../../../rendering/decorations/decorationModels/decorationModelRegistry'
import { createAssetUserData, decodeBakedGeometry, type BakedAssetFile } from './polyfork/geometry'
import harbourMasterHutData from './polyfork/harbour-master-hut.json'
import promenadeShelterData from './polyfork/promenade-shelter.json'
import boardwalkRailingRunData from './polyfork/boardwalk-railing-run.json'

export type SydneyHarbourKitModelKey =
  'sydney-harbour-master-hut' | 'sydney-promenade-shelter' | 'sydney-boardwalk-railing-run'

export interface SydneyHarbourKitPreviewMeta {
  readonly key: SydneyHarbourKitModelKey
  readonly name: string
  readonly purpose: string
  readonly budgetTriangles: number
  readonly originalTriangles: number
  readonly finalTriangles: number
  readonly hasNightGlow: boolean
  readonly sourcePage: string
  readonly credit: string
  readonly modifications: string
}

export const BOARDWALK_RAILING_LENGTH = 4.0
const BOARDWALK_RAILING_RAW_LENGTH = 3.2
const BOARDWALK_RAILING_SCALE_X = BOARDWALK_RAILING_LENGTH / BOARDWALK_RAILING_RAW_LENGTH

interface EmissiveBinding {
  readonly material: THREE.MeshStandardMaterial
  readonly maxIntensity: number
}

interface PooledBucket {
  readonly name: string
  readonly geometry: THREE.BufferGeometry
  readonly spec: BakedAssetFile['meshes'][string]['material']
}

interface SharedGeometryEntry {
  readonly buckets: readonly PooledBucket[]
  refs: number
}

/**
 * 只共享解码后的几何，**绝不共享材质**。
 * 建造预览（`rendering/build/PreviewAppearance.ts` 的 `softenPreview`）会就地把预览件材质
 * 改为半透明并关闭深度写入；材质一旦跨实例共享，预览会连带污染已摆放的同类装饰。
 */
const geometryPool = new Map<SydneyHarbourKitModelKey, SharedGeometryEntry>()

function acquireBuckets(
  key: SydneyHarbourKitModelKey,
  asset: BakedAssetFile,
  scaleX = 1,
): readonly PooledBucket[] {
  let entry = geometryPool.get(key)
  if (!entry) {
    const buckets: PooledBucket[] = []
    for (const [bucketName, meshData] of Object.entries(asset.meshes)) {
      const geometry = decodeBakedGeometry(meshData, asset)
      if (scaleX !== 1) {
        geometry.scale(scaleX, 1, 1)
      }
      buckets.push({
        name: bucketName,
        geometry,
        spec: meshData.material,
      })
    }
    entry = { buckets, refs: 0 }
    geometryPool.set(key, entry)
  }
  entry.refs += 1
  return entry.buckets
}

function releaseBuckets(key: SydneyHarbourKitModelKey): void {
  const entry = geometryPool.get(key)
  if (!entry) return
  entry.refs -= 1
  if (entry.refs <= 0) {
    entry.buckets.forEach(({ geometry }) => geometry.dispose())
    geometryPool.delete(key)
  }
}

function buildBakedAssetModel(
  modelName: SydneyHarbourKitModelKey,
  asset: BakedAssetFile,
  scaleX = 1,
): DecorationModelInstance {
  const group = new THREE.Group()
  group.name = modelName
  group.userData.asset = createAssetUserData(asset)

  const buckets = acquireBuckets(modelName, asset, scaleX)
  const materials: THREE.MeshStandardMaterial[] = []
  const nightBindings: EmissiveBinding[] = []

  for (const bucket of buckets) {
    const { spec } = bucket
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: spec.roughness,
      metalness: 0,
      transparent: spec.transparent,
      opacity: spec.opacity,
      depthWrite: !spec.transparent,
    })

    if (spec.emissive !== undefined && spec.emissiveIntensity !== undefined) {
      material.emissive.setHex(spec.emissive)
      material.emissiveIntensity = 0
      nightBindings.push({ material, maxIntensity: spec.emissiveIntensity })
    }

    const mesh = new THREE.Mesh(bucket.geometry, material)
    mesh.name = `${modelName}:${bucket.name}`
    mesh.castShadow = !spec.transparent
    mesh.receiveShadow = true
    group.add(mesh)

    materials.push(material)
  }

  let disposed = false
  const instance: DecorationModelInstance = {
    group,
    dispose() {
      if (disposed) return
      disposed = true
      releaseBuckets(modelName)
      materials.forEach((material) => material.dispose())
    },
  }

  if (nightBindings.length > 0) {
    return {
      ...instance,
      update(_elapsedGameSeconds: number, daylight: number) {
        if (disposed) return
        const nightFactor = Math.max(0, Math.min(1, 1 - daylight))
        for (const binding of nightBindings) {
          binding.material.emissiveIntensity = nightFactor * binding.maxIntensity
        }
      },
    }
  }

  return instance
}

/** 港务长小屋（Polyfork coast-and-boardwalk 套件，CC BY 4.0，保持 0.8× 等比）。 */
export function createHarbourMasterHutModel(): DecorationModelInstance {
  return buildBakedAssetModel('sydney-harbour-master-hut', harbourMasterHutData as BakedAssetFile)
}

/** 海滨遮阳棚（Polyfork coast-and-boardwalk 套件，CC BY 4.0，保持 0.8× 等比）。 */
export function createPromenadeShelterModel(): DecorationModelInstance {
  return buildBakedAssetModel('sydney-promenade-shelter', promenadeShelterData as BakedAssetFile)
}

/**
 * 木栈道护栏段（Polyfork coast-and-boardwalk 套件，CC BY 4.0）。
 * 仅沿长轴（X）由 3.2 拉伸至 4.0 以对齐 2×1 网格占地实现首尾无缝相接，高度与厚度不变。
 */
export function createBoardwalkRailingRunModel(): DecorationModelInstance {
  return buildBakedAssetModel(
    'sydney-boardwalk-railing-run',
    boardwalkRailingRunData as BakedAssetFile,
    BOARDWALK_RAILING_SCALE_X,
  )
}

/** 返回当前共享几何池条目数（主要用于测试验证引用计数释放无泄漏）。 */
export function getHarbourKitPoolStats(): { readonly geometryEntries: number } {
  return { geometryEntries: geometryPool.size }
}

export interface BoardwalkRailingPlacement {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly rotationY?: number
}

export interface InstancedBoardwalkRailing {
  readonly group: THREE.Group
  readonly segmentCount: number
  dispose(): void
}

/**
 * 按材质桶创建实例化的木栈道护栏段（每材质桶一个 InstancedMesh），
 * 复用与可建造护栏段相同的 4.0 单位几何与 CC BY 4.0 署名元数据。
 */
export function createInstancedBoardwalkRailing(
  placements: readonly BoardwalkRailingPlacement[],
  groupName = 'Sydney Harbour Waterfront Railing',
): InstancedBoardwalkRailing {
  const asset = boardwalkRailingRunData as BakedAssetFile
  const group = new THREE.Group()
  group.name = groupName
  group.userData.asset = createAssetUserData(asset)
  group.userData.instanceCount = placements.length

  const buckets = acquireBuckets('sydney-boardwalk-railing-run', asset, BOARDWALK_RAILING_SCALE_X)
  const materials: THREE.MeshStandardMaterial[] = []
  const dummy = new THREE.Object3D()

  for (const bucket of buckets) {
    const { spec } = bucket
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: spec.roughness,
      metalness: 0,
      transparent: spec.transparent,
      opacity: spec.opacity,
      depthWrite: !spec.transparent,
    })
    const batch = new THREE.InstancedMesh(bucket.geometry, material, placements.length)
    batch.name = `${groupName}:${bucket.name}`
    batch.castShadow = !spec.transparent
    batch.receiveShadow = true

    placements.forEach(({ x, y, z, rotationY = 0 }, index) => {
      dummy.position.set(x, y, z)
      dummy.rotation.set(0, rotationY, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      batch.setMatrixAt(index, dummy.matrix)
    })
    batch.instanceMatrix.needsUpdate = true
    batch.computeBoundingBox()
    batch.computeBoundingSphere()

    group.add(batch)
    materials.push(material)
  }

  let disposed = false
  return {
    group,
    segmentCount: placements.length,
    dispose() {
      if (disposed) return
      disposed = true
      releaseBuckets('sydney-boardwalk-railing-run')
      materials.forEach((material) => material.dispose())
    },
  }
}

/** 悉尼港湾套件三件套可建造装饰模型工厂映射。 */
export const SYDNEY_HARBOUR_KIT_MODELS: Readonly<
  Record<SydneyHarbourKitModelKey, DecorationModelBuilder>
> = {
  'sydney-harbour-master-hut': createHarbourMasterHutModel,
  'sydney-promenade-shelter': createPromenadeShelterModel,
  'sydney-boardwalk-railing-run': createBoardwalkRailingRunModel,
}

export const SYDNEY_HARBOUR_KIT_META: readonly SydneyHarbourKitPreviewMeta[] = [
  {
    key: 'sydney-harbour-master-hut',
    name: "港务长小屋 · Harbour Master's Hut",
    purpose: '悉尼港湾样板区小屋/服务亭模块（海港海洋区可建造装饰）',
    budgetTriangles: 1800,
    originalTriangles: harbourMasterHutData.originalTriangles,
    finalTriangles: harbourMasterHutData.finalTriangles,
    hasNightGlow: true,
    sourcePage: harbourMasterHutData.sourcePage,
    credit: harbourMasterHutData.credit,
    modifications: harbourMasterHutData.modifications,
  },
  {
    key: 'sydney-promenade-shelter',
    name: '海滨遮阳棚 · Promenade Shelter',
    purpose: '悉尼港湾样板区候场遮阳/休憩棚模块（海港海洋区可建造装饰）',
    budgetTriangles: 1600,
    originalTriangles: promenadeShelterData.originalTriangles,
    finalTriangles: promenadeShelterData.finalTriangles,
    hasNightGlow: true,
    sourcePage: promenadeShelterData.sourcePage,
    credit: promenadeShelterData.credit,
    modifications: promenadeShelterData.modifications,
  },
  {
    key: 'sydney-boardwalk-railing-run',
    name: '木栈道护栏段 · Boardwalk Railing Run',
    purpose: '悉尼港湾路缘/水边护栏单段（沿 X 拉伸至 4.0，可首尾无缝拼接）',
    budgetTriangles: 700,
    originalTriangles: boardwalkRailingRunData.originalTriangles,
    finalTriangles: boardwalkRailingRunData.finalTriangles,
    hasNightGlow: false,
    sourcePage: boardwalkRailingRunData.sourcePage,
    credit: boardwalkRailingRunData.credit,
    modifications: `${boardwalkRailingRunData.modifications} 运行时仅沿 X 轴拉伸 1.25 倍至 4.0 单位对齐 2×1 占地，高度与厚度不变。`,
  },
]
