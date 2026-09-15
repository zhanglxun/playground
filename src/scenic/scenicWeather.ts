import type { BaseWeather, WeatherState } from '../domain/weather/Weather'

/** View preferences only: no WeatherSystem, persistence, or simulation side effects. */
export function scenicWeather(weather: BaseWeather, hour: number): WeatherState {
  const time = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 13
  const fraction = time / 24
  return {
    baseWeather: weather,
    previousWeather: weather,
    transitionProgress: 1,
    daylight: Math.max(0, Math.min(1, Math.sin(((time - 5) / 14) * Math.PI))),
    dayFraction: fraction,
    clockDayFraction: fraction,
    pinnedTimeOfDay: null,
    windLevel: 'calm',
    season: 'spring',
    rainbowActive: false,
    rainbowRemainingSeconds: 0,
  }
}
