import { describe, expect, it } from 'vitest'

import {
  DROP_TOWER_CYCLE_SECONDS,
  HELICOPTER_CRUISE_SPEED,
  helicopterTourCycleSeconds,
  paraglidingCycleSeconds,
  hotAirBalloonCycleSeconds,
  OBSERVATION_TOWER_CYCLE_SECONDS,
  WATER_RIDE_CYCLE_SECONDS,
  dropTowerHeightFraction,
  helicopterTourPose,
  hotAirBalloonDriftPose,
  runwayFlightPose,
  runwayFlightCycleSeconds,
  padTangentCircuit,
  paraglidingSoarPose,
  observationTowerHeightFraction,
  waterRideBoatPose,
} from './motionProfiles'

/**
 * Speed samples over one cycle, in world units per second.
 *
 * The flying rides are re-timed by arc length now (see `flightTiming.ts`), so
 * "is this ride's motion smooth" is a question about its speed curve rather
 * than about where its stage boundaries sit — and the stage boundaries no
 * longer exist as constants to assert against anyway.
 */
function speedSamples(
  cycleSeconds: number,
  pose: (t: number) => { x: number; y: number; z: number },
  samples = 2000,
): number[] {
  const speeds: number[] = []
  let previous = pose(0)
  for (let index = 1; index <= samples; index += 1) {
    const current = pose((cycleSeconds * index) / samples)
    speeds.push(
      Math.hypot(current.x - previous.x, current.y - previous.y, current.z - previous.z) /
        (cycleSeconds / samples),
    )
    previous = current
  }
  return speeds
}

function peakSpeed(
  cycleSeconds: number,
  pose: (t: number) => { x: number; y: number; z: number },
): number {
  return Math.max(...speedSamples(cycleSeconds, pose))
}

