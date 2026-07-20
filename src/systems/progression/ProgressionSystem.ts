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
})

export class ProgressionSystem {
  private happyStars = 0
  private experience = 0
  private readonly unlockedFacilityIds = new Set<string>()
  private readonly claimedRewardIds = new Set<string>()
  private freeBuildUnlocked = false

  constructor(private readonly config: ProgressionConfig = DEFAULT_PROGRESSION_CONFIG) {
    validateProgressionConfig(config)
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
    }
  }

  restore(snapshot: ProgressionSnapshot): void {
    this.validateSnapshot(snapshot)
    this.happyStars = snapshot.happyStars
    this.experience = snapshot.experience
    this.unlockedFacilityIds.clear()
    snapshot.unlockedFacilityIds.forEach((id) => this.unlockedFacilityIds.add(id))
    this.claimedRewardIds.clear()
    snapshot.claimedRewardIds.forEach((id) => this.claimedRewardIds.add(id))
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
  }
}
