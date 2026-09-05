import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { summarizeSceneCost } from '../../rendering/sceneCost'
import { createSydneyWorld } from './createSydneyWorld'
import { SYDNEY_THEME } from './sydneyTheme'

/**
 * 悉尼场景的性能预算。照埃及 `egyptPerformance.test.ts` 的写法补齐——六个主题
 * 现在都有可回归的成本阈值。
 *
 * **2026-09-05 实测基线**：draw call 297、三角面 54,006、对象 320、普通 Mesh 260、
 * `InstancedMesh` 37（839 实例）、材质 55、几何体 206。
 *
 * 阈值按基线上浮约 20% 取整。它们守的不是"别超过某个绝对值"，而是"别在无人察觉时
 * 翻倍"——draw call 从 297 涨到 360 说明有人把一类重复景物改回了逐个 Mesh。
 */
describe('悉尼场景的性能预算', () => {
  it('重复景物保持实例化，材质共享，且能扛住一小时连续 update', { timeout: 20_000 }, () => {
    const runtime = createSydneyWorld(SYDNEY_THEME.world)
    const cost = summarizeSceneCost(runtime.root)

    expect(cost.instancedMeshes).toBeGreaterThanOrEqual(30)
    expect(cost.drawCalls).toBeLessThan(360)
    expect(cost.triangles).toBeLessThan(70_000)
    expect(cost.objects).toBeLessThan(400)
    // 260 个 Mesh 只用 55 个材质，说明同类构件在共享材质（§8.2 的硬要求）。
    expect(cost.materials).toBeLessThan(90)

    for (let second = 0; second <= 3_600; second += 0.5) runtime.update(second)
    expect(() => runtime.update(3_601)).not.toThrow()

    runtime.dispose()
    expect(runtime.root.parent).toBeNull()
  })
})
