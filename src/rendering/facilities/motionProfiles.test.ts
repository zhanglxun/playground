import { describe, expect, it } from 'vitest'

import {
  DROP_TOWER_CYCLE_SECONDS,
  PARAGLIDING_CYCLE_SECONDS,
  HOT_AIR_BALLOON_CYCLE_SECONDS,
  OBSERVATION_TOWER_CYCLE_SECONDS,
  WATER_RIDE_CYCLE_SECONDS,
  dropTowerHeightFraction,
  hotAirBalloonDriftPose,
  paraglidingSoarPose,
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

describe('hotAirBalloonDriftPose', () => {
  // Matches the renderer's numbers for a 4x4 footprint at cellSize 2:
  // envelope size 8, so the footprint half-width is 4.
  const params = { restY: 0.75, cruiseY: 24, driftRadius: 8 }
  const halfWidth = 4

  it('starts and ends the cycle parked over the pad', () => {
    const start = hotAirBalloonDriftPose(0, params)
    const end = hotAirBalloonDriftPose(HOT_AIR_BALLOON_CYCLE_SECONDS * 0.99, params)
    for (const pose of [start, end]) {
      expect(pose.x).toBeCloseTo(0, 5)
      expect(pose.z).toBeCloseTo(0, 5)
      expect(pose.y).toBeCloseTo(params.restY, 5)
    }
  })

  it('climbs to cruise altitude and comes back down', () => {
    const midClimb = hotAirBalloonDriftPose(HOT_AIR_BALLOON_CYCLE_SECONDS * 0.17, params)
    const cruising = hotAirBalloonDriftPose(HOT_AIR_BALLOON_CYCLE_SECONDS * 0.76, params)
    const midDescent = hotAirBalloonDriftPose(HOT_AIR_BALLOON_CYCLE_SECONDS * 0.875, params)
    expect(midClimb.y).toBeGreaterThan(params.restY)
    expect(midClimb.y).toBeLessThan(params.cruiseY)
    expect(cruising.y).toBeCloseTo(params.cruiseY, 5)
    expect(midDescent.y).toBeLessThan(params.cruiseY)
    expect(midDescent.y).toBeGreaterThan(params.restY)
  })

  it('drifts back over the pad before descending, with no jump at either seam', () => {
    const driftStart = hotAirBalloonDriftPose(HOT_AIR_BALLOON_CYCLE_SECONDS * 0.28, params)
    const driftEnd = hotAirBalloonDriftPose(HOT_AIR_BALLOON_CYCLE_SECONDS * 0.7199, params)
    for (const pose of [driftStart, driftEnd]) {
      expect(Math.hypot(pose.x, pose.z)).toBeLessThan(0.05)
      expect(pose.y).toBeCloseTo(params.cruiseY, 1)
    }
  })

  it('wanders visibly outside the footprint at the peak of the drift', () => {
    let peak = 0
    for (let t = 0; t < HOT_AIR_BALLOON_CYCLE_SECONDS; t += 0.05) {
      const pose = hotAirBalloonDriftPose(t, params)
      peak = Math.max(peak, Math.hypot(pose.x, pose.z))
    }
    // Decision on record (M11 §9.3 ①): the drift may visually overhang the
    // footprint by 1.5~2x. Anything at or under the half-width would read as
    // the old tethered bob again.
    expect(peak).toBeGreaterThan(halfWidth)
    expect(peak).toBeLessThan(halfWidth * 2)
  })

  it('never dips below the ground or climbs past the cruise ripple', () => {
    const rippleAllowance = (params.cruiseY - params.restY) * 0.06
    for (let t = 0; t < HOT_AIR_BALLOON_CYCLE_SECONDS; t += 0.05) {
      const { y } = hotAirBalloonDriftPose(t, params)
      expect(y).toBeGreaterThanOrEqual(0)
      expect(y).toBeLessThanOrEqual(params.cruiseY + rippleAllowance)
    }
  })

  it('is periodic across cycle boundaries', () => {
    const first = hotAirBalloonDriftPose(HOT_AIR_BALLOON_CYCLE_SECONDS * 0.45, params)
    const second = hotAirBalloonDriftPose(HOT_AIR_BALLOON_CYCLE_SECONDS * 2.45, params)
    expect(second.x).toBeCloseTo(first.x, 5)
    expect(second.y).toBeCloseTo(first.y, 5)
    expect(second.z).toBeCloseTo(first.z, 5)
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

describe('paraglidingSoarPose', () => {
  const params = { radiusX: 8.64, radiusZ: 4.32, cruiseY: 13.8, riseY: 1.92 }
  const lap = (samples = 400) =>
    Array.from({ length: samples }, (_, index) =>
      paraglidingSoarPose((PARAGLIDING_CYCLE_SECONDS * index) / samples, params),
    )

  it('traces a figure-eight that uses its full declared depth', () => {
    // `radiusZ` is the true half-depth. Writing the Z term as sinθ·cosθ
    // instead of sin 2θ silently halves it and squashes the eight flat —
    // that was the first version's bug.
    const poses = lap()
    const maxZ = Math.max(...poses.map((pose) => pose.z))
    const maxX = Math.max(...poses.map((pose) => pose.x))
    expect(maxZ).toBeCloseTo(params.radiusZ, 1)
    expect(maxX).toBeCloseTo(params.radiusX, 1)
  })

  it('crosses its own path at the origin, twice per lap', () => {
    const poses = lap(2000)
    const crossings = poses.filter((pose) => Math.abs(pose.x) < 0.05 && Math.abs(pose.z) < 0.05)
    expect(crossings.length).toBeGreaterThan(1)
  })

  it('changes altitude through the lap instead of flying level', () => {
    const heights = lap().map((pose) => pose.y)
    expect(Math.max(...heights) - Math.min(...heights)).toBeCloseTo(params.riseY * 2, 1)
  })

  it('banks both ways and never pins at the limit', () => {
    // The failure this guards: an over-strong gain saturates the roll for
    // most of the lap, which reads as a wing stuck on its side rather than
    // one working its turns. Measured at 89% of the limit, 0% saturated.
    const banks = lap().map((pose) => pose.bankRadians)
    const peak = Math.max(...banks.map(Math.abs))
    expect(peak).toBeGreaterThan(0.2)
    expect(peak).toBeLessThan(0.35)
    expect(Math.min(...banks)).toBeLessThan(-0.2)
    expect(banks.some((bank) => Math.abs(bank) < 0.05)).toBe(true)
  })

  it('is deterministic and periodic', () => {
    const first = paraglidingSoarPose(3.7, params)
    expect(paraglidingSoarPose(3.7, params)).toEqual(first)
    const next = paraglidingSoarPose(3.7 + PARAGLIDING_CYCLE_SECONDS, params)
    expect(next.x).toBeCloseTo(first.x, 6)
    expect(next.y).toBeCloseTo(first.y, 6)
    expect(next.z).toBeCloseTo(first.z, 6)
  })
})
