import { describe, expect, it } from 'vitest'
import { generateDailyTasks } from './DailyTaskGenerator'

describe('generateDailyTasks', () => {
  it('返回 count 条 daily 分类任务', () => {
    const tasks = generateDailyTasks(0, 'sydney', 3)
    expect(tasks).toHaveLength(3)
    expect(tasks.every((t) => t.category === 'daily')).toBe(true)
    expect(tasks.every((t) => t.objectives[0]!.metric.startsWith('daily:'))).toBe(true)
  })

  it('同一 dayIndex+seed 确定性一致', () => {
    const a = generateDailyTasks(5, 'sydney', 3).map((t) => t.id)
    const b = generateDailyTasks(5, 'sydney', 3).map((t) => t.id)
    expect(a).toEqual(b)
  })

  it('不同天产出不同组合（大概率）', () => {
    const d1 = generateDailyTasks(1, 'sydney', 3)
      .map((t) => t.id)
      .join()
    const d2 = generateDailyTasks(2, 'sydney', 3)
      .map((t) => t.id)
      .join()
    expect(d1).not.toEqual(d2)
  })

  it('同日任务不重复模板', () => {
    const tasks = generateDailyTasks(7, 'sydney', 3)
    const templateKeys = tasks.map((t) => t.id.replace(/^daily:\d+:/, ''))
    expect(new Set(templateKeys).size).toBe(templateKeys.length)
  })

  it('全部模板的目标指标都是 daily:*（日初清零的不变量）', () => {
    // 非 daily:* 指标不会在 startNewDay 里被清零，任务会在日初立即判定完成并发奖。
    // 请求的数量超过模板数会被截到模板总数，等于把每个模板都取到。
    const templates = generateDailyTasks(0, 'invariant', 99)
    expect(templates.length).toBeGreaterThanOrEqual(5)
    for (const task of templates) {
      for (const objective of task.objectives) expect(objective.metric).toMatch(/^daily:/)
    }
  })
})
