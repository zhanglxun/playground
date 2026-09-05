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
   * **2026-09-05 实测基线**：draw call 334、三角面 66,492、材质 227、几何体 334。
   *
   * ⚠ **材质 227 是已知缺陷，不是健康基线。** 280 个普通 Mesh 用掉 227 个材质，其余
   * 五个主题是 36–84。根因是本文件里的 `box()` 辅助函数——它每次调用都
   * `new THREE.BoxGeometry()` 加 `new THREE.MeshStandardMaterial()`，而巴黎到处在用
   * 它。于是每个盒子都拿到独占的材质与几何体，几何体 334 > Mesh 280 也是同一个原因。
   *
   * 这违反 `建模视觉升级实施计划` §8.2「同一物种树木、路灯、围栏、窗格、花朵不能为
   * 每个实例创建独立材质」。修法是给 `box()` 按 (color, roughness) 做材质缓存，并共享
   * 一个单位立方体几何体靠 scale 拉伸。
   *
   * 阈值取 240 是**封顶**：先挡住它继续恶化，等材质缓存落地后这个数会掉到 60 上下，
   * 届时把阈值一起收紧。别因为"巴黎就是这样"而放宽它。
   */
  it('draw call 与材质数守在预算内（材质上限是缺陷封顶，见注释）', () => {
    const runtime = createParisWorld(PARIS_THEME.world)
    const cost = summarizeSceneCost(runtime.root)

    expect(cost.drawCalls).toBeLessThan(400)
    expect(cost.triangles).toBeLessThan(80_000)
    expect(cost.materials).toBeLessThan(240)

    runtime.dispose()
  })
})
