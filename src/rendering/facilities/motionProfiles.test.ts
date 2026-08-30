import { describe, expect, it } from 'vitest'

import {
  DROP_TOWER_CYCLE_SECONDS,
  HOT_AIR_BALLOON_CYCLE_SECONDS,
  OBSERVATION_TOWER_CYCLE_SECONDS,
  WATER_RIDE_CYCLE_SECONDS,
  dropTowerHeightFraction,
  hotAirBalloonHeightFraction,
  observationTowerHeightFraction,
  waterRideBoatPose,
} from './motionProfiles'

describe('dropTowerHeightFraction', () => {
  it('starts at the bottom of a fresh cycle', () => {
    expect(dropTowerHeightFraction(0)).toBeCloseTo(0, 5)
  })

  it('climbs to the top and holds before dropping', () => {
    const climbing = dropTowerHeightFraction(DROP_TOWER_CYCLE_SECONDS * 0.2)
    const atTop = dropTowerHeightFraction(DROP_TOWER_CYCLE_SECONDS * 0.45)
    expect(climbing).toBeGreaterThan(0)
    expect(climbing).toBeLessThan(1)
    expect(atTop).toBeCloseTo(1, 2)
  })

  it('falls back near the bottom during the drop phase and holds there', () => {
    const justDropped = dropTowerHeightFraction(DROP_TOWER_CYCLE_SECONDS * 0.68)
    const holding = dropTowerHeightFraction(DROP_TOWER_CYCLE_SECONDS * 0.9)
    expect(justDropped).toBeLessThan(0.3)
    expect(holding).toBeCloseTo(0, 2)
  })

  it('is periodic across cycle boundaries', () => {
    const first = dropTowerHeightFraction(DROP_TOWER_CYCLE_SECONDS * 0.2)
    const second = dropTowerHeightFraction(DROP_TOWER_CYCLE_SECONDS * 1.2)
    expect(second).toBeCloseTo(first, 5)
  })

  it('never leaves the 0..1 range', () => {
    for (let t = 0; t < DROP_TOWER_CYCLE_SECONDS; t += 0.13) {
      const value = dropTowerHeightFraction(t)
      expect(value).toBeGreaterThanOrEqual(-0.001)
      expect(value).toBeLessThanOrEqual(1.001)
    }
  })
})

describe('observationTowerHeightFraction', () => {
  it('rises and falls smoothly without the drop tower snap', () => {
    const start = observationTowerHeightFraction(0)
    const midClimb = observationTowerHeightFraction(OBSERVATION_TOWER_CYCLE_SECONDS * 0.2)
    const atTop = observationTowerHeightFraction(OBSERVATION_TOWER_CYCLE_SECONDS * 0.5)
    const midDescend = observationTowerHeightFraction(OBSERVATION_TOWER_CYCLE_SECONDS * 0.8)
    expect(start).toBeCloseTo(0, 2)
    expect(midClimb).toBeGreaterThan(start)
    expect(midClimb).toBeLessThan(atTop)
    expect(atTop).toBeCloseTo(1, 2)
    expect(midDescend).toBeLessThan(atTop)
  })

  it('is periodic across cycle boundaries', () => {
    const first = observationTowerHeightFraction(OBSERVATION_TOWER_CYCLE_SECONDS * 0.3)
    const second = observationTowerHeightFraction(OBSERVATION_TOWER_CYCLE_SECONDS * 2.3)
    expect(second).toBeCloseTo(first, 5)
  })
})

describe('hotAirBalloonHeightFraction', () => {
  it('climbs to (roughly) full altitude before the hold-and-sway phase', () => {
    const start = hotAirBalloonHeightFraction(0)
    const midClimb = hotAirBalloonHeightFraction(HOT_AIR_BALLOON_CYCLE_SECONDS * 0.15)
    const atTop = hotAirBalloonHeightFraction(HOT_AIR_BALLOON_CYCLE_SECONDS * 0.35)
    expect(start).toBeCloseTo(0, 2)
    expect(midClimb).toBeGreaterThan(start)
    expect(midClimb).toBeLessThan(atTop)
    expect(atTop).toBeCloseTo(1, 1)
  })

  it('sways around the top instead of holding perfectly still, unlike the observation tower', () => {
    const heights = new Set<number>()
    for (
      let t = HOT_AIR_BALLOON_CYCLE_SECONDS * 0.4;
      t < HOT_AIR_BALLOON_CYCLE_SECONDS * 0.7;
      t += 0.05
    ) {
      heights.add(Number(hotAirBalloonHeightFraction(t).toFixed(4)))
    }
    expect(heights.size).toBeGreaterThan(1)
    for (const height of heights) expect(Math.abs(height - 1)).toBeLessThan(0.05)
  })

  it('descends and holds at the bottom', () => {
    const midDescend = hotAirBalloonHeightFraction(HOT_AIR_BALLOON_CYCLE_SECONDS * 0.85)
    const grounded = hotAirBalloonHeightFraction(HOT_AIR_BALLOON_CYCLE_SECONDS * 0.99)
    expect(midDescend).toBeLessThan(1)
    expect(midDescend).toBeGreaterThan(0)
    expect(grounded).toBeCloseTo(0, 2)
  })

  it('is periodic across cycle boundaries', () => {
    const first = hotAirBalloonHeightFraction(HOT_AIR_BALLOON_CYCLE_SECONDS * 0.3)
    const second = hotAirBalloonHeightFraction(HOT_AIR_BALLOON_CYCLE_SECONDS * 1.3)
    expect(second).toBeCloseTo(first, 5)
  })
})

describe('waterRideBoatPose', () => {
  const semiAxisX = 3
  const semiAxisZ = 2
  const baseY = 0.65

  it('keeps the boat within the elliptical pool bounds', () => {
    for (let t = 0; t < WATER_RIDE_CYCLE_SECONDS; t += 0.2) {
      const pose = waterRideBoatPose(t, semiAxisX, semiAxisZ, baseY)
      const normalized = (pose.x / semiAxisX) ** 2 + (pose.z / semiAxisZ) ** 2
      expect(normalized).toBeLessThanOrEqual(1.001)
    }
  })

  it('changes heading as it travels around the loop', () => {
    const early = waterRideBoatPose(0, semiAxisX, semiAxisZ, baseY)
    const later = waterRideBoatPose(WATER_RIDE_CYCLE_SECONDS * 0.25, semiAxisX, semiAxisZ, baseY)
    expect(later.headingRadians).not.toBeCloseTo(early.headingRadians, 2)
  })

  it('bobs the boat gently around the base height', () => {
    const heights = new Set<number>()
    for (let t = 0; t < WATER_RIDE_CYCLE_SECONDS; t += 0.3) {
      heights.add(Number(waterRideBoatPose(t, semiAxisX, semiAxisZ, baseY).y.toFixed(4)))
    }
    expect(heights.size).toBeGreaterThan(1)
    for (const y of heights) expect(Math.abs(y - baseY)).toBeLessThan(0.2)
  })

  it('is periodic across cycle boundaries', () => {
    const first = waterRideBoatPose(1.4, semiAxisX, semiAxisZ, baseY)
    const second = waterRideBoatPose(1.4 + WATER_RIDE_CYCLE_SECONDS, semiAxisX, semiAxisZ, baseY)
    expect(second.x).toBeCloseTo(first.x, 5)
    expect(second.z).toBeCloseTo(first.z, 5)
  })
})
