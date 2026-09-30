/**
 * 乐园星级认证——每个主题乐园单独评一个 1～5 星。
 *
 * 设计出处：`docs/planning/玩法深度与长线目标-评估方案.md` §3。三个输入信号全部是已有数据：
 * 设施多样性（建成的**设施种类**，不是数量堆砌）、主题区完整度、游客满意度
 * （滑动窗口平均，不是瞬时值，刷不了分）。星级**只升不降**——荒废的乐园不倒退，
 * 儿童玩家不会因为隔了几天没玩而"退步"。
 *
 * 这里全是纯函数与常量，不碰存档：已达成的星级记在既有的 `badgeIds` 里
 * （`park:<themeId>:<star>`），所以不需要新的存档字段，也就不需要提升存档版本。
 */

export const PARK_RATING_MAX_STAR = 5

/** 达到第 1～5 星所需的综合得分（0～100）。前两星容易，后三星要真的把乐园经营起来。 */
export const PARK_RATING_THRESHOLDS: readonly number[] = [15, 35, 55, 75, 90]

/** 达成各星的一次性奖励：⭐（快乐星）与经验。复用 `ProgressionReward`，不新增奖励类型。 */
export const PARK_RATING_REWARDS: readonly { happyStars: number; experience: number }[] = [
  { happyStars: 1, experience: 40 },
  { happyStars: 2, experience: 80 },
  { happyStars: 3, experience: 120 },
  { happyStars: 4, experience: 160 },
  { happyStars: 6, experience: 240 },
]

/** 设施种类拿满分所需的数量。每个主题的可建设施在 15 种上下，8 种已经是"很丰富"。 */
export const VARIETY_TARGET = 8

/** 满意度从这个平均值开始计分，到 {@link HAPPINESS_FULL} 拿满；游客初始满意度是 75。 */
export const HAPPINESS_FLOOR = 45
export const HAPPINESS_FULL = 85

/** 满意度只在建成这么多种设施之后才计分：空园子里那几个新游客的初始好心情不算成绩。 */
export const HAPPINESS_MIN_VARIETY = 3

export interface ParkRatingInput {
  /** 已建成的设施**种类**数。 */
  facilityTypeCount: number
  zonesFormed: number
  /** 本主题的主题区总数；没有主题区的主题传 0，权重会分给另外两项。 */
  zonesTotal: number
  /** 滑动窗口内的游客平均满意度（0～100）；窗口还没攒够样本时是 `null`。 */
  averageHappiness: number | null
}

export interface ParkRatingParts {
  /** 各项 0～1。 */
  variety: number
  zones: number
  happiness: number
}

export interface ParkRating {
  /** 综合得分 0～100。 */
  score: number
  /** 按当前得分达到的星级（0～5）。玩家看到的永久星级是"已达成"的最大值，不小于它。 */
  stars: number
  parts: ParkRatingParts
  /** 下一星的得分门槛；已满星时是 `null`。 */
  nextStarScore: number | null
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value))

export function computeParkRating(input: ParkRatingInput): ParkRating {
  const variety = clamp01(input.facilityTypeCount / VARIETY_TARGET)
  const zones = input.zonesTotal > 0 ? clamp01(input.zonesFormed / input.zonesTotal) : 0
  const happinessRaw =
    input.averageHappiness === null
      ? 0
      : clamp01((input.averageHappiness - HAPPINESS_FLOOR) / (HAPPINESS_FULL - HAPPINESS_FLOOR))
  const happiness = happinessRaw * clamp01(input.facilityTypeCount / HAPPINESS_MIN_VARIETY)

  const weights =
    input.zonesTotal > 0
      ? { variety: 0.4, zones: 0.3, happiness: 0.3 }
      : { variety: 0.55, zones: 0, happiness: 0.45 }
  const score =
    100 * (variety * weights.variety + zones * weights.zones + happiness * weights.happiness)

  let stars = 0
  for (const threshold of PARK_RATING_THRESHOLDS) {
    if (score >= threshold) stars += 1
  }
  return {
    score,
    stars,
    parts: { variety, zones, happiness },
    nextStarScore: stars >= PARK_RATING_MAX_STAR ? null : PARK_RATING_THRESHOLDS[stars]!,
  }
}

/** 已达成星级的徽章 ID。 */
export function parkRatingBadgeId(themeId: string, star: number): string {
  return `park:${themeId}:${star}`
}

/** 从徽章里读出某主题已达成的最高星级（0～5）。 */
export function earnedParkStars(themeId: string, badgeIds: readonly string[]): number {
  let best = 0
  for (let star = 1; star <= PARK_RATING_MAX_STAR; star += 1) {
    if (badgeIds.includes(parkRatingBadgeId(themeId, star))) best = star
  }
  return best
}

/**
 * 游客满意度滑动窗口。
 *
 * 按固定间隔采样"此刻在园游客的平均满意度"，只保留最近 `capacity` 个样本再求平均。
 * 瞬时值会被"刚进园、心情最好的一批人"或"一场雨"带偏；窗口平均要持续一段时间的好口碑
 * 才会升上去，也就刷不了分。不进存档：读档后窗口重新攒，样本不够时评分里满意度一项
 * 按 0 算，星级本身不会掉（只升不降）。
 */
export class ParkHappinessWindow {
  private readonly samples: number[] = []

  constructor(
    private readonly capacity = 60,
    private readonly minimumSamples = 6,
  ) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new RangeError('窗口容量必须是正整数')
    if (minimumSamples < 1 || minimumSamples > capacity) throw new RangeError('最少样本数无效')
  }

  /** 记一次采样；园里没人时不记（没有游客就没有口碑）。 */
  record(happinessValues: readonly number[]): void {
    if (happinessValues.length === 0) return
    const total = happinessValues.reduce((sum, value) => sum + value, 0)
    this.samples.push(total / happinessValues.length)
    if (this.samples.length > this.capacity) this.samples.shift()
  }

  get sampleCount(): number {
    return this.samples.length
  }

  /** 窗口平均；样本不足返回 `null`。 */
  average(): number | null {
    if (this.samples.length < this.minimumSamples) return null
    return this.samples.reduce((sum, value) => sum + value, 0) / this.samples.length
  }
}
