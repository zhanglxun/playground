import { describe, expect, it } from 'vitest'

import { summarizeSceneCost } from '../../rendering/sceneCost'
import { createNewZealandWorld } from './createNewZealandWorld'
import { NEW_ZEALAND_THEME } from './newZealandTheme'

/**
 * 新西兰场景的性能预算。见 `sydneyPerformance.test.ts` 的口径说明。
 *
 * **2026-09-05 实测基线**：draw call 371、三角面 84,474、对象 408、普通 Mesh 349、
 * `InstancedMesh` 22（3,757 实例）、材质 54、几何体 366。
 *
 * **六个主题里三角面最高的一个**，但这不是缺陷：3,757 个实例只用了 22 个批次，
 * 是全场实例化效率最高的场景（平均每批 171 个实例，环礁只有 61）。面数来自地形
 * 起伏——南岛的高度场是这个主题的立身之本，不是可以削掉的装饰。
 *
 * **2026-09-30（0.7.0 收尾后）**：draw call 325、三角面 174,682、材质 61、实例化批次 21。
 * 面数上限随 R2 层理/碎石/峡壁、R6 田块从 18 万放到 20 万；翡翠孤峰是 25～36 万。
 *
 * 真正要盯的是 draw call 371 与材质 54：地形再复杂，提交次数不该跟着涨。
 */
describe('新西兰场景的性能预算', () => {
  it('重复景物保持实例化，材质共享，且能扛住一小时连续 update', { timeout: 30_000 }, () => {
    const runtime = createNewZealandWorld(NEW_ZEALAND_THEME.world)
    const cost = summarizeSceneCost(runtime.root)

    expect(cost.instancedMeshes).toBeGreaterThanOrEqual(18)
    expect(cost.drawCalls).toBeLessThan(450)
    expect(cost.triangles).toBeLessThan(200_000)
    expect(cost.objects).toBeLessThan(480)
    expect(cost.materials).toBeLessThan(90)

    for (let second = 0; second <= 3_600; second += 0.5) runtime.update(second)
    expect(() => runtime.update(3_601)).not.toThrow()

    runtime.dispose()
    expect(runtime.root.parent).toBeNull()
  })
})
