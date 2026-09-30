import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { createSea } from './newZealandSea'
import { NEW_ZEALAND_THEME } from './newZealandTheme'

const groundY = NEW_ZEALAND_THEME.world.environment.groundSurfaceY
const waterY = NEW_ZEALAND_THEME.world.environment.waterLevel + 0.3

/**
 * 新西兰海的逐位指纹。
 *
 * 海的四层住在共用件 `shared/coastSea.ts` 里，崖岛要塞也用它。这里锁住新西兰每个网格
 * 每个顶点属性的原始字节：共用件的任何改动只要让新西兰的画面变了一个比特，这里就会红。
 * 数字是抽取共用件之前、在原 `newZealandSea.ts` 上记下的。
 *
 * **真要改新西兰的海**（视觉变更，不是重构），先确认画面，再更新这里的数字。
 */

/** FNV-1a over the raw bytes: any single-bit change in any vertex changes it. */
function fnv1a(array: THREE.TypedArray): string {
  const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength)
  let hash = 0x811c9dc5
  for (let index = 0; index < bytes.length; index += 1) {
    hash ^= bytes[index]!
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

const PLANE = { position: '19d4acc5', normal: '98c247fd', uv: '4990eb05', index: '07c0d37e' }

const EXPECTED: Record<string, { count: number; attributes: Record<string, string> }> = {
  深海: { count: 4, attributes: PLANE },
  海床: {
    count: 46536,
    attributes: { position: '0eb3f832', color: '18edf705', normal: '0f044ef7' },
  },
  半透明海面: { count: 4, attributes: PLANE },
  岸线行进浪: {
    count: 19944,
    attributes: {
      position: 'e61df16f',
      coast: '74c3b1ed',
      foamMask: '13af734a',
      normal: '54dcd676',
    },
  },
  外圈破浪: {
    count: 19260,
    attributes: {
      position: 'b364aeb2',
      coast: 'd864a81c',
      foamMask: '622ad4c1',
      normal: '77fbb1e5',
    },
  },
}

function meshesByName(root: THREE.Object3D): Map<string, THREE.Mesh> {
  const meshes = new Map<string, THREE.Mesh>()
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) meshes.set(object.name, object)
  })
  return meshes
}

/** Run a material's `onBeforeCompile` on a stub shader and return the uniforms it installs. */
function compiledUniforms(material: THREE.Material): Record<string, unknown> {
  const shader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: '#include <begin_vertex>',
    fragmentShader: '#include <normal_fragment_maps>\n#include <color_fragment>',
  }
  material.onBeforeCompile(shader as never, null as never)
  return Object.fromEntries(
    Object.entries(shader.uniforms).map(([name, uniform]) => [
      name,
      uniform.value instanceof THREE.Vector2 ? uniform.value.toArray() : uniform.value,
    ]),
  )
}

describe('新西兰海的逐位指纹', () => {
  const sea = createSea({ groundY, waterY })
  const meshes = meshesByName(sea.root)

  it('每个网格的顶点数与每个属性的字节哈希都与抽取前一致', () => {
    expect([...meshes.keys()].sort()).toEqual(Object.keys(EXPECTED).sort())
    for (const [name, expected] of Object.entries(EXPECTED)) {
      const geometry = meshes.get(name)!.geometry
      expect(geometry.getAttribute('position').count, name).toBe(expected.count)
      const actual: Record<string, string> = {}
      for (const [attribute, value] of Object.entries(geometry.attributes)) {
        actual[attribute] = fnv1a((value as THREE.BufferAttribute).array)
      }
      if (geometry.index) actual.index = fnv1a(geometry.index.array)
      expect(actual, name).toEqual(expected.attributes)
    }
  })

  it('网格高度、绘制顺序与材质参数不变', () => {
    expect(meshes.get('深海')!.position.y).toBeCloseTo(waterY - 10.6, 12)
    expect(meshes.get('半透明海面')!.position.y).toBe(waterY)
    expect(meshes.get('半透明海面')!.renderOrder).toBe(3)
    expect(meshes.get('岸线行进浪')!.renderOrder).toBe(4)
    expect(meshes.get('外圈破浪')!.renderOrder).toBe(4)

    const material = (name: string) => meshes.get(name)!.material as THREE.MeshStandardMaterial
    expect(material('深海').color.getHex()).toBe(0x2a7a96)
    expect(material('深海').roughness).toBe(0.94)
    expect(material('海床').vertexColors).toBe(true)
    expect(material('海床').roughness).toBe(0.94)
    const surface = material('半透明海面')
    expect(surface.color.getHex()).toBe(0x3a9fb4)
    expect([surface.roughness, surface.metalness, surface.transparent, surface.depthWrite]).toEqual(
      [0.34, 0.06, true, false],
    )
    for (const name of ['岸线行进浪', '外圈破浪']) {
      const foam = material(name)
      expect(foam.color.getHex(), name).toBe(0xf1faf0)
      expect([foam.roughness, foam.side, foam.depthWrite], name).toEqual([
        1,
        THREE.DoubleSide,
        false,
      ])
    }
  })

  it('着色器缓存键与 uniform 取新西兰原值', () => {
    const material = (name: string) => meshes.get(name)!.material as THREE.Material
    expect(material('半透明海面').customProgramCacheKey()).toBe('nz-sea-surface-v1')
    expect(material('岸线行进浪').customProgramCacheKey()).toBe('nz-surf-inner-v1')
    expect(material('外圈破浪').customProgramCacheKey()).toBe('nz-surf-outer-v1')
    // 原来写死在 GLSL 里的 vec2(30.,0.)、300→620、1500→2300。
    expect(compiledUniforms(material('半透明海面'))).toEqual({
      seaTime: 0,
      seaCentre: [30, 0],
      seaWaveFade: [300, 620],
      seaEdgeFade: [1500, 2300],
      // 涟漪频率 / 强度倍数：新西兰取中性值，GLSL 算出的结果与原来的字面量一致。
      seaRipple: [1, 1],
    })
    expect(compiledUniforms(material('岸线行进浪'))).toEqual({
      seaTime: 0,
      foamStrength: 1,
      foamNear: 2,
      foamFar: 19,
      foamPatchy: 0,
    })
    expect(compiledUniforms(material('外圈破浪'))).toEqual({
      seaTime: 0,
      foamStrength: 0.8,
      foamNear: 19,
      foamFar: 35,
      foamPatchy: 1,
    })
    sea.dispose()
  })
})
