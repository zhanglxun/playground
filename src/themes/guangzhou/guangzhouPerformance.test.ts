import { describe, expect, it } from 'vitest'

import { summarizeSceneCost } from '../../rendering/sceneCost'
import { createGuangzhouWorld } from './createGuangzhouWorld'
import { GUANGZHOU_THEME } from './guangzhouTheme'

/**
 * 广州场景的性能预算。见 `sydneyPerformance.test.ts` 的口径说明。
 *
 * **2026-09-05 实测基线**：draw call 231、三角面 14,942、对象 275、普通 Mesh 213、
 * `InstancedMesh` 18（376 实例）、材质 36、几何体 225。
 *
 * 六个主题里最轻的一个——三角面不到新西兰的五分之一。它是水乡布景，主体是低面数的
 * 骑楼与水面，没有地形起伏也没有大片植被。
 */
describe('广州场景的性能预算', () => {
  it('重复景物保持实例化，材质共享，且能扛住一小时连续 update', { timeout: 20_000 }, () => {
    const runtime = createGuangzhouWorld(GUANGZHOU_THEME.world)
    const cost = summarizeSceneCost(runtime.root)

    expect(cost.instancedMeshes).toBeGreaterThanOrEqual(14)
    expect(cost.drawCalls).toBeLessThan(290)
    expect(cost.triangles).toBeLessThan(25_000)
    expect(cost.objects).toBeLessThan(340)
    expect(cost.materials).toBeLessThan(60)

    for (let second = 0; second <= 3_600; second += 0.5) runtime.update(second)
    expect(() => runtime.update(3_601)).not.toThrow()

    runtime.dispose()
    expect(runtime.root.parent).toBeNull()
  })
})
