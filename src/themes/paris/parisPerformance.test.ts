import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { summarizeSceneCost } from '../../rendering/sceneCost'
import { createParisWorld } from './createParisWorld'
import { PARIS_THEME } from './parisTheme'

describe('Paris world performance budget', () => {
  it('keeps repeated scenery instanced and survives a simulated one-hour session', () => {
    const runtime = createParisWorld(PARIS_THEME.world)
    let objectCount = 0
    let instancedCount = 0
    runtime.root.traverse((object) => {
      objectCount += 1
      if (object instanceof THREE.InstancedMesh) instancedCount += 1
    })

    expect(instancedCount).toBeGreaterThanOrEqual(2)
    expect(objectCount).toBeLessThan(450)
    for (let second = 0; second <= 3_600; second += 0.5) runtime.update(second)
    expect(() => runtime.update(3_601)).not.toThrow()

    runtime.dispose()
    expect(runtime.root.parent).toBeNull()
  })

  /**
   * **2026-09-05 修复后基线**：draw call 334、三角面 59,604、材质 109、几何体 278。
   *
   * 修复前是材质 227、几何体 334、三角面 66,492。当时 280 个普通 Mesh 用掉 227 个
   * 材质（其余五个主题 36–84），根因是 `box()` 每次调用都新建几何体与材质，而巴黎
   * 到处在用它；`createTricolorBanner` 则每面横幅还额外建一张 canvas 纹理。两处都已
   * 改为按次构建共享（见 `createParisWorld.ts` 里 `sharedStandard` 上方的说明）。
   *
   * **剩余 16 份重复是有意留下的**：它们分散在卢浮宫、埃菲尔、凯旋门各自的构建器里，
   * 每个地标建自己的石材与锌顶。要再合并就得把共享色板穿进每个地标函数，改动面远大于
   * 收益。109 已落回其他主题的量级，不必追到理论下限 93。
   *
   * ⚠ 材质阈值只能往下收，不能往上放。如果它又涨回 200，那是有人重新引入了
   * 「每次调用新建材质」的模式，违反 `建模视觉升级实施计划` §8.2。
   */
  it('draw call 与材质数守在预算内', () => {
    const runtime = createParisWorld(PARIS_THEME.world)
    const cost = summarizeSceneCost(runtime.root)

    expect(cost.drawCalls).toBeLessThan(380)
    expect(cost.triangles).toBeLessThan(70_000)
    expect(cost.materials).toBeLessThan(130)

    runtime.dispose()
  })
})
