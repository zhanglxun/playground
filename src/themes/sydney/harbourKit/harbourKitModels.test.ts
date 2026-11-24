import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { disposePreviewAppearance, softenPreview } from '../../../rendering/build/PreviewAppearance'
import { DECORATION_MODEL_REGISTRY } from '../../../rendering/decorations/decorationModels/decorationModelRegistry'
import { summarizeSceneCost } from '../../../rendering/sceneCost'
import {
  BOARDWALK_RAILING_LENGTH,
  SYDNEY_HARBOUR_KIT_META,
  SYDNEY_HARBOUR_KIT_MODELS,
  createBoardwalkRailingRunModel,
  getHarbourKitPoolStats,
  type SydneyHarbourKitModelKey,
} from './harbourKitModels'
import type { AssetUserData } from './polyfork/geometry'

interface ExpectedSpec {
  readonly key: SydneyHarbourKitModelKey
  readonly sourceId: string
  readonly expectedTriangles: number
  readonly budgetTriangles: number
  readonly expectedDrawCalls: number
  readonly size: readonly [number, number, number]
  readonly hasNightGlow: boolean
}

const EXPECTED_MODELS: readonly ExpectedSpec[] = [
  {
    key: 'sydney-harbour-master-hut',
    sourceId: 'harbour-master-s-hut-226f34',
    expectedTriangles: 1468,
    budgetTriangles: 1800,
    expectedDrawCalls: 3,
    size: [3.2, 3.0318, 3.2],
    hasNightGlow: true,
  },
  {
    key: 'sydney-promenade-shelter',
    sourceId: 'promenade-shelter-788f46',
    expectedTriangles: 1440,
    budgetTriangles: 1600,
    expectedDrawCalls: 3,
    size: [3.2, 1.9193, 1.584],
    hasNightGlow: true,
  },
  {
    key: 'sydney-boardwalk-railing-run',
    sourceId: 'boardwalk-railing-run-4851f1',
    expectedTriangles: 568,
    budgetTriangles: 700,
    expectedDrawCalls: 1,
    size: [4.0, 1.04, 0.2944],
    hasNightGlow: false,
  },
]

