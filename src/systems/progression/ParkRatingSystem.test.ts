import { describe, expect, it } from 'vitest'

import { PARK_RATING_REWARDS, parkRatingBadgeId } from '../../domain/progression/ParkRating'
import {
  HAPPINESS_SAMPLE_INTERVAL_SECONDS,
  ParkRatingSystem,
  type ParkRatingSample,
  type ParkRatingUpdate,
} from './ParkRatingSystem'
import { ProgressionSystem } from './ProgressionSystem'

const THRIVING: ParkRatingSample = {
  visitorHappiness: [90, 92, 88],
  facilityTypeCount: 8,
  zonesFormed: 3,
  zonesTotal: 3,
}
const EMPTY: ParkRatingSample = {
  visitorHappiness: [80],
  facilityTypeCount: 0,
  zonesFormed: 0,
  zonesTotal: 3,
}

/** 推进 `seconds` 游戏秒，每步 0.5 秒，返回途中所有的更新。 */
function run(system: ParkRatingSystem, seconds: number, sample: ParkRatingSample) {
  const updates: ParkRatingUpdate[] = []
  for (let elapsed = 0; elapsed < seconds; elapsed += 0.5) {
    const update = system.update(0.5, () => sample)
    if (update) updates.push(update)
  }
  return updates
}

const LONG = HAPPINESS_SAMPLE_INTERVAL_SECONDS * 8

describe('乐园星级系统', () => {
  it('空园子不结算任何星', () => {
    const progression = new ProgressionSystem()
    const system = new ParkRatingSystem('jade-peak', progression)
    run(system, 60, EMPTY)
    expect(system.getEarnedStars()).toBe(0)
    expect(progression.getSnapshot().badgeIds ?? []).toEqual([])
  })

  it('满意度要攒够样本才计分：好园子一开始只有多样性与主题区的分', () => {
    const system = new ParkRatingSystem('jade-peak', new ProgressionSystem())
    const first = system.evaluate(THRIVING)
    expect(first).not.toBeNull()
    // 只有多样性 + 主题区：0.4 + 0.3 = 70 分 → 3 星，还差满意度才能到 4、5 星。
    expect(first!.view.stars).toBe(3)
    expect(first!.view.parts.happiness).toBe(0)
    run(system, LONG, THRIVING)
    expect(system.getEarnedStars()).toBe(5)
  })

  it('每一星只结算一次：奖励发放、徽章记录，重复评分不重复发', () => {
    const progression = new ProgressionSystem()
    const before = progression.getSnapshot().happyStars
    const system = new ParkRatingSystem('jade-peak', progression)
    const updates = run(system, LONG, THRIVING)
    const earned = updates.flatMap((update) => update.newlyEarned)
    expect(earned).toEqual([1, 2, 3, 4, 5])
    const total = PARK_RATING_REWARDS.reduce((sum, reward) => sum + reward.happyStars, 0)
    expect(progression.getSnapshot().happyStars - before).toBe(total)
    for (let star = 1; star <= 5; star += 1) {
      expect(progression.getSnapshot().badgeIds).toContain(parkRatingBadgeId('jade-peak', star))
    }
    const later = run(system, 120, THRIVING)
    expect(later.flatMap((update) => update.newlyEarned)).toEqual([])
    expect(progression.getSnapshot().happyStars - before).toBe(total)
  })

  it('只升不降：乐园荒废后星级保持', () => {
    const progression = new ProgressionSystem()
    const system = new ParkRatingSystem('jade-peak', progression)
    run(system, LONG, THRIVING)
    expect(system.getEarnedStars()).toBe(5)
    const updates = run(system, 60, EMPTY)
    expect(system.getEarnedStars()).toBe(5)
    for (const update of updates) expect(update.view.stars).toBe(5)
  })

  it('星级按主题隔离：一个主题的星不算另一个主题的', () => {
    const progression = new ProgressionSystem()
    run(new ParkRatingSystem('jade-peak', progression), LONG, THRIVING)
    expect(new ParkRatingSystem('sydney', progression).getEarnedStars()).toBe(0)
  })

  it('读档后星级从徽章恢复，不会再次发奖', () => {
    const first = new ProgressionSystem()
    run(new ParkRatingSystem('jade-peak', first), LONG, THRIVING)
    const restored = new ProgressionSystem()
    restored.restore(first.serialize())
    const stars = restored.getSnapshot().happyStars
    const system = new ParkRatingSystem('jade-peak', restored)
    expect(system.getEarnedStars()).toBe(5)
    const updates = run(system, LONG, THRIVING)
    expect(updates.flatMap((update) => update.newlyEarned)).toEqual([])
    expect(restored.getSnapshot().happyStars).toBe(stars)
  })

  it('结果没变化时不重复发布', () => {
    const system = new ParkRatingSystem('jade-peak', new ProgressionSystem())
    run(system, LONG, THRIVING)
    expect(run(system, 30, THRIVING)).toEqual([])
  })

  it('永久星级高于当前得分时，下一星门槛指向永久星级之后', () => {
    const system = new ParkRatingSystem('jade-peak', new ProgressionSystem())
    run(system, LONG, THRIVING)
    const decayed = system.evaluate(EMPTY)
    // 满星后没有下一星；得分回落也不影响。
    expect(decayed?.view.stars ?? 5).toBe(5)
    expect(decayed?.view.nextStarScore ?? null).toBeNull()
  })
})