/** Mean speed while actually moving, i.e. ignoring holds on the pad. */
function movingMeanSpeed(
  cycleSeconds: number,
  pose: (t: number) => { x: number; y: number; z: number },
): number {
  const moving = speedSamples(cycleSeconds, pose).filter((speed) => speed > 0.05)
  return moving.reduce((total, speed) => total + speed, 0) / moving.length
}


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
  const cycle = hotAirBalloonCycleSeconds(params)

  it('starts and ends the cycle parked over the pad', () => {
    expect(hotAirBalloonDriftPose(0, params)).toEqual({ x: 0, y: params.restY, z: 0 })
    // A hair before the wrap it is on final approach rather than already
    // down, so this is "close enough to touch the pad", not "identical".
    const end = hotAirBalloonDriftPose(cycle * 0.999, params)
    expect(Math.hypot(end.x, end.z, end.y - params.restY)).toBeLessThan(0.02)
  })

  it('climbs to cruise altitude and comes back down', () => {
    const heights = Array.from({ length: 200 }, (_, index) =>
      hotAirBalloonDriftPose((cycle * index) / 200, params),
    ).map((pose) => pose.y)
    const peak = Math.max(...heights)
    const peakIndex = heights.indexOf(peak)
    expect(peak).toBeGreaterThan(params.cruiseY - 0.01)
    // Somewhere on the way up and somewhere on the way down, and both times
    // between the two altitudes rather than at either of them.
    expect(heights.slice(0, peakIndex).some((y) => y > params.restY && y < peak)).toBe(true)
    expect(heights.slice(peakIndex).some((y) => y > params.restY && y < peak)).toBe(true)
    expect(heights[heights.length - 1]).toBeCloseTo(params.restY, 1)
  })

  it('still lifts off over its own pad before the wind takes it', () => {
    // The climb is no longer a separate vertical stage — the whole flight is
    // one curve. What keeps the take-off reading as a balloon rising off its
    // pad is that `balloonWindOffset`'s window holds the horizontal travel to
    // almost nothing while the envelope is still filling. Assert that, because
    // it is the property the staged version used to guarantee structurally.
    let firstHalfHeight = 0
    for (let t = 0; t < cycle; t += 0.05) {
      const pose = hotAirBalloonDriftPose(t, params)
      if (pose.y >= params.restY + (params.cruiseY - params.restY) * 0.5) {
        firstHalfHeight = Math.hypot(pose.x, pose.z)
        break
      }
    }
    expect(firstHalfHeight).toBeLessThan(halfWidth * 0.5)
  })

  it('wanders visibly outside the footprint at the peak of the drift', () => {
    let peak = 0
    for (let t = 0; t < cycle; t += 0.05) {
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
    for (let t = 0; t < cycle; t += 0.05) {
      const { y } = hotAirBalloonDriftPose(t, params)
      expect(y).toBeGreaterThanOrEqual(0)
      expect(y).toBeLessThanOrEqual(params.cruiseY + rippleAllowance)
    }
  })

  it('is periodic across cycle boundaries', () => {
    const first = hotAirBalloonDriftPose(cycle * 0.45, params)
    const second = hotAirBalloonDriftPose(cycle * 2.45, params)
    expect(second.x).toBeCloseTo(first.x, 5)
    expect(second.y).toBeCloseTo(first.y, 5)
    expect(second.z).toBeCloseTo(first.z, 5)
  })

  it('takes proportionally longer over a bigger tour instead of flying faster', () => {
    // The bug this whole redesign is about. The cycle used to be a constant
    // 26 seconds whatever the drift radius, so a world-scale tour — four times
    // the path — was simply flown four times as fast.
    const tour = { restY: 0.75, cruiseY: 26, driftRadius: 62.5 }
    const tourCycle = hotAirBalloonCycleSeconds(tour)
    expect(tourCycle).toBeGreaterThan(cycle * 2.5)
    expect(peakSpeed(tourCycle, (t) => hotAirBalloonDriftPose(t, tour))).toBeLessThan(
      peakSpeed(cycle, (t) => hotAirBalloonDriftPose(t, params)) * 1.2,
    )
  })

  it('drifts at a near-steady pace instead of lurching', () => {
    // `balloonWindOffset` sweeps more than seven times faster at the middle of
    // a pass than at its ends, so flying it at a constant rate of its own
    // parameter is what produced the lurch the player reported. The path is
    // measured and flown by arc length now.
    const tour = { restY: 0.75, cruiseY: 26, driftRadius: 62.5 }
    const tourCycle = hotAirBalloonCycleSeconds(tour)
    expect(peakSpeed(tourCycle, (t) => hotAirBalloonDriftPose(t, tour))).toBeLessThan(
      movingMeanSpeed(tourCycle, (t) => hotAirBalloonDriftPose(t, tour)) * 1.6,
    )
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
  const cycle = paraglidingCycleSeconds(params)
  const lap = (samples = 400) =>
    Array.from({ length: samples }, (_, index) =>
      paraglidingSoarPose((cycle * index) / samples, params),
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
    const next = paraglidingSoarPose(3.7 + cycle, params)
    expect(next.x).toBeCloseTo(first.x, 6)
    expect(next.y).toBeCloseTo(first.y, 6)
    expect(next.z).toBeCloseTo(first.z, 6)
  })

  it('flies a bigger eight for longer rather than faster', () => {
    // The glider never lands, so its whole cycle is one closed leg and the
    // only thing that can go wrong at world scale is the cycle staying put
    // while the eight grows. It used to be a flat 22 seconds.
    const tour = { radiusX: 22, radiusZ: 22, cruiseY: 26, riseY: 2.2 }
    expect(paraglidingCycleSeconds(tour)).toBeGreaterThan(cycle * 2)
    expect(peakSpeed(paraglidingCycleSeconds(tour), (t) => paraglidingSoarPose(t, tour))).toBeLessThan(
      peakSpeed(cycle, (t) => paraglidingSoarPose(t, params)) * 1.2,
    )
  })
})

