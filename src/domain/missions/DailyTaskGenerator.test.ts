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
    const d1 = generateDailyTasks(1, 'sydney', 3).map((t) => t.id).join()
    const d2 = generateDailyTasks(2, 'sydney', 3).map((t) => t.id).join()
    expect(d1).not.toEqual(d2)
  })

  it('同日任务不重复模板', () => {
    const tasks = generateDailyTasks(7, 'sydney', 3)
    const templateKeys = tasks.map((t) => t.id.replace(/^daily:\d+:/, ''))
    expect(new Set(templateKeys).size).toBe(templateKeys.length)
  })
})
