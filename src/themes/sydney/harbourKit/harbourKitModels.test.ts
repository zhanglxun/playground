import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { DECORATION_MODEL_REGISTRY } from '../../../rendering/decorations/decorationModels/decorationModelRegistry'
import { summarizeSceneCost } from '../../../rendering/sceneCost'
import {
  SYDNEY_HARBOUR_KIT_META,
  SYDNEY_HARBOUR_KIT_MODELS,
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
    size: [3.2, 1.04, 0.2944],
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

  it('dispose 释放全部几何与材质、重复调用幂等，且实例间相互独立', () => {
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
      b.group.traverse((object) => {
        if (object instanceof THREE.Mesh) bGeometries.push(object.geometry)
      })

      // 每次调用返回独立几何，修改或释放 A 不影响 B
      expect(aGeometries[0]).not.toBe(bGeometries[0])

      const geomSpies = aGeometries.map((g) => vi.spyOn(g, 'dispose'))
      const matSpies = aMaterials.map((m) => vi.spyOn(m, 'dispose'))

      a.dispose()
      a.dispose()

      geomSpies.forEach((spy) => expect(spy).toHaveBeenCalledTimes(1))
      matSpies.forEach((spy) => expect(spy).toHaveBeenCalledTimes(1))

      // B 仍然完好可读
      expect(bGeometries[0]!.getAttribute('position').count).toBeGreaterThan(0)
      b.dispose()
    }
  })

  it('待审套件不接入可建造装饰注册表', () => {
    for (const meta of SYDNEY_HARBOUR_KIT_META) {
      expect(DECORATION_MODEL_REGISTRY[meta.key]).toBeUndefined()
    }
  })
})
