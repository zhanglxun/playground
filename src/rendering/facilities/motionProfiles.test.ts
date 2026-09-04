import { describe, expect, it } from 'vitest'

import {
  DROP_TOWER_CYCLE_SECONDS,
  HELICOPTER_TOUR_CYCLE_SECONDS,
  PARAGLIDING_CYCLE_SECONDS,
  HOT_AIR_BALLOON_CYCLE_SECONDS,
  OBSERVATION_TOWER_CYCLE_SECONDS,
  WATER_RIDE_CYCLE_SECONDS,
  dropTowerHeightFraction,
  helicopterTourPose,
  hotAirBalloonDriftPose,
  runwayFlightPose,
  RUNWAY_FLIGHT_CYCLE_SECONDS,
  padTangentCircuit,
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
  const at = (phase: number) => helicopterTourPose(HELICOPTER_TOUR_CYCLE_SECONDS * phase, params)
  const lap = (samples = 600) =>
    Array.from({ length: samples }, (_, index) =>
      helicopterTourPose((HELICOPTER_TOUR_CYCLE_SECONDS * index) / samples, params),
    )

  it('rests on the pad at both ends of the cycle', () => {
    for (const phase of [0, 0.03, 0.98]) {
      const pose = at(phase)
      expect(pose.x).toBeCloseTo(0, 6)
      expect(pose.z).toBeCloseTo(0, 6)
      expect(pose.y).toBeCloseTo(params.restY, 6)
    }
  })

  it('takes off and lands vertically, never sliding off the pad', () => {
    // This is the entire reason `heli-tour` exists instead of reusing the
    // glider's figure-eight: a sightseeing machine that never touches its
    // own pad makes the pad meaningless. If a future refactor lets the climb
    // drift horizontally, this fails.
    for (const phase of [0.08, 0.12, 0.18, 0.21, 0.86, 0.9, 0.95]) {
      const pose = at(phase)
      expect(pose.x).toBeCloseTo(0, 6)
      expect(pose.z).toBeCloseTo(0, 6)
      expect(pose.bankRadians).toBeCloseTo(0, 6)
    }
  })

  it('climbs monotonically to cruise, then holds there before descending', () => {
    const climb = [0.07, 0.1, 0.14, 0.18, 0.215].map((phase) => at(phase).y)
    for (let index = 1; index < climb.length; index += 1) {
      expect(climb[index]!).toBeGreaterThan(climb[index - 1]!)
    }
    expect(at(0.8).y).toBeCloseTo(params.cruiseY, 6)
    const descent = [0.85, 0.89, 0.93, 0.955].map((phase) => at(phase).y)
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

  it('stitches the circuit onto the climb and the hover with no jump', () => {
    // The seams either side of the lap. A step in position, altitude or
    // heading here reads as the model teleporting once per cycle — the kind
    // of thing that is obvious in the gallery and invisible to unit tests
    // that only sample mid-phase.
    const seams: Array<[number, number]> = [
      [0.219, 0.221],
      [0.779, 0.781],
    ]
    for (const [before, after] of seams) {
      const a = at(before)
      const b = at(after)
      expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(0.35)
      expect(Math.abs(b.y - a.y)).toBeLessThan(0.05)
      expect(Math.abs(b.bankRadians - a.bankRadians)).toBeLessThan(0.05)
    }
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
    const next = helicopterTourPose(7.3 + HELICOPTER_TOUR_CYCLE_SECONDS, params)
    expect(next.x).toBeCloseTo(first.x, 6)
    expect(next.y).toBeCloseTo(first.y, 6)
    expect(next.z).toBeCloseTo(first.z, 6)
    expect(next.headingRadians).toBeCloseTo(first.headingRadians, 6)
  })
})

describe('runwayFlightPose', () => {
  const params = { runwayLength: 16, restY: 0.3, cruiseY: 26, radiusX: 20, radiusZ: 20 }
  const at = (phase: number) => runwayFlightPose(RUNWAY_FLIGHT_CYCLE_SECONDS * phase, params)
  const lap = (samples = 400) =>
    Array.from({ length: samples }, (_, index) =>
      runwayFlightPose((RUNWAY_FLIGHT_CYCLE_SECONDS * index) / samples, params),
    )
  const half = params.runwayLength / 2

  it('starts and finishes parked on the threshold facing down the runway', () => {
    // The cycle has to close exactly, or every lap begins with the aircraft
    // teleporting back to the start.
    for (const phase of [0, 0.02, 0.995]) {
      const pose = at(phase)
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
    const rollStart = at(0.06)
    const rollEnd = at(0.169)
    expect(rollStart.y).toBeCloseTo(params.restY, 6)
    expect(rollEnd.y).toBeCloseTo(params.restY, 6)
    expect(rollStart.z).toBeCloseTo(-half, 1)
    expect(rollEnd.z).toBeGreaterThan(0)
    expect(rollEnd.z).toBeLessThan(half)
    // And it is genuinely still over the strip when it leaves the ground.
    expect(at(0.18).z).toBeLessThan(half)
    expect(at(0.18).y).toBeGreaterThan(params.restY)
  })

  it('accelerates down the runway instead of sliding at constant speed', () => {
    const a = at(0.07).z - at(0.06).z
    const b = at(0.16).z - at(0.15).z
    expect(b).toBeGreaterThan(a * 2)
  })

  it('climbs out at a shallow angle instead of standing on its tail', () => {
    // The bug this pins: the climb run used to be a multiple of the runway,
    // so a world-scale tour climbing 26 units over a 7-unit run went up at
    // 74°. The angle is now fixed by `RUNWAY_CLIMB_TANGENT` whatever the
    // cruise height, so a taller tour simply climbs for longer.
    const start = at(0.171)
    const top = at(0.269)
    const rise = top.y - start.y
    const run = top.z - start.z
    expect(Math.atan2(rise, run)).toBeLessThan(0.6)
    expect(Math.atan2(rise, run)).toBeGreaterThan(0.4)
  })

  it('climbs to cruise and stays there through the circuit', () => {
    expect(at(0.22).y).toBeGreaterThan(params.restY)
    expect(at(0.22).y).toBeLessThan(params.cruiseY)
    for (const phase of [0.3, 0.45, 0.6]) {
      expect(at(phase).y).toBeCloseTo(params.cruiseY, 6)
    }
  })

  it('comes back down the reciprocal, not the way it took off', () => {
    // The half circuit exists precisely so the aircraft returns facing the
    // other way; landing back on the original heading would strand it at the
    // far end of the strip.
    const landing = at(0.85)
    expect(Math.cos(landing.headingRadians)).toBeCloseTo(-1, 5)
    expect(landing.y).toBeCloseTo(params.restY, 6)
  })

  it('touches down on the strip and rolls to a stop at the threshold', () => {
    // Sampled at the phase boundaries themselves: the roll-out decelerates,
    // so it covers a seventh of the strip in the first 5% of its time and a
    // mid-phase sample would say nothing useful about where it started.
    // Touches down a little past the far threshold rather than on the
    // numbers, then rolls all the way back to where it started.
    expect(at(0.8).z).toBeLessThan(half)
    expect(at(0.8).z).toBeGreaterThan(half * 0.5)
    expect(at(0.899).z).toBeCloseTo(-half, 1)
  })

  it('pivots on the spot at the end instead of drifting round', () => {
    const during = [0.91, 0.94, 0.97].map((phase) => at(phase))
    for (const pose of during) {
      expect(pose.x).toBeCloseTo(0, 6)
      expect(pose.z).toBeCloseTo(-half, 6)
      expect(pose.y).toBeCloseTo(params.restY, 6)
    }
    // And it actually turns through the pivot rather than snapping at the end.
    expect(Math.cos(during[0]!.headingRadians)).toBeLessThan(0)
    expect(Math.cos(during[2]!.headingRadians)).toBeGreaterThan(0.5)
  })

  it('never flies below the ground or above its cruise', () => {
    const heights = lap().map((pose) => pose.y)
    expect(Math.min(...heights)).toBeCloseTo(params.restY, 6)
    expect(Math.max(...heights)).toBeCloseTo(params.cruiseY, 6)
  })

  it('banks only while turning, and is level on both roll-outs', () => {
    const banks = lap().map((pose) => pose.bankRadians)
    expect(Math.max(...banks)).toBeGreaterThan(0.3)
    for (const phase of [0.1, 0.85, 0.94]) expect(at(phase).bankRadians).toBeCloseTo(0, 6)
  })

  it('leaves the strip far enough to read as touring, not circling the field', () => {
    const distances = lap().map((pose) => Math.hypot(pose.x, pose.z))
    expect(Math.max(...distances)).toBeGreaterThan(params.radiusX)
  })

  it('is deterministic and periodic', () => {
    const first = runwayFlightPose(9.1, params)
    expect(runwayFlightPose(9.1, params)).toEqual(first)
    const next = runwayFlightPose(9.1 + RUNWAY_FLIGHT_CYCLE_SECONDS, params)
    expect(next.x).toBeCloseTo(first.x, 6)
    expect(next.z).toBeCloseTo(first.z, 6)
  })
})
