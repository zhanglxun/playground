import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { themeRegistry } from '../../themes'
import { listThemesForTools } from '../../themes/drafts'

/**
 * 摆动组不得嵌套。
 *
 * `WindSwayController` 的注册规则是：凡 `userData.isSwayGroup` 的对象，**它的每个直接
 * 子节点**都成为摆动目标——`InstancedMesh` 走逐实例绕树干倾斜，其余走整体
 * `rotation.z` 摆动。于是嵌套会同时踩两个坑：
 *
 * 1. **不该动的东西跟着动**。埃及绿洲被抽成地标时把池子和棕榈装进同一个组并给组标了
 *    `isSwayGroup`，池子因此成为摆动目标——薄水面一倾斜就忽隐忽现。
 * 2. **该动的东西动两遍**。内层棕榈组本来就自己标了 `isSwayGroup` 做逐实例摆动，外层
 *    再把它整体刚性旋转一次。
 *
 * 这条断言覆盖全部主题（含草稿主题），新主题不需要改这里。
 */
describe('wind sway groups are never nested', () => {
  for (const theme of listThemesForTools(themeRegistry.list())) {
    it(`${theme.id} has no sway group inside another sway group`, () => {
      const runtime = theme.createWorld(theme.world)
      const offenders: string[] = []
      const walk = (object: THREE.Object3D, swayAncestor: string | null): void => {
        const isSway = object.userData.isSwayGroup === true
        const label = object.name || object.userData.sceneElementId || object.type
        if (isSway && swayAncestor) offenders.push(`${label} 嵌套在摆动组 ${swayAncestor} 内`)
        const nextAncestor = isSway ? String(label) : swayAncestor
        for (const child of object.children) walk(child, nextAncestor)
      }
      walk(runtime.root, null)
      expect(offenders, offenders.join('; ')).toEqual([])
      runtime.dispose()
    })
  }
})
