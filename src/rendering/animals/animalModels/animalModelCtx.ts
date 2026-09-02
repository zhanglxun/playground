import * as THREE from 'three'

import type {
  AnimalModelBuilder,
  AnimalModelContext,
  AnimalModelParts,
  AnimalPartSpec,
} from './animalModelTypes'

/**
 * 跑一个 builder，收集它建的部件与资源。
 *
 * 资源登记放在 ctx 而不是交给 builder 返回，是为了让"建了几何但忘了登记"在结构上
 * 难以发生——`dispose()` 漏一份几何不会报错，只会慢慢漏显存。
 */
export function buildAnimalModel(builder: AnimalModelBuilder): AnimalModelParts {
  const parts: AnimalPartSpec[] = []
  const geometries: THREE.BufferGeometry[] = []
  const materials: THREE.MeshStandardMaterial[] = []
  const ctx: AnimalModelContext = {
    material(parameters) {
      const material = new THREE.MeshStandardMaterial(parameters)
      materials.push(material)
      return material
    },
    part(spec) {
      geometries.push(spec.geometry)
      parts.push(spec)
    },
  }
  const traits = builder(ctx)
  return { ...traits, parts, geometries, materials }
}