describe('悉尼港湾套件 Polyfork 离线烘焙模型', () => {
  it.each(EXPECTED_MODELS)(
    '$key 满足面数预算、包围盒尺寸、底面 y≈0 与 CC BY 4.0 署名元数据',
    ({
      key,
      sourceId,
      expectedTriangles,
      budgetTriangles,
      expectedDrawCalls,
      size,
      hasNightGlow,
    }) => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))
      const instance = SYDNEY_HARBOUR_KIT_MODELS[key]()
      try {
        expect(fetchSpy).not.toHaveBeenCalled()

        const cost = summarizeSceneCost(instance.group)
        expect(cost.triangles).toBe(expectedTriangles)
        expect(cost.triangles).toBeLessThanOrEqual(budgetTriangles)
        expect(cost.drawCalls).toBe(expectedDrawCalls)

        const bounds = new THREE.Box3().setFromObject(instance.group)
        const measuredSize = bounds.getSize(new THREE.Vector3())
        expect(Math.abs(bounds.min.y)).toBeLessThan(1e-4)
        expect(measuredSize.x).toBeCloseTo(size[0], 3)
        expect(measuredSize.y).toBeCloseTo(size[1], 3)
        expect(measuredSize.z).toBeCloseTo(size[2], 3)

        const groupAsset = instance.group.userData.asset as AssetUserData | undefined
        expect(groupAsset).toBeDefined()
        expect(groupAsset!.author).toBe('Polyfork')
        expect(groupAsset!.id).toBe(sourceId)
        expect(groupAsset!.sourcePage).toBe(`https://polyfork.dev/asset/${sourceId}`)
        expect(groupAsset!.license).toBe('CC-BY-4.0')
        expect(groupAsset!.credit).toContain('Polyfork')
        expect(groupAsset!.credit).toContain('CC BY 4.0')
        expect(groupAsset!.credit).toContain('modified for Playground')
        expect(groupAsset!.modifications.length).toBeGreaterThan(10)
        expect(groupAsset!.sha256).toMatch(/^[a-f0-9]{64}$/)

        let meshCount = 0
        instance.group.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return
          meshCount += 1
          const geomAsset = object.geometry.userData.asset as AssetUserData | undefined
          expect(geomAsset).toEqual(groupAsset)
        })
        expect(meshCount).toBe(expectedDrawCalls)

        if (hasNightGlow) {
          expect(instance.update).toBeTypeOf('function')
          const maxEmissive = () => {
            const values: number[] = []
            instance.group.traverse((object) => {
              if (!(object instanceof THREE.Mesh)) return
              const mat = object.material as THREE.MeshStandardMaterial
              if (mat.emissive.getHex() !== 0) {
                values.push(mat.emissiveIntensity)
              }
            })
            return values.length ? Math.max(...values) : 0
          }
          instance.update!(0, 1)
          expect(maxEmissive()).toBeCloseTo(0, 5)
          instance.update!(0, 0)
          expect(maxEmissive()).toBeGreaterThan(0.3)
        } else {
          expect(instance.update).toBeUndefined()
        }
      } finally {
        instance.dispose()
        fetchSpy.mockRestore()
      }
    },
  )

  it('木栈道护栏段沿 X 轴拉伸至 4.0，相邻两段在 X 方向首尾无缝相接且高度厚度不变', () => {
    const first = createBoardwalkRailingRunModel()
    const second = createBoardwalkRailingRunModel()
    try {
      const singleBounds = new THREE.Box3().setFromObject(first.group)
      expect(singleBounds.min.x).toBeCloseTo(-2.0, 5)
      expect(singleBounds.max.x).toBeCloseTo(2.0, 5)
      expect(singleBounds.max.y - singleBounds.min.y).toBeCloseTo(1.04, 3)
      expect(singleBounds.max.z - singleBounds.min.z).toBeCloseTo(0.2944, 3)

      second.group.position.x = BOARDWALK_RAILING_LENGTH
      second.group.updateMatrixWorld(true)
      const secondBounds = new THREE.Box3().setFromObject(second.group)
      expect(secondBounds.min.x).toBeCloseTo(singleBounds.max.x, 5)
      expect(secondBounds.max.x).toBeCloseTo(6.0, 5)
    } finally {
      first.dispose()
      second.dispose()
    }
    expect(getHarbourKitPoolStats()).toEqual({ geometryEntries: 0 })
  })

  it('同类件共享几何池、材质每件独立，且 dispose 具备幂等与引用计数保护', () => {
    for (const meta of SYDNEY_HARBOUR_KIT_META) {
      const a = SYDNEY_HARBOUR_KIT_MODELS[meta.key]()
      const b = SYDNEY_HARBOUR_KIT_MODELS[meta.key]()

      const aGeometries: THREE.BufferGeometry[] = []
      const aMaterials: THREE.Material[] = []
      a.group.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        aGeometries.push(object.geometry)
        aMaterials.push(object.material as THREE.Material)
      })

      const bGeometries: THREE.BufferGeometry[] = []
      const bMaterials: THREE.Material[] = []
      b.group.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        bGeometries.push(object.geometry)
        bMaterials.push(object.material as THREE.Material)
      })

      // 几何共享、材质独立
      expect(aGeometries[0]).toBe(bGeometries[0])
      expect(aMaterials[0]).not.toBe(bMaterials[0])

      const geomSpies = aGeometries.map((g) => vi.spyOn(g, 'dispose'))
      const matSpies = aMaterials.map((m) => vi.spyOn(m, 'dispose'))

      // 释放 A（含重复调用）只销毁 A 的材质，不提前销毁 B 仍在用的共享几何
      a.dispose()
      a.dispose()
      geomSpies.forEach((spy) => expect(spy).toHaveBeenCalledTimes(0))
      matSpies.forEach((spy) => expect(spy).toHaveBeenCalledTimes(1))
      expect(getHarbourKitPoolStats().geometryEntries).toBe(1)

      // B 仍然完好可读，释放 B 后共享几何归零销毁
      expect(bGeometries[0]!.getAttribute('position').count).toBeGreaterThan(0)
      b.dispose()
      geomSpies.forEach((spy) => expect(spy).toHaveBeenCalledTimes(1))
      expect(getHarbourKitPoolStats().geometryEntries).toBe(0)
    }
  })

  it('对一个实例执行 softenPreview 后，另一个实例的材质不受影响', () => {
    for (const meta of SYDNEY_HARBOUR_KIT_META) {
      const placed = SYDNEY_HARBOUR_KIT_MODELS[meta.key]()
      const preview = SYDNEY_HARBOUR_KIT_MODELS[meta.key]()
      try {
        const initialPlacedStates: Array<{
          name: string
          opacity: number
          transparent: boolean
          depthWrite: boolean
        }> = []
        placed.group.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return
          const material = object.material as THREE.MeshStandardMaterial
          initialPlacedStates.push({
            name: object.name,
            opacity: material.opacity,
            transparent: material.transparent,
            depthWrite: material.depthWrite,
          })
        })

        softenPreview(preview.group)

        // 确认预览件本身确实被改为半透明，避免测试空转
        let softenedCount = 0
        preview.group.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return
          const material = object.material as THREE.MeshStandardMaterial
          expect(material.transparent).toBe(true)
          expect(material.depthWrite).toBe(false)
          expect(material.opacity).toBeLessThan(1)
          softenedCount += 1
        })
        expect(softenedCount).toBeGreaterThan(0)

        // 已摆放实例的材质保持原状：所有不透明桶 opacity=1、transparent=false、depthWrite=true
        let checked = 0
        placed.group.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return
          const material = object.material as THREE.MeshStandardMaterial
          const before = initialPlacedStates[checked]!
          expect(material.opacity, object.name).toBe(before.opacity)
          expect(material.transparent, object.name).toBe(before.transparent)
          expect(material.depthWrite, object.name).toBe(before.depthWrite)
          if (!object.name.endsWith(':glazing')) {
            expect(material.opacity, object.name).toBe(1)
            expect(material.transparent, object.name).toBe(false)
            expect(material.depthWrite, object.name).toBe(true)
          }
          checked += 1
        })
        expect(checked).toBe(initialPlacedStates.length)
      } finally {
        disposePreviewAppearance(preview.group)
        placed.dispose()
        preview.dispose()
      }
    }
    expect(getHarbourKitPoolStats()).toEqual({ geometryEntries: 0 })
  })

  it('悉尼港湾套件三件均已注册进可建造装饰注册表', () => {
    for (const meta of SYDNEY_HARBOUR_KIT_META) {
      expect(DECORATION_MODEL_REGISTRY[meta.key]).toBe(SYDNEY_HARBOUR_KIT_MODELS[meta.key])
    }
  })
})
