import { describe, expect, it } from 'vitest'

import type { ProgressionConfig } from '../../domain/progression/Progression'
import { DEFAULT_PROGRESSION_CONFIG } from '../../domain/progression/Progression'
import { ProgressionSystem } from './ProgressionSystem'

const config: ProgressionConfig = {
  levelExperienceThresholds: [0, 100, 250, 500],
  initiallyUnlockedFacilityIds: ['carousel'],
  facilityUnlocks: [
    { facilityId: 'ferris-wheel', requiredHappyStars: 3, requiredParkLevel: 2 },
    { facilityId: 'roller-coaster', requiredHappyStars: 6, requiredParkLevel: 3 },
  ],
  freeBuildRequiredHappyStars: 8,
  freeBuildRequiredParkLevel: 4,
}

describe('ProgressionSystem', () => {
  it('accumulates stars without spending them and requires every unlock threshold', () => {
    const system = new ProgressionSystem(config)
    system.claimReward('mission-1', { happyStars: 3 })
    expect(system.isFacilityUnlocked('ferris-wheel')).toBe(false)
    system.claimReward('mission-2', { experience: 100 })
    expect(system.getSnapshot()).toMatchObject({ happyStars: 3, experience: 100, parkLevel: 2 })
    expect(system.isFacilityUnlocked('ferris-wheel')).toBe(true)
    expect(system.getSnapshot().happyStars).toBe(3)
  })

  it('grants each identified reward exactly once', () => {
    const system = new ProgressionSystem(config)
    expect(system.claimReward('tutorial-7', { happyStars: 3, experience: 120 })).toBe(true)
    expect(system.claimReward('tutorial-7', { happyStars: 3, experience: 120 })).toBe(false)
    expect(system.getSnapshot()).toMatchObject({ happyStars: 3, experience: 120, parkLevel: 2 })
  })

  it('unlocks advanced facilities and free build mode cumulatively', () => {
    const system = new ProgressionSystem(config)
    system.claimReward('campaign-complete', { happyStars: 8, experience: 500 })
    expect(system.getSnapshot()).toMatchObject({
      parkLevel: 4,
      freeBuildUnlocked: true,
      unlockedFacilityIds: ['carousel', 'ferris-wheel', 'roller-coaster'],
    })
  })

  it('round-trips a serializable snapshot without replaying claimed rewards', () => {
    const original = new ProgressionSystem(config)
    original.claimReward('tutorial-7', { happyStars: 3, experience: 100 })
    const json = JSON.stringify(original.serialize())
    const restored = new ProgressionSystem(config)
    restored.restore(JSON.parse(json))
    expect(restored.getSnapshot()).toEqual(original.getSnapshot())
    expect(restored.claimReward('tutorial-7', { happyStars: 99, experience: 99 })).toBe(false)
  })

  it('keeps unlocks monotonic when restoring an older eligible save', () => {
    const system = new ProgressionSystem(config)
    system.restore({
      happyStars: 8,
      experience: 500,
      parkLevel: 1,
      unlockedFacilityIds: ['carousel'],
      freeBuildUnlocked: false,
      claimedRewardIds: [],
    })
    expect(system.isFacilityUnlocked('roller-coaster')).toBe(true)
    expect(system.isFreeBuildUnlocked()).toBe(true)
    expect(system.getParkLevel()).toBe(4)
  })

  it('rejects malformed rewards and snapshots', () => {
    const system = new ProgressionSystem(config)
    expect(() => system.claimReward('bad', { experience: -1 })).toThrow(RangeError)
    expect(() =>
      system.restore({
        happyStars: -1,
        experience: 0,
        parkLevel: 1,
        unlockedFacilityIds: [],
        freeBuildUnlocked: false,
        claimedRewardIds: [],
      }),
    ).toThrow(RangeError)
  })
})