describe('padTangentCircuit', () => {
  it('starts and finishes at the origin, facing +Z both times', () => {
    // The whole reason this helper exists. A circle centred on the origin
    // would start a radius away and flying sideways, snapping the model on
    // entry and again on exit.
    for (const theta of [0, Math.PI * 2]) {
      const point = padTangentCircuit(theta, 6, 4)
      expect(point.x).toBeCloseTo(0, 6)
      expect(point.z).toBeCloseTo(0, 6)
      expect(point.headingRadians).toBeCloseTo(0, 6)
    }
  })

  it('swings out to twice radiusX on one side only, and ±radiusZ on the other', () => {
    // Pins the asymmetry the params doc warns about: the ellipse is centred
    // at -radiusX so it can touch the origin, so the X excursion is doubled
    // and never positive. Anyone tuning these numbers needs this in writing.
    const points = Array.from({ length: 720 }, (_, index) =>
      padTangentCircuit((index / 720) * Math.PI * 2, 6, 4),
    )
    const xs = points.map((point) => point.x)
    const zs = points.map((point) => point.z)
    expect(Math.min(...xs)).toBeCloseTo(-12, 1)
    expect(Math.max(...xs)).toBeCloseTo(0, 1)
    expect(Math.max(...zs)).toBeCloseTo(4, 1)
    expect(Math.min(...zs)).toBeCloseTo(-4, 1)
  })

  it('keeps the heading tangent to the path all the way round', () => {
    // Compares the analytic heading against a finite difference. Guards the
    // class of bug that made the carousel horses run backwards: a heading
    // formula that is off by a constant phase still looks plausible in
    // isolation and only shows up as a model facing the wrong way.
    const step = 1e-4
    for (const theta of [0.3, 1.4, Math.PI, 4.2, 6.0]) {
      const here = padTangentCircuit(theta, 6, 4)
      const ahead = padTangentCircuit(theta + step, 6, 4)
      const measured = Math.atan2(ahead.x - here.x, ahead.z - here.z)
      expect(Math.cos(measured - here.headingRadians)).toBeCloseTo(1, 4)
    }
  })
})

