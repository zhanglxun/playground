import { describe, expect, it } from 'vitest'
import { scenicWeather } from './scenicWeather'

describe('scenic atmosphere preferences', () => {
  it('supplies existing environment renderer states for all four conditions', () => {
    for (const weather of ['sunny', 'cloudy', 'rain', 'fog'] as const) {
      const state = scenicWeather(weather, 13)
      expect(state.baseWeather).toBe(weather)
      expect(state.previousWeather).toBe(weather)
      expect(state.daylight).toBeGreaterThan(0.9)
      expect(state.transitionProgress).toBe(1)
    }
  })
  it('night is actually dark and time wraps without NaNs', () => {
    expect(scenicWeather('sunny', 0).daylight).toBe(0)
    expect(scenicWeather('sunny', 24)).toEqual(scenicWeather('sunny', 0))
    expect(scenicWeather('sunny', NaN)).toEqual(scenicWeather('sunny', 13))
  })
})
