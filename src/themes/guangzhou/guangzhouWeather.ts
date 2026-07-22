import type { WeatherPalette } from '../../domain/weather/Weather'

export const guangzhouWeatherPalette: WeatherPalette = {
  sky: {
    sunny: { day: 0xa8d9ee, night: 0x101f36 },
    cloudy: { day: 0xc0d6de, night: 0x131f30 },
    rain: { day: 0x8fa0ab, night: 0x0d1622 },
    fog: { day: 0xd6dee0, night: 0x18202a },
  },
  fogDensity: { sunny: 0.0045, cloudy: 0.006, rain: 0.009, fog: 0.022 },
  sunIntensity: { sunny: 3.2, cloudy: 2, rain: 1.2, fog: 0.8 },
  weatherWeights: { sunny: 0.5, cloudy: 0.22, rain: 0.13, fog: 0.15 },
  seasonTint: {
    spring: 0xffffff,
    summer: 0xfaf0d8,
    autumn: 0xdca868,
    winter: 0xa8bcc4,
  },
}
