import { describe, expect, it } from 'vitest'

import {
  assertContinuousLegs,
  buildFlightTimeline,
  ellipsePerimeter,
  measureArcLength,
} from './flightTiming'

describe('buildFlightTimeline', () => {
  it('derives the cycle from the distance flown and the speed flown at', () => {
    // The property the flying rides were missing. A fixed cycle means speed is
    // whatever the path happens to divide out to, so growing the loop silently
    // speeds the ride up.
    const short = buildFlightTimeline([{ length: 30 }], 5)
    const long = buildFlightTimeline([{ length: 120 }], 5)
    expect(short.cycleSeconds).toBeCloseTo(6, 9)
    expect(long.cycleSeconds).toBeCloseTo(24, 9)
  })

  it('spends time on each leg in proportion to its length, not to a guess', () => {
    const timeline = buildFlightTimeline([{ length: 10 }, { length: 30 }, { length: 20 }], 2)
    expect(timeline.legSeconds).toEqual([5, 15, 10])
    expect(timeline.cycleSeconds).toBeCloseTo(30, 9)
  })

  it('holds cost their stated seconds and cover no ground', () => {
    const timeline = buildFlightTimeline(
      [
        { length: 0, holdSeconds: 3 },
        { length: 10, entrySpeed: 0, exitSpeed: 0.5 },
        { length: 10, entrySpeed: 0.5, exitSpeed: 0 },
      ],
      4,
    )
    expect(timeline.legSeconds[0]).toBe(3)
    expect(timeline.at(1.5)).toEqual({ index: 0, progress: 0.5, speedFraction: 0 })
  })

  it('accelerates at a constant rate across a leg, in time not in distance', () => {
    // A leg from a standstill to cruise covers a quarter of its length in half
    // its time — the signature of constant acceleration, and what makes a
    // take-off roll read as a take-off roll.
    const timeline = buildFlightTimeline(
      [
        { length: 40, entrySpeed: 0, exitSpeed: 1 },
        { length: 40, entrySpeed: 1, exitSpeed: 0 },
      ],
      4,
    )
    expect(timeline.legSeconds).toEqual([20, 20])
    const halfway = timeline.at(10)
    expect(halfway.progress).toBeCloseTo(0.25, 9)
    expect(halfway.speedFraction).toBeCloseTo(0.5, 9)
    const rotate = timeline.at(20 - 1e-9)
    expect(rotate.progress).toBeCloseTo(1, 6)
    expect(rotate.speedFraction).toBeCloseTo(1, 6)
  })

  it('reports where on the whole path it is, for one-curve profiles', () => {
    const timeline = buildFlightTimeline([{ length: 25 }, { length: 75 }], 5)
    expect(timeline.totalLength).toBe(100)
    expect(timeline.arcProgressAt(0)).toBeCloseTo(0, 9)
    expect(timeline.arcProgressAt(5)).toBeCloseTo(0.25, 9)
    expect(timeline.arcProgressAt(10)).toBeCloseTo(0.5, 9)

    // A hold sits still at the boundary it starts on rather than creeping.
    const parked = buildFlightTimeline(
      [
        { length: 0, holdSeconds: 4 },
        { length: 50, entrySpeed: 0, exitSpeed: 1 },
        { length: 50, entrySpeed: 1, exitSpeed: 0 },
      ],
      5,
    )
    expect(parked.arcProgressAt(0)).toBe(0)
    expect(parked.arcProgressAt(3)).toBe(0)
  })

  it('wraps, so a ride that has been running for an hour is mid-cycle', () => {
    const timeline = buildFlightTimeline([{ length: 20 }, { length: 20 }], 4)
    expect(timeline.at(3)).toEqual(timeline.at(3 + timeline.cycleSeconds * 7))
    expect(timeline.at(-2).index).toBe(1)
  })

  it('rejects a table whose speed jumps at a seam', () => {
    // The bug class this module exists to make unrepresentable. Every flight
    // profile in the park used to end one stage at a standstill and begin the
    // next at full speed, because nothing ever compared the two numbers.
    expect(() => buildFlightTimeline([{ length: 10, exitSpeed: 0.2 }, { length: 10 }], 3)).toThrow(
      /不连续/,
    )
  })

  it('rejects a seam that only breaks on the wrap back to the first leg', () => {
    // Easy to miss by eye, and it shows up as the ride lurching once per lap.
    expect(() =>
      buildFlightTimeline(
        [
          { length: 10, entrySpeed: 0.5, exitSpeed: 1 },
          { length: 10, entrySpeed: 1, exitSpeed: 1 },
        ],
        3,
      ),
    ).toThrow(/不连续/)
  })

  it('rejects a moving leg that is stationary at both ends', () => {
    // It would take forever, literally: mean speed zero over a positive
    // distance. The fix is to split it into an accelerating and a
    // decelerating half, which is what the helicopter's climb does.
    expect(() => buildFlightTimeline([{ length: 10, entrySpeed: 0, exitSpeed: 0 }], 3)).toThrow(
      /拆成/,
    )
  })

  it('rejects a hold with no duration and a negative length', () => {
    expect(() => assertContinuousLegs([{ length: 0 }])).toThrow(/holdSeconds/)
    expect(() => assertContinuousLegs([{ length: -1 }])).toThrow(/不能为负/)
    expect(() => assertContinuousLegs([])).toThrow(/不能为空/)
  })

  it('rejects a non-positive cruise speed instead of dividing by zero', () => {
    expect(() => buildFlightTimeline([{ length: 10 }], 0)).toThrow(/巡航速度/)
  })
})

