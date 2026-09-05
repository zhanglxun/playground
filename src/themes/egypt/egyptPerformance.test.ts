import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { summarizeSceneCost } from '../../rendering/sceneCost'
import { createEgyptWorld } from './createEgyptWorld'
import { EGYPT_THEME } from './egyptTheme'

describe('Egypt world performance budget', () => {
  it('keeps repeated scenery instanced and survives a simulated one-hour session', () => {
    const runtime = createEgyptWorld(EGYPT_THEME.world)
    let objectCount = 0
    let instancedCount = 0
    runtime.root.traverse((object) => {
      objectCount += 1
      if (object instanceof THREE.InstancedMesh) instancedCount += 1
    })

    // Palm groves, papyrus beds, lotus rafts and the torch line are all batched;
    // building them as individual meshes pushed this past 600 objects.
    //
    // 2026-09-03：三片绿洲各自抽成可独立摆放的地标后，对象数 355 → 391、实例化网格
    // 12 → 28。**这是"每片绿洲自带一份棕榈与莲叶批次"的必然代价**——共享批次做不到
    // 跟着池子走（挪池子会把树和莲叶留在原地）。上限相应放宽到 400。
    //
    // 真正守着"重复景物必须批处理"这条规矩的是下面的 `instancedCount`，不是对象数
    // 上限；所以同时把它的下限从 8 提到 24，这轮之后这条断言比原先更严而不是更松。
    expect(instancedCount).toBeGreaterThanOrEqual(24)
    expect(objectCount).toBeLessThan(400)
    for (let second = 0; second <= 3_600; second += 0.5) runtime.update(second)
    expect(() => runtime.update(3_601)).not.toThrow()

    runtime.dispose()
    expect(runtime.root.parent).toBeNull()
  })

  /**
   * **2026-09-05 实测基线**：draw call 312、三角面 22,635、材质 41、几何体 302。
   *
   * 上面那条断言守的是场景图规模（对象数、批次数），这条守的是**提交成本**。两者会
   * 分头失效：把一批实例化棕榈拆成 40 个独立 Mesh，对象数只涨 40（离 400 上限还很
   * 远），draw call 却直接从 312 跳到 352。
   */
  it('draw call 与材质数守在预算内', () => {
    const runtime = createEgyptWorld(EGYPT_THEME.world)
    const cost = summarizeSceneCost(runtime.root)

    expect(cost.drawCalls).toBeLessThan(380)
    expect(cost.triangles).toBeLessThan(30_000)
    // 284 个 Mesh 只用 41 个材质——同类构件在共享材质（§8.2 的硬要求）。
    expect(cost.materials).toBeLessThan(70)

    runtime.dispose()
  })
})
