import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { validateThemePack } from '../validateThemePack'
import { ATOLL_LAGOON_THEME } from './atollLagoonTheme'
import { CORAL_PATCHES, classifyCell } from './atollLagoonTerrain'

describe('ATOLL_LAGOON_THEME', () => {
  it('passes validateThemePack even though it is a draft theme', () => {
    expect(() => validateThemePack(ATOLL_LAGOON_THEME)).not.toThrow()
  })

  /**
   * 地标防漂移闸门的**草稿主题版本**。
   *
   * `sceneLandmarkAlignment.test.ts` 只遍历 `themeRegistry.list()`，而本主题刻意不在
   * 注册表里（§13 D-5），所以那道闸门盖不到它。对环礁来说这道闸门比对别的主题更要紧：
   * 三座外岛的**圆心就是地标摆放坐标**，`atollLagoonTerrain.ts` 从它反推 `protected`
   * 格。一旦世界文件里的实际位置和数据说的位置对不上，"看得见的岛"和"不可建造的格"
   * 就会错开——正是 §2.1 同源要求禁止的那种分叉。
   */
  it('places every landmark where the world definition says', () => {
    const runtime = ATOLL_LAGOON_THEME.createWorld(ATOLL_LAGOON_THEME.world)
    runtime.root.updateMatrixWorld(true)
    const registered = new Map<string, THREE.Object3D>()
    runtime.root.traverse((object) => {
      const id: unknown = object.userData.sceneElementId
      if (typeof id === 'string' && !registered.has(id)) registered.set(id, object)
    })
    for (const placement of ATOLL_LAGOON_THEME.world.landmarks) {
      const object = registered.get(placement.id)
      expect(object, `${placement.id} 未在运行时注册`).toBeDefined()
      const actual = object!.getWorldPosition(new THREE.Vector3())
      expect(actual.x, `${placement.id} 的 X`).toBeCloseTo(placement.position[0], 5)
      expect(actual.y, `${placement.id} 的 Y`).toBeCloseTo(placement.position[1], 5)
      expect(actual.z, `${placement.id} 的 Z`).toBeCloseTo(placement.position[2], 5)
    }
  })

  /**
   * 场景编辑器的可拖条件有三条，缺一条外岛就选不中：
   * `world.landmarks` 有摆放、`scene.landmarks` 有名字、世界里有带同名
   * `sceneElementId` 的对象**且该对象子树里有几何体**（`pickLandmark()` 走的是
   * `intersectObjects(targets, true)`，根组自己没有几何体，靠子树命中）。
   */
  it('makes the three islets pickable in the scene editor', () => {
    const runtime = ATOLL_LAGOON_THEME.createWorld(ATOLL_LAGOON_THEME.world)
    const named = new Set<string>(ATOLL_LAGOON_THEME.scene.landmarks.map(({ id }) => id))
    for (const patch of CORAL_PATCHES) {
      expect(named.has(patch.id), `${patch.id} 不在 scene.landmarks 里，编辑器列不出来`).toBe(true)
      expect(
        ATOLL_LAGOON_THEME.world.landmarks.some(({ id }) => (id as string) === patch.id),
        `${patch.id} 没有 world.landmarks 摆放`,
      ).toBe(true)
      let root: THREE.Object3D | undefined
      runtime.root.traverse((object) => {
        if (object.userData.sceneElementId === patch.id && !root) root = object
      })
      expect(root, `${patch.id} 未在世界里注册`).toBeDefined()
      let meshes = 0
      root!.traverse((object) => {
        if (object instanceof THREE.Mesh) meshes += 1
      })
      expect(meshes, `${patch.id} 子树里没有几何体，射线选不中`).toBeGreaterThan(0)
    }
  })

  it('keeps the three islets inside the lagoon and clear of the main island', () => {
    expect(CORAL_PATCHES).toHaveLength(3)
    for (const patch of CORAL_PATCHES) {
      // 圆心必须是保护区，否则外岛的岛体会盖在可建造格或水格上
      expect(classifyCell(Math.round(patch.x), Math.round(patch.y))).toBe('protected')
      // 外岛不能和主岛相连：主岛中心（50, 55 附近）与外岛之间要有水
      expect(Math.hypot(patch.x - 49.5, patch.y - 49.5)).toBeGreaterThan(34)
    }
  })
})
