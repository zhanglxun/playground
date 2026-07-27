import type { WeatherPalette } from '../../domain/weather/Weather'

/**
 * Desert skies are keyed clear blue, not sand haze.
 *
 * The original sunny sky was the same ochre as the ground, so sand, sky and
 * horizon collapsed into one monochrome wash and the oasis water had nothing
 * to sing against. A warm azure keeps the heat while giving the turquoise
 * pools, the green palm belt and the gold sandstone three separate registers
 * to sit in. Fog stays ochre so a sandstorm still reads as Egyptian.
 */
export const egyptWeatherPalette: WeatherPalette = {
  sky: {
    sunny: { day: 0x8fcfe8, night: 0x1c2440 },
    cloudy: { day: 0xc9d6d4, night: 0x1a2038 },
    rain: { day: 0xa8b0ab, night: 0x14192c },
    fog: { day: 0xe0cfa8, night: 0x232a3e },
  },
  fogDensity: { sunny: 0.0028, cloudy: 0.0042, rain: 0.0068, fog: 0.015 },
  sunIntensity: { sunny: 3.6, cloudy: 2.2, rain: 1.3, fog: 1.0 },
  weatherWeights: { sunny: 0.62, cloudy: 0.2, rain: 0.08, fog: 0.1 },
  seasonTint: {
    spring: 0xffffff,
    summer: 0xfff0cc,
    autumn: 0xe8b866,
    winter: 0xc8b896,
  },
}
