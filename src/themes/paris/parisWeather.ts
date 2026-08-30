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
  // Pulled a little wider than the city baseline so the limestone stays clean
  // and the tower reads against the sky at full zoom-out.
  twilightSky: { dawn: 0xd6cbd0, dusk: 0xe0c0b2 },
  fogRange: {
    sunny: { near: 0.3, far: 2.8 },
    cloudy: { near: 0.05, far: 1.9 },
    rain: { near: -0.15, far: 1.3 },
    fog: { near: -0.55, far: 0.68 },
  },
  sunIntensity: { sunny: 3.5, cloudy: 2.2, rain: 1.4, fog: 1 },
  weatherWeights: { sunny: 0.58, cloudy: 0.24, rain: 0.11, fog: 0.07 },
  seasonTint: {
    spring: 0xffffff,
    summer: 0xfff6e6,
    autumn: 0xe6b673,
    winter: 0xc3d0d6,
  },
}
