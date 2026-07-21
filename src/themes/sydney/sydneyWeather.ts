import type { WeatherPalette } from '../../domain/weather/Weather'

export const sydneyWeatherPalette: WeatherPalette = {
  sky: {
    sunny: { day: 0x9adcf7, night: 0x0d1a33 },
    cloudy: { day: 0xb9cdd6, night: 0x111c30 },
    rain: { day: 0x8a9aa6, night: 0x0c1420 },
    fog: { day: 0xcdd7dc, night: 0x141b26 },
  },
  fogDensity: { sunny: 0.0045, cloudy: 0.0065, rain: 0.013, fog: 0.05 },
  sunIntensity: { sunny: 3.2, cloudy: 2, rain: 1.2, fog: 0.85 },
  weatherWeights: { sunny: 0.55, cloudy: 0.25, rain: 0.12, fog: 0.08 },
  seasonTint: {
    spring: 0xffffff,
    summer: 0xfdf4e0,
    autumn: 0xf2c98a,
    winter: 0xd7e2e8,
  },
}