describe('helicopterTourPose', () => {
  const params = { restY: 0.5, cruiseY: 9, radiusX: 5, radiusZ: 4, riseY: 1.5 }
  const cycle = helicopterTourCycleSeconds(params)
  const at = (phase: number) => helicopterTourPose(cycle * phase, params)
  const lap = (samples = 2000) =>
    Array.from({ length: samples + 1 }, (_, index) =>
      helicopterTourPose((cycle * index) / samples, params),
    )

  it('rests on the pad at both ends of the cycle', () => {
    for (const pose of [at(0), at(0.999)]) {
      expect(pose.x).toBeCloseTo(0, 6)
      expect(pose.z).toBeCloseTo(0, 6)
      expect(pose.y).toBeCloseTo(params.restY, 1)
    }
  })

  it('takes off and lands vertically, never sliding off the pad', () => {
    // This is the entire reason `heli-tour` exists instead of reusing the
    // glider's figure-eight: a sightseeing machine that never touches its own
    // pad makes the pad meaningless. Stated structurally rather than at fixed
    // phases — anything below cruise altitude is climbing or descending, and
    // all of that has to happen over the pad.
    const climbing = lap().filter((pose) => pose.y < params.cruiseY - 1e-6)
    expect(climbing.length).toBeGreaterThan(50)
    for (const pose of climbing) {
      expect(pose.x).toBeCloseTo(0, 6)
      expect(pose.z).toBeCloseTo(0, 6)
      expect(pose.bankRadians).toBeCloseTo(0, 6)
    }
  })

  it('climbs monotonically to cruise, then descends monotonically back', () => {
    const heights = lap().map((pose) => pose.y)
    const reachedCruise = heights.findIndex((y) => y >= params.cruiseY - 1e-6)
    const leftCruise = heights.length - 1 - [...heights].reverse().findIndex((y) => y >= params.cruiseY - 1e-6)
    // Ignore the pad hold at the front, where the height does not change.
    const climb = heights.slice(0, reachedCruise).filter((y) => y > params.restY)
    const descent = heights.slice(leftCruise + 1)
    expect(climb.length).toBeGreaterThan(20)
    expect(descent.length).toBeGreaterThan(20)
    for (let index = 1; index < climb.length; index += 1) {
      expect(climb[index]!).toBeGreaterThan(climb[index - 1]!)
    }
    for (let index = 1; index < descent.length; index += 1) {
      expect(descent[index]!).toBeLessThan(descent[index - 1]!)
    }
  })

  it('actually leaves the pad during the circuit', () => {
    // A tour that hovers in place is not a tour. Excursion is 2 × radiusX on
    // the X axis (see padTangentCircuit).
    const distances = lap().map((pose) => Math.hypot(pose.x, pose.z))
    expect(Math.max(...distances)).toBeCloseTo(params.radiusX * 2, 0)
  })

  it('never jumps in position, at any seam in the cycle', () => {
    // Replaces a pair of hand-placed seam probes. Sampling the whole cycle
    // catches a step wherever it is, including at seams a future edit adds —
    // and the old probes only worked because the phase constants they named
    // were hard-coded next door.
    const poses = lap()
    let biggest = 0
    for (let index = 1; index < poses.length; index += 1) {
      const a = poses[index - 1]!
      const b = poses[index]!
      biggest = Math.max(biggest, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z))
    }
    // One sample is cycle/2000 ≈ 30 ms of flight; anything beyond a few times
    // the distance covered in that is a teleport, not motion.
    expect(biggest).toBeLessThan(0.15)
  })

  it('banks into the circuit and is level again by the time it lands', () => {
    const banks = lap().map((pose) => pose.bankRadians)
    expect(Math.max(...banks)).toBeGreaterThan(0.15)
    // Never rolls the other way: the circuit only ever turns one direction.
    expect(Math.min(...banks)).toBeCloseTo(0, 6)
  })

  it('never dips below its resting height', () => {
    expect(Math.min(...lap().map((pose) => pose.y))).toBeCloseTo(params.restY, 6)
  })

  it('is deterministic and periodic', () => {
    const first = helicopterTourPose(7.3, params)
    expect(helicopterTourPose(7.3, params)).toEqual(first)
    const next = helicopterTourPose(7.3 + cycle, params)
    expect(next.x).toBeCloseTo(first.x, 6)
    expect(next.y).toBeCloseTo(first.y, 6)
    expect(next.z).toBeCloseTo(first.z, 6)
    expect(next.headingRadians).toBeCloseTo(first.headingRadians, 6)
  })

  it('holds one pace right round the circuit', () => {
    // The complaint this answers: on a world tour the machine used to stop
    // dead at every stage boundary and then jump back to full speed. Measured
    // over the circuit only — the climb and the descent change speed on
    // purpose, and averaging them in would hide a lurch in the lap itself.
    const tour = { restY: 0.14, cruiseY: 26, radiusX: 20, radiusZ: 20, riseY: 2.4 }
    const tourCycle = helicopterTourCycleSeconds(tour)
    const samples = 4000
    const lapSpeeds: number[] = []
    let previous = helicopterTourPose(0, tour)
    for (let index = 1; index <= samples; index += 1) {
      const pose = helicopterTourPose((tourCycle * index) / samples, tour)
      // On the circuit: out over the park rather than over the pad.
      if (Math.hypot(pose.x, pose.z) > 1 && Math.hypot(previous.x, previous.z) > 1) {
        lapSpeeds.push(
          Math.hypot(pose.x - previous.x, pose.y - previous.y, pose.z - previous.z) /
            (tourCycle / samples),
        )
      }
      previous = pose
    }
    // Two claims, and the second is the one the player feels. The lap never
    // exceeds cruise speed, and it changes so gradually between samples ~14 ms
    // apart that there is no step anywhere in it. It does *vary* — the machine
    // leaves and rejoins the pad below cruise on purpose — but it ramps.
    expect(Math.max(...lapSpeeds)).toBeLessThanOrEqual(HELICOPTER_CRUISE_SPEED * 1.02)
    const steps = lapSpeeds.slice(1).map((speed, index) => Math.abs(speed - lapSpeeds[index]!))
    expect(Math.max(...steps)).toBeLessThan(0.02)
  })

  it('settles onto its pad instead of dropping onto it', () => {
    // The descent used to mirror the climb, so the machine accelerated back to
    // 90% of cruise on the way down and covered the last quarter of its height
    // in under four seconds — a helicopter falling, not landing.
    const tour = { restY: 0.14, cruiseY: 26, radiusX: 20, radiusZ: 20, riseY: 2.4 }
    const tourCycle = helicopterTourCycleSeconds(tour)
    const samples = 4000
    let worstSink = 0
    let previous = helicopterTourPose(0, tour)
    for (let index = 1; index <= samples; index += 1) {
      const pose = helicopterTourPose((tourCycle * index) / samples, tour)
      worstSink = Math.max(worstSink, (previous.y - pose.y) / (tourCycle / samples))
      previous = pose
    }
    expect(worstSink).toBeLessThan(HELICOPTER_CRUISE_SPEED * 0.45)
  })

  it('takes proportionally longer over a bigger tour instead of flying faster', () => {
    const tour = { restY: 0.14, cruiseY: 26, radiusX: 20, radiusZ: 20, riseY: 2.4 }
    expect(helicopterTourCycleSeconds(tour)).toBeGreaterThan(cycle * 2.5)
    expect(peakSpeed(helicopterTourCycleSeconds(tour), (t) => helicopterTourPose(t, tour))).toBeLessThan(
      peakSpeed(cycle, (t) => helicopterTourPose(t, params)) * 1.2,
    )
  })
})

