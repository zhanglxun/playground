import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { themeRegistry } from './index'

/**
 * 地标摆放的防漂移闸门——E1 的核心交付物。
 *
 * 背景：`WorldDefinition.landmarks` 与 `createXxxWorld()` 里的 `position.set()`
 * 曾是两份互不校验的真相，2026-09-02 实测 15 个地标漂了 7 个，最大一处
 * （`auckland-sky-tower`）偏了 239 个世界单位，靠"恰好没有扩展引用它"侥幸没暴露。
 * 摆放坐标有真实消费者：`resolveSceneElementAnchors()` 用它解析扩展的交互锚点。
 *
 * 本测试对全部主题断言"数据说的位置 == 运行时对象真正所在的位置"，让这类漂移
 * 在结构上不可能再发生。**新增地标时不需要改这里**——它自动覆盖注册表里的每个主题。
 *
 * 详见 docs/planning/场景布局数据化与地图编辑器-评估与实施计划.md §2.3 与 §6 S4。
 */
describe('scene landmark alignment', () => {
  for (const theme of themeRegistry.list()) {
    describe(theme.id, () => {
      const runtime = theme.createWorld(theme.world)
      runtime.root.updateMatrixWorld(true)

      const registered = new Map<string, THREE.Object3D[]>()
      runtime.root.traverse((object) => {
        const id: unknown = object.userData.sceneElementId
        if (typeof id !== 'string') return
        registered.set(id, [...(registered.get(id) ?? []), object])
      })

      for (const placement of theme.world.landmarks) {
        it(`places ${placement.id} where the world definition says`, () => {
          const matches = registered.get(placement.id) ?? []
          expect(matches.length, `${placement.id} 未在运行时注册`).toBeGreaterThan(0)

          // 同一个 group 被 register 两次是幂等的（埃及金字塔即如此），所以这里
          // 允许多个匹配，只要它们指向同一个对象；指向不同对象才是真的 id 冲突。
          const distinct = new Set(matches)
          expect(distinct.size, `${placement.id} 被不同对象重复注册`).toBe(1)

          const object = matches[0]!
          const actual = object.getWorldPosition(new THREE.Vector3())
          const [x, y, z] = placement.position
          expect(actual.x, `${placement.id} 的 X`).toBeCloseTo(x, 5)
          expect(actual.y, `${placement.id} 的 Y`).toBeCloseTo(y, 5)
          expect(actual.z, `${placement.id} 的 Z`).toBeCloseTo(z, 5)

          if (placement.rotationY !== undefined) {
            expect(object.rotation.y, `${placement.id} 的 Y 轴旋转`).toBeCloseTo(
              placement.rotationY,
              5,
            )
          }
          if (placement.scale !== undefined) {
            expect(object.scale.x, `${placement.id} 的缩放`).toBeCloseTo(placement.scale, 5)
          }
        })
      }
    })
  }
})
