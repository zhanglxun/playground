import type { WeatherPalette } from '../../domain/weather/Weather'

export const parisWeatherPalette: WeatherPalette = {
  sky: {
    sunny: { day: 0xc7ddea, night: 0x141c2e },
    cloudy: { day: 0xc5cdd2, night: 0x161c28 },
    rain: { day: 0x94a0aa, night: 0x0f151f },
    fog: { day: 0xd8dcdd, night: 0x1a1e26 },
  },
  fogDensity: { sunny: 0.0045, cloudy: 0.0062, rain: 0.0095, fog: 0.022 },
  sunIntensity: { sunny: 3, cloudy: 1.8, rain: 1.1, fog: 0.8 },
  weatherWeights: { sunny: 0.35, cloudy: 0.3, rain: 0.25, fog: 0.1 },
  seasonTint: {
    spring: 0xffffff,
    summer: 0xfaf2df,
    autumn: 0xd9a05c,
    winter: 0xacbcc2,
  },
}
