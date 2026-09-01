import {
  DEFAULT_PROGRESSION_CONFIG,
  validateProgressionConfig,
  type ProgressionConfig,
  type ProgressionReward,
  type ProgressionSnapshot,
} from '../../domain/progression/Progression'

const cloneSnapshot = (snapshot: ProgressionSnapshot): ProgressionSnapshot => ({
  ...snapshot,
  unlockedFacilityIds: [...snapshot.unlockedFacilityIds],
  claimedRewardIds: [...snapshot.claimedRewardIds],
  badgeIds: [...(snapshot.badgeIds ?? [])],
})

export class ProgressionSystem {
  private happyStars = 0
  private experience = 0
  private spentHappyStars = 0
  /** 开园赠礼，只进余额不进门槛。见 `ProgressionSnapshot.grantedHappyStars`。 */
  private grantedHappyStars = 0
  private readonly unlockedFacilityIds = new Set<string>()
  private readonly claimedRewardIds = new Set<string>()
  private readonly badgeIds = new Set<string>()
  private freeBuildUnlocked = false

  constructor(private readonly config: ProgressionConfig = DEFAULT_PROGRESSION_CONFIG) {
    validateProgressionConfig(config)
    this.grantedHappyStars = config.newParkHappyStarGrant ?? 0
    config.initiallyUnlockedFacilityIds?.forEach((id) => this.unlockedFacilityIds.add(id))
    this.refreshUnlocks()
  }

  /** Grants an identified reward once. Returns false when the reward was already claimed. */
  claimReward(rewardId: string, reward: ProgressionReward): boolean {
    if (!rewardId.trim()) throw new Error('成长奖励 ID 不能为空')
    if (this.claimedRewardIds.has(rewardId)) return false
    this.validateReward(reward)
    this.claimedRewardIds.add(rewardId)
    this.happyStars += reward.happyStars ?? 0
    this.experience += reward.experience ?? 0
    this.refreshUnlocks()
    return true
  }

  /** 当前可花费的快乐星（累计获得 + 开园赠礼 − 已花费）。 */
  getAvailableHappyStars(): number {
    return this.happyStars + this.grantedHappyStars - this.spentHappyStars
  }

  /**
   * 花费快乐星。余额足够则扣减并返回 true；不足则不改变状态返回 false。
   * 仅增加 spentHappyStars，不回退累计获得——保持设施解锁与教程指标单调。
   */
  spendHappyStars(count: number): boolean {
    if (!Number.isInteger(count) || count <= 0) {
      throw new RangeError('花费快乐星数量必须是正整数')
    }
    if (this.getAvailableHappyStars() < count) return false
    this.spentHappyStars += count
    return true
  }

  /** 发放快乐星（可重复，用于每日/成就等来源）。累计单调递增。 */
  grantHappyStars(amount: number): void {
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new RangeError('发放快乐星数量必须是正整数')
    }
    this.happyStars += amount
    this.refreshUnlocks()
  }

  /** 发放徽章（去重、单调）。 */
  grantBadge(id: string): void {
    if (!id.trim()) throw new Error('徽章 ID 不能为空')
    this.badgeIds.add(id)
  }

  isFacilityUnlocked(facilityId: string): boolean {
    return this.unlockedFacilityIds.has(facilityId)
  }

  isFreeBuildUnlocked(): boolean {
    return this.freeBuildUnlocked
  }

  getParkLevel(): number {
    let level = 1
    for (let index = 1; index < this.config.levelExperienceThresholds.length; index += 1) {
      if (this.experience < this.config.levelExperienceThresholds[index]!) break
      level = index + 1
    }
    return level
  }

  getSnapshot(): ProgressionSnapshot {
    return {
      happyStars: this.happyStars,
      experience: this.experience,
      parkLevel: this.getParkLevel(),
      unlockedFacilityIds: [...this.unlockedFacilityIds],
      freeBuildUnlocked: this.freeBuildUnlocked,
      claimedRewardIds: [...this.claimedRewardIds],
      spentHappyStars: this.spentHappyStars,
      grantedHappyStars: this.grantedHappyStars,
      badgeIds: [...this.badgeIds],
    }
  }

  restore(snapshot: ProgressionSnapshot): void {
    this.validateSnapshot(snapshot)
    this.happyStars = snapshot.happyStars
    this.spentHappyStars = snapshot.spentHappyStars ?? 0
    // 老存档没有这个键，按 0 读——已有乐园不会因为这次改动凭空多出星星。
    this.grantedHappyStars = snapshot.grantedHappyStars ?? 0
    this.experience = snapshot.experience
    this.unlockedFacilityIds.clear()
    snapshot.unlockedFacilityIds.forEach((id) => this.unlockedFacilityIds.add(id))
    this.claimedRewardIds.clear()
    snapshot.claimedRewardIds.forEach((id) => this.claimedRewardIds.add(id))
    this.badgeIds.clear()
    snapshot.badgeIds?.forEach((id) => this.badgeIds.add(id))
    // Unlocks are monotonic and recalculated so older saves receive newly eligible content.
    this.freeBuildUnlocked = snapshot.freeBuildUnlocked
    this.refreshUnlocks()
  }

  serialize(): ProgressionSnapshot {
    return cloneSnapshot(this.getSnapshot())
  }

  private refreshUnlocks(): void {
    const level = this.getParkLevel()
    for (const rule of this.config.facilityUnlocks) {
      if (
        this.happyStars >= (rule.requiredHappyStars ?? 0) &&
        level >= (rule.requiredParkLevel ?? 1)
      ) {
        this.unlockedFacilityIds.add(rule.facilityId)
      }
    }
    if (
      this.happyStars >= this.config.freeBuildRequiredHappyStars &&
      level >= this.config.freeBuildRequiredParkLevel
    ) {
      this.freeBuildUnlocked = true
    }
  }

  private validateReward(reward: ProgressionReward): void {
    for (const amount of [reward.happyStars ?? 0, reward.experience ?? 0]) {
      if (!Number.isInteger(amount) || amount < 0) throw new RangeError('成长奖励必须是非负整数')
    }
  }

  private validateSnapshot(snapshot: ProgressionSnapshot): void {
    if (
      !Number.isInteger(snapshot.happyStars) ||
      snapshot.happyStars < 0 ||
      !Number.isInteger(snapshot.experience) ||
      snapshot.experience < 0 ||
      !Array.isArray(snapshot.unlockedFacilityIds) ||
      !Array.isArray(snapshot.claimedRewardIds)
    ) {
      throw new RangeError('成长存档无效')
    }
    if (
      snapshot.grantedHappyStars !== undefined &&
      (!Number.isInteger(snapshot.grantedHappyStars) || snapshot.grantedHappyStars < 0)
    ) {
      throw new RangeError('成长存档无效')
    }
    if (
      snapshot.spentHappyStars !== undefined &&
      (!Number.isInteger(snapshot.spentHappyStars) ||
        snapshot.spentHappyStars < 0 ||
        // 上限是「累计获得 + 开园赠礼」，不再只是累计获得：赠礼可以花，
        // 所以花掉的数量本来就可能超过靠成就赚到的数量。
        snapshot.spentHappyStars > snapshot.happyStars + (snapshot.grantedHappyStars ?? 0))
    ) {
      throw new RangeError('成长存档无效')
    }
    if (snapshot.badgeIds !== undefined && !Array.isArray(snapshot.badgeIds)) {
      throw new RangeError('成长存档无效')
    }
  }
}
