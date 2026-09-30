import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { FACET_LIGHT, facetShade, hashUnit, seedUnit, smoothstep, wobble } from './proceduralMath'

/**
 * 这些是各主题布点的根。数值断言用参考公式**逐位**对比：抽取是重构，
 * 一旦哈希输出变了，所有主题的树石、雾团、碎石位置会整体换一副样子。
 */
describe('共用程序化数学', () => {
  it('seedUnit 与各主题原本抄写的 hash(seed) 逐位一致', () => {
    for (const seed of [0, 1, 7.31, 91, 500.5, -3, 12345.678]) {
      const reference = Math.sin(seed * 127.1 + 311.7) * 43758.5453
      expect(seedUnit(seed)).toBe(reference - Math.floor(reference))
    }
  })

  it('hashUnit 与新西兰 / 环礁原本的 hashUnit(x, y, salt) 逐位一致', () => {
    for (const [a, b, salt] of [
      [0, 0, 0],
      [3, 9, 17],
      [141.5, -22.25, 4],
    ] as const) {
      const reference = Math.sin(a * 127.1 + b * 311.7 + salt * 74.7) * 43758.5453
      expect(hashUnit(a, b, salt)).toBe(reference - Math.floor(reference))
    }
  })

  it('输出总在 [0, 1) 内，且是确定性的', () => {
    for (let index = 0; index < 500; index += 1) {
      const value = seedUnit(index * 1.37)
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(1)
      expect(seedUnit(index * 1.37)).toBe(value)
    }
  })

  it('smoothstep 的参数顺序是 value 在前，两端钳位、中点为 0.5', () => {
    expect(smoothstep(-5, 0, 10)).toBe(0)
    expect(smoothstep(15, 0, 10)).toBe(1)
    expect(smoothstep(5, 0, 10)).toBeCloseTo(0.5, 10)
  })

  it('wobble 有界', () => {
    for (let index = 0; index < 200; index += 1) {
      expect(Math.abs(wobble(index * 3.1, index * 1.7, 0.31))).toBeLessThanOrEqual(1)
    }
  })

  it('斜面着色：平地系数为 1，亮面更亮，背光面更暗，且在钳位范围内', () => {
    expect(facetShade(0.72)).toBeCloseTo(1, 10)
    expect(facetShade(1)).toBeGreaterThan(1)
    expect(facetShade(-1)).toBe(0.58)
    expect(facetShade(5)).toBe(1.28)
    expect(facetShade(-1, 0.55, 1.3)).toBe(0.55)
    expect(FACET_LIGHT.dot(new THREE.Vector3(0, 1, 0))).toBeCloseTo(0.72, 1)
  })
})
