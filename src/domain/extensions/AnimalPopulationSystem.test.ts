import { describe, expect, it } from 'vitest'

import type { AnimalPopulationExtension } from './ThemeExtensionTypes'
import { AnimalPopulationSystem } from './AnimalPopulationSystem'

const sheepFlock: AnimalPopulationExtension = {
  id: 'south-island-sheep-flock',
  name: '南岛绵羊群',
  kind: 'animal-population',
  speciesId: 'merino-sheep',
  habitatElementId: 'south-island-pasture',
  initialCount: 4,
  maximumCount: 10,
  movementRadius: 6,
  visitorAppeal: 20,
}

describe('AnimalPopulationSystem', () => {
  it('停用状态：extensions 为空数组时完全不激活', () => {
    const system = new AnimalPopulationSystem([])
    expect(system.isActive).toBe(false)
    expect(system.getExtensionIds()).toEqual([])
    expect(system.getCount('anything')).toBe(0)
    expect(system.getIndividualPositions('anything', { x: 0, y: 0 }, 100)).toEqual([])
    expect(system.getCharmSources({})).toEqual([])
    // update() 不应因未知扩展抛出，调用是安全的空操作
    expect(() => system.update(10)).not.toThrow()
  })

  it('按固定间隔从 initialCount 成长到 maximumCount 并封顶', () => {
    const system = new AnimalPopulationSystem([sheepFlock], { growthIntervalSeconds: 100 })
    expect(system.getCount(sheepFlock.id)).toBe(4)
    system.update(100)
    expect(system.getCount(sheepFlock.id)).toBe(5)
    // 一次推进远超所需时间：应当封顶在 maximumCount，而不是继续溢出
    system.update(100 * 20)
    expect(system.getCount(sheepFlock.id)).toBe(sheepFlock.maximumCount)
    system.update(1000)
    expect(system.getCount(sheepFlock.id)).toBe(sheepFlock.maximumCount)
  })

  it('成长结果与推进的时间步粒度无关（累加相同总时长得到相同数量，且未触顶）', () => {
    const bySingleStep = new AnimalPopulationSystem([sheepFlock], { growthIntervalSeconds: 100 })
    bySingleStep.update(350)

    const byManySmallSteps = new AnimalPopulationSystem([sheepFlock], {
      growthIntervalSeconds: 100,
    })
    for (let i = 0; i < 350; i += 1) byManySmallSteps.update(1)

    expect(byManySmallSteps.getCount(sheepFlock.id)).toBe(bySingleStep.getCount(sheepFlock.id))
    expect(bySingleStep.getCount(sheepFlock.id)).toBe(7)
    expect(bySingleStep.getCount(sheepFlock.id)).toBeLessThan(sheepFlock.maximumCount)
  })

  it('个体游走位置是 (seed, index, elapsedGameSeconds) 的确定性纯函数', () => {
    const system = new AnimalPopulationSystem([sheepFlock])
    const anchor = { x: 10, y: 10 }
    const positionsAt5s = system.getIndividualPositions(sheepFlock.id, anchor, 5)
    const positionsAt5sAgain = system.getIndividualPositions(sheepFlock.id, anchor, 5)
    expect(positionsAt5sAgain).toEqual(positionsAt5s)
    expect(positionsAt5s).toHaveLength(sheepFlock.initialCount)

    // 换一个不同的时间点，位置应当变化（游走确实在动）
    const positionsAt40s = system.getIndividualPositions(sheepFlock.id, anchor, 40)
    expect(positionsAt40s).not.toEqual(positionsAt5s)

    // 所有个体位置都必须落在栖息地半径内
    for (const position of [...positionsAt5s, ...positionsAt40s]) {
      const distance = Math.hypot(position.x - anchor.x, position.y - anchor.y)
      expect(distance).toBeLessThanOrEqual(sheepFlock.movementRadius + 1e-9)
    }
  })

  it('游走是连续的：相邻两帧的位移足够小，不会一跳一跳地瞬移', () => {
    // 原来位置被量化到 0.2 秒一跳（每秒 5 个采样，却按 60fps 画），所有动物都在瞬移。
    // 这条断言守住"时间不再被量化"：60fps 的一帧内，位移必须远小于栖息地半径。
    const system = new AnimalPopulationSystem([sheepFlock])
    const anchor = { x: 20, y: 20 }
    const frame = 1 / 60
    let maxStep = 0
    let moved = false
    for (let t = 0; t < 6; t += frame) {
      const a = system.getIndividualPositions(sheepFlock.id, anchor, t)
      const b = system.getIndividualPositions(sheepFlock.id, anchor, t + frame)
      for (const [index, from] of a.entries()) {
        const to = b[index]!
        const step = Math.hypot(to.x - from.x, to.y - from.y)
        maxStep = Math.max(maxStep, step)
        if (step > 0) moved = true
      }
    }
    expect(moved, '完全不动说明轨迹退化了').toBe(true)
    expect(maxStep, '单帧位移过大 = 又在瞬移').toBeLessThan(sheepFlock.movementRadius * 0.02)
  })

  it('个体各走各的：同一时刻两只个体的位移方向不一致（不是整群绕锚点转）', () => {
    const system = new AnimalPopulationSystem([sheepFlock])
    const anchor = { x: 0, y: 0 }
    const headings = system.getIndividualPositions(sheepFlock.id, anchor, 30).map((from, index) => {
      const to = system.getIndividualPositions(sheepFlock.id, anchor, 30.5)[index]!
      return Math.atan2(to.y - from.y, to.x - from.x)
    })
    const spread = Math.max(...headings) - Math.min(...headings)
    expect(spread, '所有个体朝同一个方向绕 = 又变成转盘了').toBeGreaterThan(1)
  })

  it('存档只保存数量与种子，读档后位置按种子重新派生且与读档前一致', () => {
    const system = new AnimalPopulationSystem([sheepFlock], { growthIntervalSeconds: 100 })
    system.update(250) // 成长到 6 只
    expect(system.getCount(sheepFlock.id)).toBe(6)

    const snapshot = system.getSnapshot()
    expect(snapshot).toEqual([{ id: sheepFlock.id, count: 6, seed: expect.any(Number) }])

    const restored = new AnimalPopulationSystem([sheepFlock], { growthIntervalSeconds: 100 })
    restored.restore(snapshot)
    expect(restored.getCount(sheepFlock.id)).toBe(6)

    const anchor = { x: 3, y: 3 }
    // 同一种子 + 同一 elapsedGameSeconds ⇒ 完全相同的个体位置，无需重放游走历史
    expect(restored.getIndividualPositions(sheepFlock.id, anchor, 42)).toEqual(
      system.getIndividualPositions(sheepFlock.id, anchor, 42),
    )
  })

  it('把 visitorAppeal 接入 CharmField 形状的魅力源', () => {
    const system = new AnimalPopulationSystem([sheepFlock], { growthIntervalSeconds: 100 })
    const anchor = { x: 5, y: 5 }
    const sources = system.getCharmSources({ [sheepFlock.habitatElementId]: anchor })
    expect(sources).toHaveLength(1)
    expect(sources[0]).toMatchObject({
      gridPosition: anchor,
      charmRadius: sheepFlock.movementRadius,
    })
    expect(sources[0]!.charm).toBeGreaterThan(0)
    expect(sources[0]!.charm).toBeLessThanOrEqual(sheepFlock.visitorAppeal)

    // 未知栖息地锚点：该扩展被跳过，不产生魅力源
    expect(system.getCharmSources({})).toEqual([])
  })
})
