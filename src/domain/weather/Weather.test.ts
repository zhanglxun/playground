import { describe, expect, it } from 'vitest'
import { computeWeatherIntensity, type WeatherState } from './Weather'

function makeState(overrides: Partial<WeatherState>): WeatherState {
  return {
    baseWeather: 'sunny',
    previousWeather: 'sunny',
    transitionProgress: 1,
    windLevel: 'calm',
    season: 'spring',
    daylight: 1,
    dayFraction: 0.5,
    clockDayFraction: 0.5,
    pinnedTimeOfDay: null,
    rainbowActive: false,
    rainbowRemainingSeconds: 0,
    ...overrides,
  }
}

describe('computeWeatherIntensity', () => {
  it('returns transitionProgress when the target weather is the current one', () => {
    const state = makeState({
      baseWeather: 'rain',
      previousWeather: 'sunny',
      transitionProgress: 0.4,
    })
    expect(computeWeatherIntensity(state, 'rain')).toBeCloseTo(0.4)
  })

  it('returns the fade-out complement when the target weather is the previous one', () => {
    const state = makeState({
      baseWeather: 'sunny',
      previousWeather: 'rain',
      transitionProgress: 0.4,
    })
    expect(computeWeatherIntensity(state, 'rain')).toBeCloseTo(0.6)
  })

  it('returns 0 when the target weather is neither current nor previous', () => {
    const state = makeState({
      baseWeather: 'sunny',
      previousWeather: 'cloudy',
      transitionProgress: 0.5,
    })
    expect(computeWeatherIntensity(state, 'rain')).toBe(0)
  })
})
