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
 * **2026-11-24 M15-C3 基线（接入北岸 24 段实例化水边护栏前后对比）**：
 * - 改造前：draw call 278、三角面 31,342、对象 298、普通 Mesh 241、`InstancedMesh` 37（839 实例）、材质 55、几何体 196。
 * - 改造后：draw call 279、三角面 44,974、对象 300、普通 Mesh 241、`InstancedMesh` 38（863 实例）、材质 56、几何体 197。
 *
 * 阈值按基线上浮约 20% 取整（M15-C3 新增 10% 余量守门断言）。它们守的不是"别超过某个绝对值"，
 * 而是"别在无人察觉时翻倍"——draw call 暴涨说明有人把一类重复景物改回了逐个 Mesh。
 */
describe('悉尼场景的性能预算', () => {
  it('重复景物保持实例化，材质共享，且能扛住一小时连续 update', { timeout: 20_000 }, () => {
    const runtime = createSydneyWorld(SYDNEY_THEME.world)
    const cost = summarizeSceneCost(runtime.root)

    expect(cost.instancedMeshes).toBeGreaterThanOrEqual(30)
    expect(cost.drawCalls).toBeLessThan(360)
    expect(cost.triangles).toBeLessThan(70_000)
    expect(cost.objects).toBeLessThan(400)
    // 241 个 Mesh + 38 个 InstancedMesh 只用 56 个材质，说明同类构件在共享材质（§8.2 的硬要求）。
    expect(cost.materials).toBeLessThan(90)

    for (let second = 0; second <= 3_600; second += 0.5) runtime.update(second)
    expect(() => runtime.update(3_601)).not.toThrow()

    runtime.dispose()
    expect(runtime.root.parent).toBeNull()
  })

  it('M15-C3 改造后世界子树渲染成本控制在 10% 余量上限内', () => {
    const runtime = createSydneyWorld(SYDNEY_THEME.world)
    try {
      const cost = summarizeSceneCost(runtime.root)
      // 改造后实测：drawCalls 279、triangles 44,974、materials 56；各留 10% 余量向上取整
      expect(cost.drawCalls).toBeLessThanOrEqual(307)
      expect(cost.triangles).toBeLessThanOrEqual(49_472)
      expect(cost.materials).toBeLessThanOrEqual(62)
      expect(cost.instancedMeshes).toBeGreaterThanOrEqual(38)
    } finally {
      runtime.dispose()
    }
  })
})
