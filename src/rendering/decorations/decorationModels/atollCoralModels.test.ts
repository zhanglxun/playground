import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { ATOLL_CORAL_DECORATION_MODELS } from './atollCoralModels'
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

describe('Atoll coral decoration models', () => {
  it('builds every declared key with real geometry', () => {
    expect(Object.keys(ATOLL_CORAL_DECORATION_MODELS)).toEqual([
      'atoll-coral-garden',
      'atoll-diving-telescope',
      'atoll-turtle-sign',
      'atoll-tide-pool',
      'atoll-buoy-string',
      'atoll-shell-bench',
    ])
    for (const [key, builder] of Object.entries(ATOLL_CORAL_DECORATION_MODELS)) {
      const model = builder()
      let meshCount = 0
      model.group.traverse((object) => {
        if (object instanceof THREE.Mesh) meshCount += 1
      })
      expect(meshCount, key).toBeGreaterThan(4)
      // 全部使用内置几何 + MeshStandardMaterial，不加载外部资源。
      model.group.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        expect(object.material, key).toBeInstanceOf(THREE.MeshStandardMaterial)
      })
      model.dispose()
    }
  })

  it('is registered in the shared decoration model registry', () => {
    for (const key of Object.keys(ATOLL_CORAL_DECORATION_MODELS)) {
      expect(DECORATION_MODEL_REGISTRY[key], key).toBe(ATOLL_CORAL_DECORATION_MODELS[key])
    }
  })

  it('releases every geometry and material on dispose, idempotently', () => {
    for (const [key, builder] of Object.entries(ATOLL_CORAL_DECORATION_MODELS)) {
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

      // 重复 dispose 不应二次派发，渲染器可能对同一实例调用多次。
      disposedGeometries.clear()
      disposedMaterials.clear()
      model.dispose()
      expect(disposedGeometries.size, `${key} re-dispose`).toBe(0)
      expect(disposedMaterials.size, `${key} re-dispose`).toBe(0)
    }
  })

  /**
   * 本主题镜头 `viewHeight: 200`，是其余主题的两倍多，所以装饰必须比新西兰
   * 同类明显放大——这条最容易在后续调整里被无意改回去，所以钉在测试里。
   */
  it('keeps decorations sized for the far atoll camera', () => {
    for (const [key, builder] of Object.entries(ATOLL_CORAL_DECORATION_MODELS)) {
      if (key === 'atoll-coral-garden') continue
      const model = builder()
      const size = boundingSize(model.group)
      expect(Math.max(size.x, size.y, size.z), key).toBeGreaterThanOrEqual(1.6)
      expect(Math.max(size.x, size.y, size.z), key).toBeLessThanOrEqual(2.5)
      model.dispose()
    }
  })

  it('makes the coral garden the largest piece, sized for a 2x2 footprint', () => {
    const garden = ATOLL_CORAL_DECORATION_MODELS['atoll-coral-garden']!()
    const gardenSize = boundingSize(garden.group)
    expect(Math.max(gardenSize.x, gardenSize.z)).toBeGreaterThanOrEqual(3)
    expect(Math.max(gardenSize.x, gardenSize.z)).toBeLessThanOrEqual(4)

    for (const [key, builder] of Object.entries(ATOLL_CORAL_DECORATION_MODELS)) {
      if (key === 'atoll-coral-garden') continue
      const other = builder()
      const size = boundingSize(other.group)
      expect(Math.max(size.x, size.z), key).toBeLessThan(Math.max(gardenSize.x, gardenSize.z))
      other.dispose()
    }
    garden.dispose()
  })

  it('animates only the buoy string', () => {
    for (const [key, builder] of Object.entries(ATOLL_CORAL_DECORATION_MODELS)) {
      const model = builder()
      if (key === 'atoll-buoy-string') expect(model.update, key).toBeTypeOf('function')
      else expect(model.update, key).toBeUndefined()
      model.dispose()
    }
  })

  it('keeps the buoy night glow dim and fully dark by day', () => {
    const buoys = ATOLL_CORAL_DECORATION_MODELS['atoll-buoy-string']!()
    const emissiveMaterials: THREE.MeshStandardMaterial[] = []
    buoys.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      const material = object.material as THREE.MeshStandardMaterial
      if (material.emissive.getHex() !== 0x000000) emissiveMaterials.push(material)
    })
    expect(emissiveMaterials.length).toBeGreaterThan(0)

    // 正午：完全不发光。
    buoys.update!(0, 1)
    for (const material of emissiveMaterials) expect(material.emissiveIntensity).toBe(0)

    // 深夜：亮，但强度必须远低于酒店/道路照明（§6.1）。
    let sawGlow = false
    for (const time of [0, 1.4, 3.1, 5.7]) {
      buoys.update!(time, 0)
      for (const material of emissiveMaterials) {
        expect(material.emissiveIntensity).toBeGreaterThan(0)
        expect(material.emissiveIntensity).toBeLessThanOrEqual(0.3)
        sawGlow = true
      }
    }
    expect(sawGlow).toBe(true)
    buoys.dispose()
  })

  it('bobs the buoys over time without drifting away', () => {
    const buoys = ATOLL_CORAL_DECORATION_MODELS['atoll-buoy-string']!()
    const strings = buoys.group.children.filter(
      (child): child is THREE.Group => child instanceof THREE.Group,
    )
    expect(strings.length).toBe(5)

    buoys.update!(0, 1)
    const first = strings.map((buoy) => buoy.position.y)
    buoys.update!(1.2, 1)
    const second = strings.map((buoy) => buoy.position.y)
    expect(second).not.toEqual(first)
    for (const y of [...first, ...second]) {
      expect(Math.abs(y - 1.02)).toBeLessThanOrEqual(0.06)
    }
    buoys.dispose()
  })

  it('adds no lights or textures — the theme lighting owns the scene', () => {
    for (const [key, builder] of Object.entries(ATOLL_CORAL_DECORATION_MODELS)) {
      const model = builder()
      model.group.traverse((object) => {
        expect(object instanceof THREE.Light, key).toBe(false)
        if (!(object instanceof THREE.Mesh)) return
        const material = object.material as THREE.MeshStandardMaterial
        expect(material.map, key).toBeNull()
      })
      model.dispose()
    }
  })
})
