import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { summarizeSceneCost } from '../../sceneCost'
import { CARNIVAL_STREETSCAPE_MODELS } from './carnivalStreetscapeModels'

interface BaselineSpec {
  readonly key: string
  readonly drawCalls: number
  readonly triangles: number
  readonly colors: readonly number[]
  readonly min: readonly [number, number, number]
  readonly max: readonly [number, number, number]
}

const CARNIVAL_BASELINES: readonly BaselineSpec[] = [
  {
    key: 'carnival-string-lights',
    drawCalls: 2,
    triangles: 480,
    colors: [0xffcc5c, 0xfff0cf],
    min: [-1.81, 0, -0.86],
    max: [1.81, 2.8, -0.44],
  },
  {
    key: 'carnival-low-fence',
    drawCalls: 3,
    triangles: 240,
    colors: [0xffcc5c, 0xef7c78, 0x52b9cf],
    min: [-1.81, 0, -0.86],
    max: [1.81, 0.7, -0.44],
  },
  {
    key: 'carnival-queue-rail',
    drawCalls: 2,
    triangles: 240,
    colors: [0xffcc5c, 0xef7c78],
    min: [-1.81, 0, -0.86],
    max: [1.81, 0.85, -0.44],
  },
]

describe('嘉年华路边配套基线锁定', () => {
  it.each(CARNIVAL_BASELINES)(
    '$key 保持面数、包围盒、材质色与阴影标记不变',
    ({ key, drawCalls, triangles, colors, min, max }) => {
      const instance = CARNIVAL_STREETSCAPE_MODELS[key]!()
      try {
        expect(instance.group.name).toBe(key)
        const cost = summarizeSceneCost(instance.group)
        expect(cost.drawCalls).toBe(drawCalls)
        expect(cost.triangles).toBe(triangles)

        const bounds = new THREE.Box3().setFromObject(instance.group)
        expect(bounds.min.x).toBeCloseTo(min[0], 4)
        expect(bounds.min.y).toBeCloseTo(min[1], 4)
        expect(bounds.min.z).toBeCloseTo(min[2], 4)
        expect(bounds.max.x).toBeCloseTo(max[0], 4)
        expect(bounds.max.y).toBeCloseTo(max[1], 4)
        expect(bounds.max.z).toBeCloseTo(max[2], 4)

        const meshColors: number[] = []
        instance.group.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return
          expect(obj.castShadow).toBe(false)
          expect(obj.receiveShadow).toBe(true)
          const mat = obj.material as THREE.MeshStandardMaterial
          meshColors.push(mat.color.getHex())
          expect(mat.roughness).toBeCloseTo(0.65, 5)
        })
        expect(meshColors).toEqual(colors)
      } finally {
        instance.dispose()
      }
    },
  )

  it('carnival-string-lights 夜间自发光随日光变化，dispose 后停止更新', () => {
    const instance = CARNIVAL_STREETSCAPE_MODELS['carnival-string-lights']!()
    const meshes: THREE.Mesh[] = []
    instance.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) meshes.push(obj)
    })
    const bulbMat = meshes[1]!.material as THREE.MeshStandardMaterial
    expect(bulbMat.emissive.getHex()).toBe(0xffd77e)

    instance.update!(0, 1)
    expect(bulbMat.emissiveIntensity).toBeCloseTo(0.1, 5)

    instance.update!(0, 0)
    expect(bulbMat.emissiveIntensity).toBeCloseTo(1.8, 5)

    instance.dispose()
    instance.update!(0, 1)
    expect(bulbMat.emissiveIntensity).toBeCloseTo(1.8, 5)
  })
})
