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

interface EmissiveBinding {
  readonly material: THREE.MeshStandardMaterial
  readonly maxIntensity: number
}

function buildBakedAssetModel(modelName: string, asset: BakedAssetFile): DecorationModelInstance {
  const group = new THREE.Group()
  group.name = modelName
  group.userData.asset = createAssetUserData(asset)

  const geometries: THREE.BufferGeometry[] = []
  const materials: THREE.MeshStandardMaterial[] = []
  const nightBindings: EmissiveBinding[] = []

  for (const [bucketName, meshData] of Object.entries(asset.meshes)) {
    const geometry = decodeBakedGeometry(meshData, asset)
    const spec = meshData.material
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

    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = `${modelName}:${bucketName}`
    mesh.castShadow = !spec.transparent
    mesh.receiveShadow = true
    group.add(mesh)

    geometries.push(geometry)
    materials.push(material)
  }

  let disposed = false
  const instance: DecorationModelInstance = {
    group,
    dispose() {
      if (disposed) return
      disposed = true
      geometries.forEach((geometry) => geometry.dispose())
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

/** 港务长小屋（Polyfork coast-and-boardwalk 套件，CC BY 4.0，离线烘焙待审）。 */
export function createHarbourMasterHutModel(): DecorationModelInstance {
  return buildBakedAssetModel('sydney-harbour-master-hut', harbourMasterHutData as BakedAssetFile)
}

/** 海滨遮阳棚（Polyfork coast-and-boardwalk 套件，CC BY 4.0，离线烘焙待审）。 */
export function createPromenadeShelterModel(): DecorationModelInstance {
  return buildBakedAssetModel('sydney-promenade-shelter', promenadeShelterData as BakedAssetFile)
}

/** 木栈道护栏段（Polyfork coast-and-boardwalk 套件，CC BY 4.0，离线烘焙待审）。 */
export function createBoardwalkRailingRunModel(): DecorationModelInstance {
  return buildBakedAssetModel(
    'sydney-boardwalk-railing-run',
    boardwalkRailingRunData as BakedAssetFile,
  )
}

/** 仅用于模型画廊人工视觉验收，尚未接入悉尼场景或可建造装饰注册表。 */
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
    purpose: '悉尼港湾样板区小屋/服务亭模块（待审）',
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
    purpose: '悉尼港湾样板区候场遮阳/休憩棚模块（待审）',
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
    purpose: '悉尼港湾样板区路缘/水边护栏单段，后续按路径实例化（待审）',
    budgetTriangles: 700,
    originalTriangles: boardwalkRailingRunData.originalTriangles,
    finalTriangles: boardwalkRailingRunData.finalTriangles,
    hasNightGlow: false,
    sourcePage: boardwalkRailingRunData.sourcePage,
    credit: boardwalkRailingRunData.credit,
    modifications: boardwalkRailingRunData.modifications,
  },
]
