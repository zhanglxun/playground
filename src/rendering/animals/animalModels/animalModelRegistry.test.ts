import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { buildAnimalModel } from './animalModelCtx'
import { ANIMAL_MODEL_REGISTRY, getAnimalModelBuilder } from './animalModelRegistry'

/**
 * 注册表的结构契约。
 *
 * 与 `facilityModelRegistry.test.ts` 同构：逐个建一遍，断言"每个物种都建得出东西、
 * 资源都登记了、行为字段都在合理范围"。这类断言的价值在于它们**不需要跟着几何改**
 * ——调形状不会让它们变红，漏登记资源或写错行为字段才会。
 */
describe('ANIMAL_MODEL_REGISTRY', () => {
  it('每个登记的物种都建得出部件，且资源全部登记待 dispose', () => {
    for (const [speciesId, builder] of Object.entries(ANIMAL_MODEL_REGISTRY)) {
      const model = buildAnimalModel(builder)
      expect(model.parts.length, `${speciesId} 没有任何部件`).toBeGreaterThan(0)
      // 每个部件的几何都必须在 geometries 里，否则 dispose 会漏显存
      expect(model.geometries.length, `${speciesId} 的几何登记数不符`).toBe(model.parts.length)
      for (const part of model.parts) {
        expect(model.materials, `${speciesId} 有部件用了未登记的材质`).toContain(part.material)
      }
      model.geometries.forEach((geometry) => geometry.dispose())
      model.materials.forEach((material) => material.dispose())
    }
  })

  /**
   * ⚠ 这条是本次重构的**核心断言**，不要删。
   *
   * 重构前 `createBatch()` 的兜底是 `createSheepBatch`：`speciesId` 打错一个字母不会
   * 报错，会在海滩上静默渲染出一群羊。静默的视觉错误比崩溃难查得多。
   */
  it('未登记的物种直接抛错，不静默兜底成羊', () => {
    expect(() => getAnimalModelBuilder('silver-gull')).toThrow(/未登记的动物物种/)
    expect(() => getAnimalModelBuilder('merino-sheeep')).toThrow(/未登记的动物物种/)
  })

  it('登记了 M12 批次 C 要的三个新物种', () => {
    for (const speciesId of ['hermit-crab', 'reef-fish', 'seabird']) {
      expect(Object.keys(ANIMAL_MODEL_REGISTRY)).toContain(speciesId)
    }
  })

  it('水生物种挂在水面上、陆生物种贴地', () => {
    const fish = buildAnimalModel(getAnimalModelBuilder('reef-fish'))
    expect(fish.hover?.anchor).toBe('water')
    // 鱼贴着水面画（`base` 为正）而不是沉在下面：礁湖面是不透明网格，沉下去会被
    // 深度测试剔掉，画面上什么都看不见。"在水里"的观感由半透明材质承担——所以这两条
    // 断言必须一起成立，只改一条就会得到"浮在海面上的鱼"或"看不见的鱼"。
    expect(fish.hover!.base).toBeGreaterThan(0)
    for (const part of fish.parts) {
      expect(part.material.transparent, '鱼的材质必须半透明').toBe(true)
      expect(part.material.depthWrite, '鱼的材质不能写深度').toBe(false)
    }

    const crab = buildAnimalModel(getAnimalModelBuilder('hermit-crab'))
    expect(crab.hover).toBeUndefined()
    // 螃蟹横着爬：朝向相对行进方向转 90°
    expect(crab.yawOffset).toBeCloseTo(Math.PI / 2, 5)
  })

  it('萤火虫的悬停与夜光数值与内联分派时代一致', () => {
    const model = buildAnimalModel(getAnimalModelBuilder('glowworm'))
    // 迁移前：groundSurfaceY + 1.2 + sin(t * 1.7 + index) * 0.45
    expect(model.hover).toMatchObject({ base: 1.2, amplitude: 0.45, speed: 1.7 })
    // 迁移前：emissiveIntensity = 0.35 + night * 2.4；opacity = 0.35 + night * 0.65
    expect(model.nightGlow?.emissiveIntensity).toEqual({ day: 0.35, night: 2.75 })
    expect(model.nightGlow?.opacity).toEqual({ day: 0.35, night: 1 })
    // 夜光材质必须是 parts 里实际用着的那一份，否则调的是个没人用的材质
    expect(model.parts.some((part) => part.material === model.nightGlow?.material)).toBe(true)
  })

  it('发光与水下物种不投影', () => {
    for (const speciesId of ['glowworm', 'reef-fish', 'seabird']) {
      expect(
        buildAnimalModel(getAnimalModelBuilder(speciesId)).castShadow,
        `${speciesId} 不该投影`,
      ).toBe(false)
    }
  })

  it('部件的欧拉角能落到实例矩阵上（鱼鳍/鸟翼靠它张开）', () => {
    const bird = buildAnimalModel(getAnimalModelBuilder('seabird'))
    const rotated = bird.parts.filter((part) => part.rotation)
    expect(rotated.length).toBeGreaterThan(0)
    // 断言欧拉角确实构成非单位旋转——写成 [0,0,0] 等于没写
    for (const part of rotated) {
      const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(...part.rotation!))
      expect(Math.abs(quaternion.w)).toBeLessThan(1)
    }
  })
})
