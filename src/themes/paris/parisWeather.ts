import type { WeatherPalette } from '../../domain/weather/Weather'

/**
 * Paris skies are keyed bright and warm.
 *
 * The original mix spent 65% of play time in cloud/rain/fog with a grey-blue
 * sunny sky, which read as overcast Northern Europe rather than the romantic
 * Paris the theme is after. Sunny is now the dominant state, the sunny sky is a
 * clean azure, and the overcast states keep a warm limestone cast instead of
 * going neutral grey so the tricolour accents stay readable in every weather.
 */
export const parisWeatherPalette: WeatherPalette = {
  sky: {
    sunny: { day: 0xa9d8f2, night: 0x1a2440 },
    cloudy: { day: 0xd3dee2, night: 0x1c2434 },
    rain: { day: 0xaab6bd, night: 0x141b28 },
    fog: { day: 0xe2e2dc, night: 0x22262e },
  },
  fogDensity: { sunny: 0.0035, cloudy: 0.0052, rain: 0.0082, fog: 0.018 },
  sunIntensity: { sunny: 3.5, cloudy: 2.2, rain: 1.4, fog: 1 },
  weatherWeights: { sunny: 0.58, cloudy: 0.24, rain: 0.11, fog: 0.07 },
  seasonTint: {
    spring: 0xffffff,
    summer: 0xfff6e6,
    autumn: 0xe6b673,
    winter: 0xc3d0d6,
  },
}
