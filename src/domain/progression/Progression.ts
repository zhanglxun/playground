export interface ProgressionReward {
  happyStars?: number
  experience?: number
  badgeId?: string
}

export interface FacilityUnlockRule {
  facilityId: string
  requiredHappyStars?: number
  requiredParkLevel?: number
}

export interface ProgressionConfig {
  levelExperienceThresholds: readonly number[]
  facilityUnlocks: readonly FacilityUnlockRule[]
  freeBuildRequiredHappyStars: number
  /** 新乐园开园时赠送的可花费快乐星，见 `ProgressionSnapshot.grantedHappyStars`。 */
  newParkHappyStarGrant?: number
  freeBuildRequiredParkLevel: number
  initiallyUnlockedFacilityIds?: readonly string[]
}

export interface ProgressionSnapshot {
  happyStars: number
  experience: number
  parkLevel: number
  unlockedFacilityIds: string[]
  freeBuildUnlocked: boolean
  claimedRewardIds: string[]
  spentHappyStars?: number
  badgeIds?: string[]
  /**
   * 开园赠礼：只增加**可花余额**，不计入解锁门槛。
   *
   * 快乐星在本项目里身兼两职——既是货币，也是 `facilityUnlocks` 与
   * `freeBuildRequiredHappyStars` 的进度门槛。直接把初始 `happyStars` 调高会
   * 连带跳过星数那一半门槛（玩家一到 2 级摩天轮就开，4 级时跳楼机/激流勇进/
   * 滑翔伞一起开），所以赠礼单独记一笔。
   *
   * 可选字段，老存档缺失时按 0 读——已有乐园不会凭空多出星星。
   */
  grantedHappyStars?: number
}

export const DEFAULT_PROGRESSION_CONFIG: ProgressionConfig = {
  levelExperienceThresholds: [0, 100, 250, 500, 900],
  initiallyUnlockedFacilityIds: [
    'carousel',
    'bench',
    'ice-cream-shop',
    'toilet',
    'trash-bin',
    'oasis-rest-stop',
    'clock-tower',
    'cottage-cluster',
  ],
  facilityUnlocks: [
    { facilityId: 'ferris-wheel', requiredHappyStars: 3, requiredParkLevel: 2 },
    { facilityId: 'roller-coaster', requiredHappyStars: 6, requiredParkLevel: 3 },
    { facilityId: 'drop-tower', requiredHappyStars: 8, requiredParkLevel: 4 },
    { facilityId: 'water-ride', requiredHappyStars: 10, requiredParkLevel: 4 },
    { facilityId: 'paragliding', requiredHappyStars: 10, requiredParkLevel: 4 },
    { facilityId: 'observation-tower', requiredHappyStars: 12, requiredParkLevel: 5 },
    { facilityId: 'hot-air-balloon', requiredHappyStars: 12, requiredParkLevel: 5 },
    { facilityId: 'glacier-helicopter', requiredHappyStars: 14, requiredParkLevel: 5 },
    { facilityId: 'biplane-runway', requiredHappyStars: 16, requiredParkLevel: 5 },
  ],
  freeBuildRequiredHappyStars: 10,
  // 新乐园开局就能施展几次天气/时间魔法，而不必先攒星。
  newParkHappyStarGrant: 10,
  freeBuildRequiredParkLevel: 5,
}

export function validateProgressionConfig(config: ProgressionConfig): void {
  if (
    config.levelExperienceThresholds.length === 0 ||
    config.levelExperienceThresholds[0] !== 0 ||
    config.levelExperienceThresholds.some(
      (threshold, index) =>
        !Number.isInteger(threshold) ||
        threshold < 0 ||
        (index > 0 && threshold <= config.levelExperienceThresholds[index - 1]!),
    )
  ) {
    throw new RangeError('公园等级经验门槛必须从 0 开始并严格递增')
  }
  if (
    !Number.isInteger(config.freeBuildRequiredHappyStars) ||
    config.freeBuildRequiredHappyStars < 0 ||
    !Number.isInteger(config.freeBuildRequiredParkLevel) ||
    config.freeBuildRequiredParkLevel < 1
  ) {
    throw new RangeError('自由建造模式解锁门槛无效')
  }
  const ids = new Set<string>()
  for (const rule of config.facilityUnlocks) {
    if (!rule.facilityId || ids.has(rule.facilityId)) throw new Error('设施解锁规则 ID 必须唯一')
    ids.add(rule.facilityId)
    if (
      (rule.requiredHappyStars !== undefined &&
        (!Number.isInteger(rule.requiredHappyStars) || rule.requiredHappyStars < 0)) ||
      (rule.requiredParkLevel !== undefined &&
        (!Number.isInteger(rule.requiredParkLevel) || rule.requiredParkLevel < 1))
    ) {
      throw new RangeError('设施解锁门槛无效')
    }
  }
}
