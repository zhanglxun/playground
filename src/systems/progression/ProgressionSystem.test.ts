import { describe, expect, it } from 'vitest'

import type { ProgressionConfig } from '../../domain/progression/Progression'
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
