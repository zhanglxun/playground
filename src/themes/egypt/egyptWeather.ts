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
  // The driest of the five: desert air is clear, so clear weather barely hazes
  // at all. `fog` here is a sandstorm rather than a mist, so it still closes in
  // noticeably harder than the other clear-weather entries.
  twilightSky: { dawn: 0xd8c8bc, dusk: 0xe0bb9e },
  lighting: {
    phases: {
      // Egypt needs a bright noon, not an orange colour cast: the sand already
      // carries its own warm albedo. Keep morning gentle and daylight neutral.
      dawn: { sun: 0xffe5ca, hemisphereSky: 0xc6d1df, hemisphereGround: 0x7b7971 },
      day: { sun: 0xfff9ec, hemisphereSky: 0xdff3ff, hemisphereGround: 0x65715e },
    },
  },
  fogRange: {
    sunny: { near: 0.55, far: 3.2 },
    cloudy: { near: 0.25, far: 2.3 },
    rain: { near: 0.0, far: 1.5 },
    fog: { near: -0.5, far: 0.75 },
  },
  sunIntensity: { sunny: 3.2, cloudy: 2.2, rain: 1.3, fog: 1.0 },
  weatherWeights: { sunny: 0.62, cloudy: 0.2, rain: 0.08, fog: 0.1 },
  seasonTint: {
    spring: 0xffffff,
    summer: 0xfff0cc,
    autumn: 0xe8b866,
    winter: 0xc8b896,
  },
}
