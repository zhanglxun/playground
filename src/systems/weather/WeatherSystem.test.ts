import { describe, expect, it } from 'vitest'
import { WeatherSystem } from './WeatherSystem'
import type { WeatherPalette } from '../../domain/weather/Weather'

const palette: WeatherPalette = {
  sky: {
    sunny: { day: 0xffffff, night: 0x000010 },
    cloudy: { day: 0xcccccc, night: 0x000010 },
    rain: { day: 0x888888, night: 0x000010 },
    fog: { day: 0xdddddd, night: 0x000010 },
  },
  fogDensity: { sunny: 0.005, cloudy: 0.008, rain: 0.015, fog: 0.05 },
  sunIntensity: { sunny: 3, cloudy: 2, rain: 1.2, fog: 0.8 },
  weatherWeights: { sunny: 1, cloudy: 0, rain: 0, fog: 0 },
}

describe('WeatherSystem', () => {
  it('starts sunny/calm/spring and stays there without ticking', () => {
    const system = new WeatherSystem(palette, () => 0)
    const state = system.getState()
    expect(state.baseWeather).toBe('sunny')
    expect(state.windLevel).toBe('calm')
    expect(state.season).toBe('spring')
  })

  it('transitions to the only non-zero weighted weather once the timer elapses', () => {
    const rainOnlyPalette: WeatherPalette = {
      ...palette,
      weatherWeights: { sunny: 0, cloudy: 0, rain: 1, fog: 0 },
    }
    const system = new WeatherSystem(rainOnlyPalette, () => 0.5, { minWeatherDurationSeconds: 10, maxWeatherDurationSeconds: 10 })
    system.update(10, 10)
    expect(system.getState().baseWeather).toBe('rain')
    expect(system.getState().previousWeather).toBe('sunny')
  })

  it('advances transitionProgress smoothly after a weather change', () => {
    const rainOnlyPalette: WeatherPalette = {
      ...palette,
      weatherWeights: { sunny: 0, cloudy: 0, rain: 1, fog: 0 },
    }
    const system = new WeatherSystem(rainOnlyPalette, () => 0.5, {
      minWeatherDurationSeconds: 10,
      maxWeatherDurationSeconds: 10,
      transitionDurationSeconds: 4,
    })
    system.update(10, 10)
    system.update(2, 12)
    expect(system.getState().transitionProgress).toBeCloseTo(0.5)
  })

  it('advances season after seasonLengthDays worth of game time', () => {
    const system = new WeatherSystem(palette, () => 0, {
      dayLengthSeconds: 100,
      seasonLengthDays: 2,
    })
    system.update(199, 199)
    expect(system.getState().season).toBe('spring')
    system.update(2, 201)
    expect(system.getState().season).toBe('summer')
  })

  it('round-trips through getSnapshot/restore including a JSON hop', () => {
    const system = new WeatherSystem(palette, () => 0.5, { minWeatherDurationSeconds: 5, maxWeatherDurationSeconds: 5 })
    system.update(6, 6)
    const snapshot = JSON.parse(JSON.stringify(system.getSnapshot()))
    const restored = new WeatherSystem(palette, () => 0)
    restored.restore(snapshot)
    expect(restored.getSnapshot()).toEqual(system.getSnapshot())
  })

  it('rejects an unknown baseWeather on restore', () => {
    const system = new WeatherSystem(palette)
    expect(() =>
      system.restore({
        baseWeather: 'blizzard' as never,
        stateElapsedSeconds: 0,
        nextTransitionInSeconds: 10,
        windLevel: 'calm',
        seasonIndex: 0,
        seasonElapsedDays: 0,
      }),
    ).toThrow()
  })
})
