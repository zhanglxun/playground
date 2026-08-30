import { describe, expect, it } from 'vitest'

import { DAY_PHASES, computePhaseWeights, computeSunDirection, describeTimeOfDay } from './dayCycle'
import type { PhaseWeights } from './dayCycle'

/** Mirrors `WeatherSystem.computeDaylight`. */
function daylightAt(hour: number): number {
  return Math.min(1, Math.max(0, Math.sin(((hour - 5) / 14) * Math.PI)))
}

function weightsAt(hour: number): PhaseWeights {
  return computePhaseWeights(daylightAt(hour), hour / 24)
}

function directionAt(hour: number) {
  return computeSunDirection(daylightAt(hour), hour / 24)
}

function elevationDeg(hour: number): number {
  const { x, y, z } = directionAt(hour)
  return (Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI
}

function azimuthDeg(hour: number): number {
  const { x, z } = directionAt(hour)
  return ((Math.atan2(x, z) * 180) / Math.PI + 360) % 360
}

function dominant(weights: PhaseWeights): string {
  return DAY_PHASES.reduce((best, phase) => (weights[phase] > weights[best] ? phase : best))
}

describe('computePhaseWeights', () => {
  it('always sums to one across the whole day', () => {
    for (let hour = 0; hour < 24; hour += 0.25) {
      const weights = weightsAt(hour)
      const total = DAY_PHASES.reduce((sum, phase) => sum + weights[phase], 0)
      expect(total).toBeCloseTo(1, 6)
      for (const phase of DAY_PHASES) expect(weights[phase]).toBeGreaterThanOrEqual(0)
    }
  })

  it('separates dawn from dusk at equal daylight', () => {
    // The whole reason `WeatherState` carries `dayFraction`: 06:00 and 18:00
    // have identical `daylight`, so brightness alone cannot tell them apart.
    expect(daylightAt(6)).toBeCloseTo(daylightAt(18), 6)
    expect(dominant(weightsAt(6))).toBe('dawn')
    expect(dominant(weightsAt(18))).toBe('dusk')
  })

  it('is pure day at noon and pure night after sunset', () => {
    expect(weightsAt(12).day).toBe(1)
    expect(weightsAt(22).night).toBe(1)
    expect(weightsAt(2).night).toBe(1)
  })

  it('leaves no twilight tint at noon or in the small hours', () => {
    for (const hour of [11, 12, 13, 1, 3, 23]) {
      const weights = weightsAt(hour)
      expect(weights.dawn + weights.dusk).toBeCloseTo(0, 6)
    }
  })
})

describe('computeSunDirection', () => {
  it('returns unit vectors all day', () => {
    for (let hour = 0; hour < 24; hour += 0.25) {
      const { x, y, z } = directionAt(hour)
      expect(Math.hypot(x, y, z)).toBeCloseTo(1, 6)
    }
  })

  it('keeps the sun above the horizon so shadows never invert', () => {
    for (let hour = 0; hour < 24; hour += 0.25) {
      expect(directionAt(hour).y).toBeGreaterThan(0)
    }
  })

  it('rakes low at dusk and stands high at noon', () => {
    expect(elevationDeg(12)).toBeCloseTo(52.35, 1)
    expect(elevationDeg(18)).toBeLessThan(20)
    expect(elevationDeg(6)).toBeLessThan(20)
    // Night is moonlight, not a sun frozen on the horizon — a 10-degree moon
    // would drag absurdly long shadows across the whole park until sunrise.
    expect(elevationDeg(23)).toBeCloseTo(40, 1)
  })

  it('reproduces the previous fixed sun exactly at noon', () => {
    // Guards the promise that this change leaves the four accepted themes'
    // daytime look untouched: `SUN_OFFSET` was `(-35, 55, 24)`, and noon has to
    // land on that same direction or midday shading shifts everywhere.
    const length = Math.hypot(-35, 55, 24)
    const { x, y, z } = directionAt(12)
    expect(x).toBeCloseTo(-35 / length, 4)
    expect(y).toBeCloseTo(55 / length, 4)
    expect(z).toBeCloseTo(24 / length, 4)
  })

  it('sweeps east to west without a discontinuity at midnight', () => {
    let previous = azimuthDeg(0)
    for (let hour = 0.1; hour <= 24; hour += 0.1) {
      const current = azimuthDeg(hour)
      const step = Math.abs(((current - previous + 540) % 360) - 180)
      expect(step).toBeLessThan(3)
      previous = current
    }
  })
})

describe('degenerate inputs', () => {
  it('clamps out-of-range daylight and wraps out-of-range day fractions', () => {
    expect(computePhaseWeights(5, 0.5).day).toBe(1)
    expect(computePhaseWeights(-2, 0.5).night).toBe(1)
    // Day 3 at noon must behave exactly like day 0 at noon.
    expect(computeSunDirection(1, 3.5)).toEqual(computeSunDirection(1, 0.5))
    expect(computeSunDirection(1, -0.5)).toEqual(computeSunDirection(1, 0.5))
    expect(Number.isFinite(computeSunDirection(1, Number.NaN).x)).toBe(true)
  })
})

describe('describeTimeOfDay', () => {
  it('labels each band the way the HUD clock shows it', () => {
    const at = (hour: number) => describeTimeOfDay(hour / 24).label
    expect(at(5.5)).toBe('破晓')
    expect(at(7)).toBe('清晨')
    expect(at(9.5)).toBe('上午')
    expect(at(12)).toBe('正午')
    expect(at(15)).toBe('下午')
    expect(at(17.5)).toBe('黄昏')
    expect(at(18.5)).toBe('暮色')
    expect(at(21)).toBe('深夜')
    expect(at(3)).toBe('深夜')
  })

  it('lines its boundaries up with the lighting phases', () => {
    // The clock has to agree with what the player sees: the moment it reads
    // 黄昏, the warm dusk light must already be the dominant phase.
    const duskWeights = computePhaseWeights(daylightAt(17.5), 17.5 / 24)
    expect(dominant(duskWeights)).toBe('dusk')
    expect(describeTimeOfDay(17.5 / 24).label).toBe('黄昏')

    const nightWeights = computePhaseWeights(daylightAt(21), 21 / 24)
    expect(dominant(nightWeights)).toBe('night')
    expect(describeTimeOfDay(21 / 24).label).toBe('深夜')

    const dawnWeights = computePhaseWeights(daylightAt(5.5), 5.5 / 24)
    expect(dominant(dawnWeights)).toBe('dawn')
    expect(describeTimeOfDay(5.5 / 24).label).toBe('破晓')
  })

  it('reports a valid wall clock across the whole day, midnight included', () => {
    for (let hour = 0; hour < 24; hour += 0.05) {
      const { hour: h, minute } = describeTimeOfDay(hour / 24)
      expect(h).toBeGreaterThanOrEqual(0)
      expect(h).toBeLessThanOrEqual(23)
      expect(minute).toBeGreaterThanOrEqual(0)
      expect(minute).toBeLessThanOrEqual(59)
    }
    expect(describeTimeOfDay(0)).toEqual({ hour: 0, minute: 0, label: '深夜' })
    expect(describeTimeOfDay(1)).toEqual({ hour: 0, minute: 0, label: '深夜' })
    // Day 4 at 17:30 reads the same as day 0 at 17:30. `WeatherSystem` always
    // hands over an already-normalised fraction, so a multi-day value only ever
    // arrives through a caller mistake; wrapping it costs a float ulp, which can
    // land a minute low. Guard the label and the hour, not the exact minute.
    const laterDay = describeTimeOfDay(4 + 17.5 / 24)
    expect(laterDay.label).toBe('黄昏')
    expect(laterDay.hour).toBe(17)
    expect(Math.abs(laterDay.minute - 30)).toBeLessThanOrEqual(1)
  })
})
