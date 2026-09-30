import {
  PARK_RATING_MAX_STAR,
  PARK_RATING_REWARDS,
  PARK_RATING_THRESHOLDS,
  ParkHappinessWindow,
  computeParkRating,
  earnedParkStars,
  parkRatingBadgeId,
  type ParkRating,
  type ParkRatingParts,
} from '../../domain/progression/ParkRating'
import type { ProgressionSystem } from './ProgressionSystem'

/** 一次评分需要的现场数据；由 `Game` 在需要时才读取，避免每个固定步长都遍历游客。 */
export interface ParkRatingSample {
  /** 此刻在园游客的满意度。 */
  visitorHappiness: readonly number[]
  /** 已建成的设施种类数。 */
  facilityTypeCount: number
  zonesFormed: number
  zonesTotal: number
}

/** 给 UI 的快照。`stars` 是**已达成**的永久星级，只升不降；其余描述当前进度。 */
export interface ParkRatingView {
  stars: number
  score: number
  parts: ParkRatingParts
  /** 下一星的得分门槛；已满星为 `null`。 */
  nextStarScore: number | null
}

export interface ParkRatingUpdate {
  view: ParkRatingView
  /** 这次新达成的星级（可能一次跨多星）。 */
  newlyEarned: number[]
}

/** 每隔多少游戏秒采一次满意度样本；窗口 60 个样本 = 5 分钟的口碑。 */
export const HAPPINESS_SAMPLE_INTERVAL_SECONDS = 5
/** 每隔多少游戏秒重新评一次分。 */
export const RATING_EVALUATION_INTERVAL_SECONDS = 1

const EMPTY_PARTS: ParkRatingParts = { variety: 0, zones: 0, happiness: 0 }

/**
 * 乐园星级认证系统。
 *
 * 评分与阈值在 `domain/progression/ParkRating.ts`（纯函数）；这里只管三件事：
 * 定时采满意度样本、定时评分、把新达成的星级结算成奖励与徽章。
 *
 * **不进存档**：已达成的星级就是 `badgeIds` 里的 `park:<themeId>:<n>`，奖励的幂等靠
 * `claimReward` 的 ID（`park-rating:<themeId>:<n>`）。读档后只要 `ProgressionSystem`
 * 恢复了，星级就恢复了；滑动窗口重新攒。
 */
export class ParkRatingSystem {
  private readonly window = new ParkHappinessWindow()
  private sampleElapsed = 0
  private evaluationElapsed = 0
  private lastKey = ''

  constructor(
    private readonly themeId: string,
    private readonly progression: ProgressionSystem,
  ) {}

  /**
   * 推进时间。到了评分时刻就读一次现场数据、评分；结果和上次相比没变化时返回 `null`，
   * 调用方不必重复发布 UI。
   */
  update(deltaSeconds: number, readSample: () => ParkRatingSample): ParkRatingUpdate | null {
    this.sampleElapsed += deltaSeconds
    this.evaluationElapsed += deltaSeconds
    const sampleDue = this.sampleElapsed >= HAPPINESS_SAMPLE_INTERVAL_SECONDS
    const evaluationDue = this.evaluationElapsed >= RATING_EVALUATION_INTERVAL_SECONDS
    if (!sampleDue && !evaluationDue) return null

    const sample = readSample()
    if (sampleDue) {
      this.sampleElapsed %= HAPPINESS_SAMPLE_INTERVAL_SECONDS
      this.window.record(sample.visitorHappiness)
    }
    this.evaluationElapsed %= RATING_EVALUATION_INTERVAL_SECONDS
    return this.evaluate(sample)
  }

  /** 立刻评一次分（读档后、切主题后用来刷新 UI）。 */
  evaluate(sample: ParkRatingSample): ParkRatingUpdate | null {
    const rating = computeParkRating({
      facilityTypeCount: sample.facilityTypeCount,
      zonesFormed: sample.zonesFormed,
      zonesTotal: sample.zonesTotal,
      averageHappiness: this.window.average(),
    })
    const newlyEarned = this.settle(rating)
    const view = this.viewOf(rating)
    const key = `${view.stars}|${Math.round(view.score * 10)}|${view.nextStarScore}`
    if (newlyEarned.length === 0 && key === this.lastKey) return null
    this.lastKey = key
    return { view, newlyEarned }
  }

  /** 仅读已达成的星级（永久值），不评分。 */
  getEarnedStars(): number {
    return earnedParkStars(this.themeId, this.progression.getSnapshot().badgeIds ?? [])
  }

  getView(): ParkRatingView {
    return {
      stars: this.getEarnedStars(),
      score: 0,
      parts: EMPTY_PARTS,
      nextStarScore: null,
    }
  }

  /** 把当前得分对应的星级结算成奖励；每一星只结算一次，可一次补发多星。 */
  private settle(rating: ParkRating): number[] {
    const earned: number[] = []
    for (let star = 1; star <= Math.min(rating.stars, PARK_RATING_MAX_STAR); star += 1) {
      const reward = PARK_RATING_REWARDS[star - 1]!
      const badgeId = parkRatingBadgeId(this.themeId, star)
      const claimed = this.progression.claimReward(`park-rating:${this.themeId}:${star}`, reward)
      // 徽章去重、单调；奖励已领过（旧存档）时也补一个徽章，保证永久星级读得出来。
      this.progression.grantBadge(badgeId)
      if (claimed) earned.push(star)
    }
    return earned
  }

  private viewOf(rating: ParkRating): ParkRatingView {
    // 永久星级不小于当前得分对应的星级，也不因得分回落而下降。
    const stars = Math.max(this.getEarnedStars(), rating.stars)
    return {
      stars,
      score: rating.score,
      parts: rating.parts,
      nextStarScore: stars >= PARK_RATING_MAX_STAR ? null : PARK_RATING_THRESHOLDS[stars]!,
    }
  }
}
