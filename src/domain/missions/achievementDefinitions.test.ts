import { describe, expect, it } from 'vitest'
import { ACHIEVEMENT_DEFINITIONS } from './achievementDefinitions'

describe('ACHIEVEMENT_DEFINITIONS', () => {
  it('均为 achievement 分类且 id 唯一', () => {
    expect(ACHIEVEMENT_DEFINITIONS.length).toBeGreaterThan(0)
    expect(ACHIEVEMENT_DEFINITIONS.every((a) => a.category === 'achievement')).toBe(true)
    const ids = ACHIEVEMENT_DEFINITIONS.map((a) => a.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('每条恰一个目标，绑定 achv:* 聚合指标，奖励为正整数星', () => {
    for (const a of ACHIEVEMENT_DEFINITIONS) {
      expect(a.objectives).toHaveLength(1)
      expect(a.objectives[0]!.metric.startsWith('achv:')).toBe(true)
      expect(Number.isInteger(a.reward.happyStars) && (a.reward.happyStars ?? 0) > 0).toBe(true)
    }
  })

  it('同一指标分档 target 严格递增', () => {
    const byMetric = new Map<string, number[]>()
    for (const a of ACHIEVEMENT_DEFINITIONS) {
      const m = a.objectives[0]!.metric
      byMetric.set(m, [...(byMetric.get(m) ?? []), a.objectives[0]!.target])
    }
    for (const targets of byMetric.values()) {
      const sorted = [...targets].sort((x, y) => x - y)
      expect(new Set(sorted).size).toBe(sorted.length) // 无重复档
    }
  })
})