describe('measureArcLength', () => {
  it('measures a straight line exactly', () => {
    const map = measureArcLength((u) => ({ x: 3 * u, y: 4 * u, z: 0 }))
    expect(map.totalLength).toBeCloseTo(5, 6)
    expect(map.uAt(0.5)).toBeCloseTo(0.5, 6)
  })

  it('measures a circle to better than a thousandth', () => {
    const map = measureArcLength((u) => ({
      x: Math.cos(u * Math.PI * 2) * 10,
      y: 0,
      z: Math.sin(u * Math.PI * 2) * 10,
    }))
    expect(map.totalLength).toBeCloseTo(Math.PI * 20, 2)
  })

  it('turns a curve swept unevenly into one swept at a steady pace', () => {
    // The balloon's case in miniature. `u²` crawls at the start and sprints at
    // the end; after mapping by arc length, equal steps of progress cover
    // equal distances.
    const curve = (u: number) => ({ x: u * u * 100, y: 0, z: 0 })
    const map = measureArcLength(curve)
    const steps = Array.from({ length: 10 }, (_, index) => curve(map.uAt(index / 10)).x)
    const gaps = steps.slice(1).map((x, index) => x - steps[index]!)
    for (const gap of gaps) expect(gap).toBeCloseTo(10, 1)
  })

  it('clamps out-of-range progress instead of running off the table', () => {
    const map = measureArcLength((u) => ({ x: u * 10, y: 0, z: 0 }))
    expect(map.uAt(-1)).toBe(0)
    expect(map.uAt(2)).toBeCloseTo(1, 6)
  })

  it('survives a degenerate curve that never moves', () => {
    const map = measureArcLength(() => ({ x: 1, y: 2, z: 3 }))
    expect(map.totalLength).toBe(0)
    expect(map.uAt(0.5)).toBe(0)
  })
})

describe('ellipsePerimeter', () => {
  it('reduces to a circle’s circumference when the radii match', () => {
    expect(ellipsePerimeter(7, 7)).toBeCloseTo(2 * Math.PI * 7, 9)
  })

  it('agrees with a sampled measurement of the same ellipse', () => {
    const sampled = measureArcLength(
      (u) => ({ x: Math.cos(u * Math.PI * 2) * 12, y: 0, z: Math.sin(u * Math.PI * 2) * 4 }),
      4096,
    ).totalLength
    expect(ellipsePerimeter(12, 4)).toBeCloseTo(sampled, 3)
  })

  it('is zero for a degenerate ellipse rather than NaN', () => {
    expect(ellipsePerimeter(0, 0)).toBe(0)
  })
})
