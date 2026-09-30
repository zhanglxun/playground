import { describe, expect, it } from 'vitest'

import {
  HAPPINESS_MIN_VARIETY,
  PARK_RATING_MAX_STAR,
  PARK_RATING_REWARDS,
  PARK_RATING_THRESHOLDS,
  ParkHappinessWindow,
  VARIETY_TARGET,
  computeParkRating,
  earnedParkStars,
  parkRatingBadgeId,
} from './ParkRating'

const base = { facilityTypeCount: 0, zonesFormed: 0, zonesTotal: 3, averageHappiness: null }

describe('乐园星级评分', () => {
  it('空园子是 0 星 0 分，哪怕游客初始心情很好', () => {
    const rating = computeParkRating({ ...base, averageHappiness: 90 })
    expect(rating.score).toBe(0)
    expect(rating.stars).toBe(0)
    expect(rating.nextStarScore).toBe(PARK_RATING_THRESHOLDS[0])
  })

  it('满意度要在建成足够多种设施之后才计分', () => {
    const early = computeParkRating({ ...base, facilityTypeCount: 1, averageHappiness: 90 })
    const enough = computeParkRating({
      ...base,
      facilityTypeCount: HAPPINESS_MIN_VARIETY,
      averageHappiness: 90,
    })
    expect(enough.parts.happiness).toBe(1)
    expect(early.parts.happiness).toBeCloseTo(1 / HAPPINESS_MIN_VARIETY, 10)
  })

  it('设施多样性看种类而不是数量：种类到目标就满分，再多不加分', () => {
    expect(computeParkRating({ ...base, facilityTypeCount: VARIETY_TARGET }).parts.variety).toBe(1)
    expect(
      computeParkRating({ ...base, facilityTypeCount: VARIETY_TARGET * 5 }).parts.variety,
    ).toBe(1)
  })

  it('三项都满时是 100 分 5 星，nextStarScore 为空', () => {
    const rating = computeParkRating({
      facilityTypeCount: VARIETY_TARGET,
      zonesFormed: 3,
      zonesTotal: 3,
      averageHappiness: 100,
    })
    expect(rating.score).toBeCloseTo(100, 6)
    expect(rating.stars).toBe(PARK_RATING_MAX_STAR)
    expect(rating.nextStarScore).toBeNull()
  })

  it('没有主题区的主题：权重让给另外两项，仍能拿满 5 星', () => {
    const rating = computeParkRating({
      facilityTypeCount: VARIETY_TARGET,
      zonesFormed: 0,
      zonesTotal: 0,
      averageHappiness: 100,
    })
    expect(rating.parts.zones).toBe(0)
    expect(rating.score).toBeCloseTo(100, 6)
    expect(rating.stars).toBe(PARK_RATING_MAX_STAR)
  })

  it('得分随任一项单调不减', () => {
    const at = (overrides: Partial<Parameters<typeof computeParkRating>[0]>) =>
      computeParkRating({
        ...base,
        facilityTypeCount: 4,
        zonesFormed: 1,
        averageHappiness: 70,
        ...overrides,
      }).score
    expect(at({ facilityTypeCount: 5 })).toBeGreaterThanOrEqual(at({}))
    expect(at({ zonesFormed: 2 })).toBeGreaterThanOrEqual(at({}))
    expect(at({ averageHappiness: 80 })).toBeGreaterThanOrEqual(at({}))
  })

  it('每一星的门槛严格递增，奖励一一对应且递增', () => {
    expect(PARK_RATING_THRESHOLDS).toHaveLength(PARK_RATING_MAX_STAR)
    expect(PARK_RATING_REWARDS).toHaveLength(PARK_RATING_MAX_STAR)
    for (let index = 1; index < PARK_RATING_MAX_STAR; index += 1) {
      expect(PARK_RATING_THRESHOLDS[index]!).toBeGreaterThan(PARK_RATING_THRESHOLDS[index - 1]!)
      expect(PARK_RATING_REWARDS[index]!.happyStars).toBeGreaterThan(
        PARK_RATING_REWARDS[index - 1]!.happyStars,
      )
    }
  })

  it('恰好踩在门槛上算达成', () => {
    // 只有多样性一项：权重 0.4，所以 variety=1 → 40 分 → 2 星（35 ≤ 40 < 55）。
    const rating = computeParkRating({ ...base, facilityTypeCount: VARIETY_TARGET })
    expect(rating.score).toBeCloseTo(40, 6)
    expect(rating.stars).toBe(2)
    expect(rating.nextStarScore).toBe(PARK_RATING_THRESHOLDS[2])
  })
})

describe('星级徽章', () => {
  it('徽章 ID 带主题与星级，按主题读出最高星', () => {
    expect(parkRatingBadgeId('jade-peak', 3)).toBe('park:jade-peak:3')
    const badges = ['park:jade-peak:1', 'park:jade-peak:2', 'park:sydney:4', 'zone:x']
    expect(earnedParkStars('jade-peak', badges)).toBe(2)
    expect(earnedParkStars('sydney', badges)).toBe(4)
    expect(earnedParkStars('paris', badges)).toBe(0)
  })
})

describe('游客满意度滑动窗口', () => {
  it('样本不足时没有平均值，攒够后才有', () => {
    const window = new ParkHappinessWindow(10, 3)
    window.record([80])
    window.record([70])
    expect(window.average()).toBeNull()
    window.record([60])
    expect(window.average()).toBeCloseTo(70, 10)
  })

  it('园里没人不记样本', () => {
    const window = new ParkHappinessWindow(10, 1)
    window.record([])
    expect(window.sampleCount).toBe(0)
    expect(window.average()).toBeNull()
  })

  it('只保留最近 capacity 个样本：一阵好心情被后来的低分冲掉，刷不了分', () => {
    const window = new ParkHappinessWindow(4, 4)
    for (let index = 0; index < 4; index += 1) window.record([100])
    expect(window.average()).toBe(100)
    for (let index = 0; index < 4; index += 1) window.record([40])
    expect(window.sampleCount).toBe(4)
    expect(window.average()).toBe(40)
  })

  it('拒绝无效参数', () => {
    expect(() => new ParkHappinessWindow(0)).toThrow(RangeError)
    expect(() => new ParkHappinessWindow(5, 6)).toThrow(RangeError)
  })
})