describe('ProgressionSystem 可用余额与扣星', () => {
  /**
   * 余额逻辑本身用「不含开园赠礼」的配置来测，免得断言里到处混进赠礼的数字。
   * 赠礼行为单独在下面一组里验。
   */
  const noGrant = { ...DEFAULT_PROGRESSION_CONFIG, newParkHappyStarGrant: 0 }

  it('初始可用余额为 0', () => {
    const system = new ProgressionSystem(noGrant)
    expect(system.getAvailableHappyStars()).toBe(0)
  })

  it('花费后可用余额下降但累计获得不变', () => {
    const system = new ProgressionSystem(noGrant)
    system.claimReward('r1', { happyStars: 3 })
    expect(system.getAvailableHappyStars()).toBe(3)

    expect(system.spendHappyStars(1)).toBe(true)
    expect(system.getAvailableHappyStars()).toBe(2)
    // 累计获得（设施解锁/教程指标用）不受花费影响
    expect(system.getSnapshot().happyStars).toBe(3)
    expect(system.getSnapshot().spentHappyStars).toBe(1)
  })

  it('余额不足时拒绝扣减且不改变状态', () => {
    const system = new ProgressionSystem(noGrant)
    system.claimReward('r1', { happyStars: 1 })
    system.spendHappyStars(1)
    expect(system.getAvailableHappyStars()).toBe(0)
    expect(system.spendHappyStars(1)).toBe(false)
    expect(system.getAvailableHappyStars()).toBe(0)
  })

  it('花费金额必须为正整数', () => {
    const system = new ProgressionSystem(noGrant)
    system.claimReward('r1', { happyStars: 5 })
    expect(() => system.spendHappyStars(0)).toThrow(RangeError)
    expect(() => system.spendHappyStars(-1)).toThrow(RangeError)
    expect(() => system.spendHappyStars(1.5)).toThrow(RangeError)
  })

  it('花费后不会反锁已解锁设施', () => {
    const system = new ProgressionSystem(noGrant)
    // ferris-wheel 需 3 星 + 2 级；给足经验与星星
    system.claimReward('r1', { happyStars: 3, experience: 100 })
    expect(system.isFacilityUnlocked('ferris-wheel')).toBe(true)
    system.spendHappyStars(3)
    expect(system.isFacilityUnlocked('ferris-wheel')).toBe(true)
  })

  it('快照可携带并恢复 spentHappyStars；旧快照缺失时默认 0', () => {
    const system = new ProgressionSystem(noGrant)
    system.claimReward('r1', { happyStars: 4 })
    system.spendHappyStars(1)
    const snapshot = system.serialize()
    expect(snapshot.spentHappyStars).toBe(1)

    const restored = new ProgressionSystem(noGrant)
    restored.restore(snapshot)
    expect(restored.getAvailableHappyStars()).toBe(3)

    // 旧存档无 spentHappyStars 字段
    const legacy = new ProgressionSystem(noGrant)
    const { spentHappyStars, ...legacySnapshot } = snapshot
    void spentHappyStars
    legacy.restore(legacySnapshot as typeof snapshot)
    expect(legacy.getAvailableHappyStars()).toBe(4)
  })

  it('拒绝 spentHappyStars 大于 happyStars 的篡改/损坏存档', () => {
    const original = new ProgressionSystem(noGrant)
    original.claimReward('r1', { happyStars: 3 })
    const snapshot = original.serialize()
    const corrupted = { ...snapshot, spentHappyStars: snapshot.happyStars + 1 }

    const system = new ProgressionSystem(noGrant)
    expect(() => system.restore(corrupted)).toThrow(RangeError)
  })

  it('grantHappyStars 累加累计并提升可用余额', () => {
    const system = new ProgressionSystem(noGrant)
    system.grantHappyStars(2)
    expect(system.getSnapshot().happyStars).toBe(2)
    expect(system.getAvailableHappyStars()).toBe(2)
    system.grantHappyStars(3)
    expect(system.getAvailableHappyStars()).toBe(5)
  })

  it('grantHappyStars 金额必须为正整数', () => {
    const system = new ProgressionSystem(noGrant)
    expect(() => system.grantHappyStars(0)).toThrow(RangeError)
    expect(() => system.grantHappyStars(-1)).toThrow(RangeError)
    expect(() => system.grantHappyStars(1.5)).toThrow(RangeError)
  })

  it('grantBadge 去重累加并入快照', () => {
    const system = new ProgressionSystem(noGrant)
    system.grantBadge('b1')
    system.grantBadge('b1')
    system.grantBadge('b2')
    expect(system.getSnapshot().badgeIds).toEqual(['b1', 'b2'])
  })

  it('grantBadge 拒绝空 id', () => {
    const system = new ProgressionSystem(noGrant)
    expect(() => system.grantBadge('')).toThrow()
  })

  it('徽章可存档恢复；旧快照无 badgeIds 默认空', () => {
    const system = new ProgressionSystem(noGrant)
    system.grantBadge('b1')
    const snap = system.serialize()
    const restored = new ProgressionSystem(noGrant)
    restored.restore(snap)
    expect(restored.getSnapshot().badgeIds).toEqual(['b1'])

    const legacy = new ProgressionSystem(noGrant)
    const { badgeIds, ...legacySnap } = snap
    void badgeIds
    legacy.restore(legacySnap as typeof snap)
    expect(legacy.getSnapshot().badgeIds).toEqual([])
  })
})

describe('ProgressionSystem 开园赠礼', () => {
  it('新乐园开局就有 10 颗可花的星', () => {
    const system = new ProgressionSystem()
    expect(system.getAvailableHappyStars()).toBe(10)
  })

  it('赠礼只进余额，不推进任何解锁门槛', () => {
    // 这是整件事的关键：快乐星身兼货币与进度门槛两职。若把初始 happyStars
    // 直接调到 10，摩天轮（需 3 星）到 2 级就开、跳楼机/激流勇进/滑翔伞
    // （需 8~10 星）到 4 级一起开，星数那一半门槛等于作废。
    const system = new ProgressionSystem()
    expect(system.getSnapshot().happyStars).toBe(0)
    expect(system.isFacilityUnlocked('ferris-wheel')).toBe(false)
    expect(system.isFacilityUnlocked('water-ride')).toBe(false)
    expect(system.isFreeBuildUnlocked()).toBe(false)
  })

  it('赠礼可以花，花完余额归零', () => {
    const system = new ProgressionSystem()
    expect(system.spendHappyStars(10)).toBe(true)
    expect(system.getAvailableHappyStars()).toBe(0)
    expect(system.spendHappyStars(1)).toBe(false)
  })

  it('赠礼进存档并在读档后恢复', () => {
    const system = new ProgressionSystem()
    system.spendHappyStars(3)
    const snapshot = system.getSnapshot()
    expect(snapshot.grantedHappyStars).toBe(10)

    const restored = new ProgressionSystem()
    restored.restore(snapshot)
    expect(restored.getAvailableHappyStars()).toBe(7)
  })

  it('老存档缺这个键时按 0 读，已有乐园不会凭空多出星星', () => {
    const system = new ProgressionSystem()
    const legacy = { ...system.getSnapshot() }
    delete (legacy as { grantedHappyStars?: unknown }).grantedHappyStars

    const restored = new ProgressionSystem()
    restored.restore(legacy)
    expect(restored.getAvailableHappyStars()).toBe(0)
  })
})
