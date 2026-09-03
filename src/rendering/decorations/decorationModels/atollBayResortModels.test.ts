import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { ATOLL_BAY_RESORT_DECORATION_MODELS } from './atollBayResortModels'
import { DECORATION_MODEL_REGISTRY } from './decorationModelRegistry'

/** 收集挂在这棵子树上的全部几何体与材质（去重）。 */
function collectResources(root: THREE.Object3D): {
  geometries: Set<THREE.BufferGeometry>
  materials: Set<THREE.Material>
} {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    geometries.add(object.geometry)
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      materials.add(material)
    }
  })
  return { geometries, materials }
}

function boundingSize(group: THREE.Object3D): THREE.Vector3 {
  return new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3())
}

describe('Atoll bay resort decoration models', () => {
  it('builds every declared key with real geometry', () => {
    expect(Object.keys(ATOLL_BAY_RESORT_DECORATION_MODELS)).toEqual([
      'atoll-palm-lounger',
      'atoll-striped-parasol',
      'atoll-sandcastle',
      'atoll-surfboard-rack',
      'atoll-flower-arch',
      'atoll-cocktail-cart',
    ])
    for (const [key, builder] of Object.entries(ATOLL_BAY_RESORT_DECORATION_MODELS)) {
      const model = builder()
      let meshCount = 0
      model.group.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        meshCount += 1
        expect(object.material, key).toBeInstanceOf(THREE.MeshStandardMaterial)
      })
      expect(meshCount, key).toBeGreaterThan(4)
      model.dispose()
    }
  })

  it('is registered in the shared decoration model registry', () => {
    for (const key of Object.keys(ATOLL_BAY_RESORT_DECORATION_MODELS)) {
      expect(DECORATION_MODEL_REGISTRY[key], key).toBe(ATOLL_BAY_RESORT_DECORATION_MODELS[key])
    }
  })

  it('releases every geometry and material on dispose, idempotently', () => {
    for (const [key, builder] of Object.entries(ATOLL_BAY_RESORT_DECORATION_MODELS)) {
      const model = builder()
      const { geometries, materials } = collectResources(model.group)
      const disposedGeometries = new Set<THREE.BufferGeometry>()
      const disposedMaterials = new Set<THREE.Material>()
      geometries.forEach((geometry) => {
        geometry.addEventListener('dispose', () => disposedGeometries.add(geometry))
      })
      materials.forEach((material) => {
        material.addEventListener('dispose', () => disposedMaterials.add(material))
      })

      model.dispose()
      expect(disposedGeometries.size, `${key} geometries`).toBe(geometries.size)
      expect(disposedMaterials.size, `${key} materials`).toBe(materials.size)

      disposedGeometries.clear()
      disposedMaterials.clear()
      model.dispose()
      expect(disposedGeometries.size, `${key} re-dispose`).toBe(0)
      expect(disposedMaterials.size, `${key} re-dispose`).toBe(0)
    }
  })

  /**
   * 本主题镜头 `viewHeight: 200`，是其余主题的两倍多，所以这些装饰必须比新西兰
   * 同类明显放大。花门是 2×1 格的入口件，横向单独放宽。
   */
  it('keeps 1x1 decorations sized for the far atoll camera', () => {
    for (const [key, builder] of Object.entries(ATOLL_BAY_RESORT_DECORATION_MODELS)) {
      if (key === 'atoll-flower-arch') continue
      const model = builder()
      const size = boundingSize(model.group)
      expect(Math.max(size.x, size.y, size.z), key).toBeGreaterThanOrEqual(1.6)
      expect(Math.max(size.x, size.y, size.z), key).toBeLessThanOrEqual(2.5)
      model.dispose()
    }
  })

  it('gives the flower arch a 2x1 gateway footprint', () => {
    const arch = ATOLL_BAY_RESORT_DECORATION_MODELS['atoll-flower-arch']!()
    const size = boundingSize(arch.group)
    // 长边跨两格、短边留给通行，才读得出「步道入口」。
    expect(size.x).toBeGreaterThanOrEqual(2.6)
    expect(size.x).toBeLessThanOrEqual(3.6)
    expect(size.z).toBeLessThan(size.x / 2)
    expect(size.y).toBeGreaterThan(2.4)
    arch.dispose()
  })

  it('stays fully static — the bay zone has no night glow of its own', () => {
    for (const [key, builder] of Object.entries(ATOLL_BAY_RESORT_DECORATION_MODELS)) {
      const model = builder()
      expect(model.update, key).toBeUndefined()
      model.group.traverse((object) => {
        expect(object instanceof THREE.Light, key).toBe(false)
        if (!(object instanceof THREE.Mesh)) return
        const material = object.material as THREE.MeshStandardMaterial
        expect(material.emissiveIntensity * material.emissive.getHex(), key).toBe(0)
        expect(material.map, key).toBeNull()
      })
      model.dispose()
    }
  })

  it('gives the parasol an alternating striped canopy', () => {
    const parasol = ATOLL_BAY_RESORT_DECORATION_MODELS['atoll-striped-parasol']!()
    const canopyColors = new Set<number>()
    parasol.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      if (!(object.geometry instanceof THREE.ConeGeometry)) return
      canopyColors.add((object.material as THREE.MeshStandardMaterial).color.getHex())
    })
    // 白 + 红 + 蓝三色楔块，红白/蓝白条纹同时出现在一把伞上。
    expect(canopyColors.size).toBe(3)
    parasol.dispose()
  })

  it('leans a rack of three differently coloured surfboards', () => {
    const rack = ATOLL_BAY_RESORT_DECORATION_MODELS['atoll-surfboard-rack']!()
    const boardColors = new Set<number>()
    rack.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      if (!(object.geometry instanceof THREE.CapsuleGeometry)) return
      boardColors.add((object.material as THREE.MeshStandardMaterial).color.getHex())
      // 板子都是斜靠着的，不是平躺在架子上。
      expect(Math.abs(object.parent!.rotation.x)).toBeGreaterThan(0.2)
    })
    expect(boardColors.size).toBe(3)
    rack.dispose()
  })
})
