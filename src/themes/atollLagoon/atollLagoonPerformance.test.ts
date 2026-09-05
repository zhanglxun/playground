import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { summarizeSceneCost } from '../../rendering/sceneCost'
import { ATOLL_LAGOON_THEME } from './atollLagoonTheme'
import { createAtollLagoonWorld } from './createAtollLagoonWorld'

/**
 * 环礁场景的性能预算 —— M12 §7.3「性能预算在实施前记录为可回归的验收阈值」，以及
 * 新增主题检查清单 §4。照埃及 `egyptPerformance.test.ts` 的写法。
 *
 * **2026-09-05 收口后的实测基线**：对象 201、`InstancedMesh` 37、普通 Mesh 121、
 * draw call 158、三角面 27,162。（收口前：对象 524、`InstancedMesh` 14、普通 Mesh 453、
 * draw call 467。）
 *
 * 那 453 个普通 Mesh 几乎全是 `createPlate()` 铺出来的**逐行地块**与外岛/酒店的逐棵
 * 棕榈。旧注释在这里下过一个结论——"再往下压就要改成 `BufferGeometry` 手工合并，那会
 * 废掉「场景编辑器拖动外岛」这条路"——**这个结论是错的**：手工合并不是唯一出路，
 * `InstancedMesh` 就够了。逐行地块行与行之间只差一个变换矩阵，棕榈棵与棵之间也一样，
 * 而实例化**按簇建批**不影响子树结构：每座外岛保留自己的地块批与棕榈批，照样能整体拖动。
 * 三角面一格没变（27,162 前后一致）说明这是纯提交次数的优化，视觉完全等价。
 *
 * 守着 §7.3「重复景物必须实例化」的是 `instancedCount`：椰林、坡林、礁石、珊瑚、鱼群、
 * 北坡地块、以及现在的地块与外岛棕榈，全部批处理，一类一个 draw call。
 */
describe('环礁场景的性能预算', () => {
  it('重复景物全部实例化，且能扛住一小时连续 update', { timeout: 20_000 }, () => {
    const runtime = createAtollLagoonWorld(ATOLL_LAGOON_THEME.world)
    let objectCount = 0
    let instancedCount = 0
    let triangles = 0
    runtime.root.traverse((object) => {
      objectCount += 1
      if (object instanceof THREE.InstancedMesh) {
        instancedCount += 1
        const geometry = object.geometry
        const vertices = geometry.index?.count ?? geometry.attributes.position!.count
        triangles += (vertices / 3) * object.count
      } else if (object instanceof THREE.Mesh) {
        const geometry = object.geometry
        triangles += (geometry.index?.count ?? geometry.attributes.position!.count) / 3
      }
    })

    expect(instancedCount).toBeGreaterThanOrEqual(30)
    expect(objectCount).toBeLessThan(260)
    // 三角面预算：留出批次 D 装饰摆满后的余量，超过说明有人把某类重复景物改回了逐个 Mesh
    expect(triangles).toBeLessThan(60_000)

    // 一小时连续 update 的浸泡测试。**步长取 2 秒而不是埃及那条的 0.5 秒**：
    // `createLagoonSurface()` 每帧要在 CPU 上重算整张海面的顶点位移与逐面白沫，实测
    // 单次 `update()` 约 1.4ms（7,200 次跑满 10 秒，把 vitest 默认 5 秒超时撑爆了）。
    //
    // 这个数字本身是要记下来的预算：1.4ms ≈ 60fps 一帧 16.6ms 的 8%，只是水面。再往
    // 上加逐帧 CPU 动画之前，先看这里。
    for (let second = 0; second <= 3_600; second += 2) runtime.update(second)
    expect(() => runtime.update(3_601)).not.toThrow()

    runtime.dispose()
    expect(runtime.root.parent).toBeNull()
  })

  /**
   * **2026-09-05 收口后的实测基线**：draw call 158、三角面 27,162、材质 84、几何体 154。
   *
   * 收口前这里是 467，**六个主题里 draw call 最高的一个，而三角面排倒数第二**——那个
   * 反差正是"逐行地块 + 逐棵棕榈，每块面数极少却各要提交一次"的签名。环礁是
   * draw-call-bound 而不是 triangle-bound 这个判断没错，错的是当时以为提交次数压不下去。
   * 现在它是六个主题里 draw call 最低的一个。
   *
   * 阈值 200 留了 26% 余量给后续装饰；材质 84 没动过（这轮不碰材质）。
   */
  it('draw call 与材质数守在预算内', () => {
    const runtime = createAtollLagoonWorld(ATOLL_LAGOON_THEME.world)
    const cost = summarizeSceneCost(runtime.root)

    expect(cost.drawCalls).toBeLessThan(200)
    expect(cost.materials).toBeLessThan(110)

    runtime.dispose()
  })

  it('岸线椰林进了摆动组，北坡树林与礁石留在组外', () => {
    const runtime = createAtollLagoonWorld(ATOLL_LAGOON_THEME.world)
    const swayGroups: THREE.Object3D[] = []
    runtime.root.traverse((object) => {
      if (object.userData.isSwayGroup === true) swayGroups.push(object)
    })

    // 一个摆动组，且里面只有椰子树干与椰叶两个批次。
    //
    // ⚠ 这条断言不是洁癖：`WindSwayController` 把标记组的**每个直接子节点**都变成摆动
    // 目标，而它让实例绕**脚下 y=0** 那一点倾斜。北坡树林站在逐格高度场上（最高抬几个
    // 世界单位），绕 y=0 转不是弯腰而是横滑；礁石则根本不该动。谁往这个组里再塞东西，
    // 这里就会响。
    expect(swayGroups).toHaveLength(1)
    expect(swayGroups[0]!.children).toHaveLength(2)
    for (const child of swayGroups[0]!.children) {
      expect(child).toBeInstanceOf(THREE.InstancedMesh)
    }

    runtime.dispose()
  })
})