describe('runwayFlightPose', () => {
  const params = { runwayLength: 16, restY: 0.3, cruiseY: 26, radiusX: 20, radiusZ: 20 }
  const cycle = runwayFlightCycleSeconds(params)
  const at = (phase: number) => runwayFlightPose(cycle * phase, params)
  const lap = (samples = 2000) =>
    Array.from({ length: samples + 1 }, (_, index) =>
      runwayFlightPose((cycle * index) / samples, params),
    )
  const half = params.runwayLength / 2
  const airborne = (pose: { y: number }) => pose.y > params.restY + 1e-9

  it('starts and finishes parked on the threshold facing down the runway', () => {
    // The cycle has to close exactly, or every lap begins with the aircraft
    // teleporting back to the start.
    for (const pose of [at(0), at(0.999)]) {
      expect(pose.x).toBeCloseTo(0, 6)
      expect(pose.z).toBeCloseTo(-half, 6)
      expect(pose.y).toBeCloseTo(params.restY, 6)
      expect(Math.cos(pose.headingRadians)).toBeCloseTo(1, 5)
    }
  })

  it('rotates with runway still ahead of it, not at the very end', () => {
    // Holding the wheels down until the last metre and only then pitching up
    // reads as a car leaving a ramp. It should be climbing away *over* the
    // remaining tarmac.
    const poses = lap()
    const liftOff = poses.findIndex(airborne)
    expect(liftOff).toBeGreaterThan(0)
    const rotate = poses[liftOff]!
    expect(rotate.z).toBeGreaterThan(0)
    expect(rotate.z).toBeLessThan(half)
    // And the take-off roll before it really was a roll along the strip.
    expect(poses[liftOff - 1]!.y).toBeCloseTo(params.restY, 6)
  })

  it('accelerates down the runway instead of sliding at constant speed', () => {
    const poses = lap()
    const liftOff = poses.findIndex(airborne)
    const rollStart = poses.findIndex((pose, index) => index > 0 && pose.z > -half + 1e-9)
    const early = poses[rollStart + 4]!.z - poses[rollStart + 3]!.z
    const late = poses[liftOff - 2]!.z - poses[liftOff - 3]!.z
    expect(late).toBeGreaterThan(early * 2)
  })

  it('climbs out at a shallow angle instead of standing on its tail', () => {
    // The bug this pins: the climb run used to be a multiple of the runway,
    // so a world-scale tour climbing 26 units over a 7-unit run went up at
    // 74°. The angle is now fixed by `RUNWAY_CLIMB_TANGENT` whatever the
    // cruise height, so a taller tour simply climbs for longer.
    const poses = lap()
    const liftOff = poses.findIndex(airborne)
    const topOfClimb = poses.findIndex((pose) => pose.y >= params.cruiseY - 1e-6)
    const rise = poses[topOfClimb]!.y - poses[liftOff]!.y
    const run = poses[topOfClimb]!.z - poses[liftOff]!.z
    expect(Math.atan2(rise, run)).toBeLessThan(0.6)
    expect(Math.atan2(rise, run)).toBeGreaterThan(0.4)
  })

  it('climbs to cruise and stays there through the circuit', () => {
    const heights = lap().map((pose) => pose.y)
    const atCruise = heights.filter((y) => Math.abs(y - params.cruiseY) < 1e-6)
    // The whole circuit is flown level, and it is the longest leg of the lap.
    expect(atCruise.length).toBeGreaterThan(heights.length * 0.2)
  })

  it('comes back down the reciprocal, not the way it took off', () => {
    // The half circuit exists precisely so the aircraft returns facing the
    // other way; landing back on the original heading would strand it at the
    // far end of the strip.
    const poses = lap()
    const lastAirborne = poses.length - 1 - [...poses].reverse().findIndex(airborne)
    const rollOut = poses[lastAirborne + 2]!
    expect(Math.cos(rollOut.headingRadians)).toBeCloseTo(-1, 5)
    expect(rollOut.y).toBeCloseTo(params.restY, 6)
  })

  it('touches down on the strip and rolls to a stop at the threshold', () => {
    // Touches down a little past the far threshold rather than on the numbers,
    // then rolls all the way back to where it started.
    const poses = lap()
    const touchdown = poses[poses.length - [...poses].reverse().findIndex(airborne)]!
    expect(touchdown.z).toBeLessThan(half)
    expect(touchdown.z).toBeGreaterThan(half * 0.5)
    expect(at(0.999).z).toBeCloseTo(-half, 3)
  })

  it('pivots on the spot at the end instead of drifting round', () => {
    const poses = lap()
    const lastAirborne = poses.length - 1 - [...poses].reverse().findIndex(airborne)
    const pivoting = poses
      .slice(lastAirborne)
      .filter((pose) => Math.abs(pose.z + half) < 1e-6 && Math.cos(pose.headingRadians) < 0.999)
    expect(pivoting.length).toBeGreaterThan(10)
    for (const pose of pivoting) {
      expect(pose.x).toBeCloseTo(0, 6)
      expect(pose.y).toBeCloseTo(params.restY, 6)
    }
    // And it actually sweeps through the turn rather than snapping at the end.
    expect(Math.cos(pivoting[0]!.headingRadians)).toBeLessThan(0)
    expect(Math.cos(pivoting[pivoting.length - 1]!.headingRadians)).toBeGreaterThan(0.5)
  })

  it('never flies below the ground or above its cruise', () => {
    const heights = lap().map((pose) => pose.y)
    expect(Math.min(...heights)).toBeCloseTo(params.restY, 6)
    expect(Math.max(...heights)).toBeCloseTo(params.cruiseY, 6)
  })

  it('banks only while turning, and is level on both roll-outs', () => {
    const poses = lap()
    expect(Math.max(...poses.map((pose) => pose.bankRadians))).toBeGreaterThan(0.3)
    for (const pose of poses.filter((candidate) => !airborne(candidate))) {
      expect(pose.bankRadians).toBeCloseTo(0, 6)
    }
  })

  it('leaves the strip far enough to read as touring, not circling the field', () => {
    const distances = lap().map((pose) => Math.hypot(pose.x, pose.z))
    expect(Math.max(...distances)).toBeGreaterThan(params.radiusX)
  })

  it('is deterministic and periodic', () => {
    const first = runwayFlightPose(9.1, params)
    expect(runwayFlightPose(9.1, params)).toEqual(first)
    const next = runwayFlightPose(9.1 + cycle, params)
    expect(next.x).toBeCloseTo(first.x, 6)
    expect(next.z).toBeCloseTo(first.z, 6)
  })

  it('holds one speed from rotation right round the circuit', () => {
    // The reported bug, and the sharpest measurement of it. Timing the legs by
    // hand-picked phase fractions gave the approach 14% of the cycle for 78
    // units of path and the circuit 39% for 94 — so the aeroplane flew final
    // at twice its cruising speed, having stopped dead at the seam between
    // them. Timing by arc length makes climb and circuit the same pace by
    // construction, whatever the tour scale. (The approach is deliberately
    // slower; that is the next test.)
    const speeds: number[] = []
    const samples = 4000
    let previous = runwayFlightPose(0, params)
    for (let index = 1; index <= samples; index += 1) {
      const pose = runwayFlightPose((cycle * index) / samples, params)
      // Climbing or level at cruise, i.e. everything from rotation to the top
      // of the descent. The ground legs and the approach change speed on
      // purpose and would hide a lurch here if averaged in.
      const climbingOrLevel = (candidate: { x: number; y: number }) =>
        airborne(candidate) && candidate.x === 0 && candidate.y <= params.cruiseY
      if (
        (climbingOrLevel(pose) || Math.abs(pose.y - params.cruiseY) < 1e-6) &&
        (climbingOrLevel(previous) || Math.abs(previous.y - params.cruiseY) < 1e-6)
      ) {
        speeds.push(
          Math.hypot(pose.x - previous.x, pose.y - previous.y, pose.z - previous.z) /
            (cycle / samples),
        )
      }
      previous = pose
    }
    const mean = speeds.reduce((total, speed) => total + speed, 0) / speeds.length
    expect(speeds.length).toBeGreaterThan(500)
    expect(Math.min(...speeds) / mean).toBeGreaterThan(0.9)
    expect(Math.max(...speeds) / mean).toBeLessThan(1.1)
  })

  it('bleeds the speed off down the approach rather than at the wheels', () => {
    // Flying final at cruise speed and only braking once the wheels were down
    // read as an aeroplane in a hurry to get home. It should be slowest over
    // the threshold — which also makes the descent to the runway gentler,
    // because the sink rate is a component of the approach speed.
    const poses = lap(4000)
    const speeds = poses
      .slice(1)
      .map((pose, index) =>
        Math.hypot(
          pose.x - poses[index]!.x,
          pose.y - poses[index]!.y,
          pose.z - poses[index]!.z,
        ),
      )
    const lastAirborne = poses.length - 1 - [...poses].reverse().findIndex(airborne)
    const overTheThreshold = speeds[lastAirborne - 2]!
    const cruising = Math.max(...speeds.slice(0, lastAirborne - 200))
    expect(overTheThreshold).toBeLessThan(cruising * 0.7)
  })

  it('flies a bigger circuit for longer instead of faster', () => {
    const local = { ...params, cruiseY: 6.1, radiusX: 3.96, radiusZ: 4.32 }
    expect(cycle).toBeGreaterThan(runwayFlightCycleSeconds(local) * 2)
    expect(peakSpeed(cycle, (t) => runwayFlightPose(t, params))).toBeLessThan(
      peakSpeed(runwayFlightCycleSeconds(local), (t) => runwayFlightPose(t, local)) * 1.2,
    )
  })
})
