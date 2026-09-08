import type { WeatherPalette } from '../../domain/weather/Weather'

/** Sunset-led cold-air palette. Night ice stays blue and readable; aurora is scene dressing. */
export const glacierAuroraWeatherPalette: WeatherPalette = {
  sky: {
    sunny: { day: 0x9fc8e2, night: 0x1a3153 },
    cloudy: { day: 0xb7cad8, night: 0x203551 },
    rain: { day: 0x94adbf, night: 0x192e49 },
    fog: { day: 0xd2dce2, night: 0x2b405b },
  },
  skyGradient: {
    day: 0x88b6d5,
    night: 0x152b4a,
    dawn: 0xf1ae9f,
    dusk: 0xf29f7e,
  },
  // Fog supplies the distant horizon band while the clear-sky colour above it
  // stays lavender blue. Keeping the ambient light cool prevents white snow
  // from inheriting the horizon's pink hue.
  twilightSky: { dawn: 0xcda4c2, dusk: 0xc18bb8 },
  lighting: {
    phases: {
      day: { sun: 0xfff4e8, hemisphereSky: 0xe7f5ff, hemisphereGround: 0x7795a8 },
      dawn: { sun: 0xffc9a4, hemisphereSky: 0xd9edf7, hemisphereGround: 0x74899d },
      dusk: { sun: 0xffae82, hemisphereSky: 0xd2e4f4, hemisphereGround: 0x6b8299 },
    },
    twilightAmbientLift: 0.8,
    twilightSunFraction: 0.85,
    twilightExposureLift: 0.1,
  },
  fogRange: {
    sunny: { near: 0.5, far: 3.1 },
    cloudy: { near: 0.2, far: 2.35 },
    rain: { near: 0.05, far: 1.8 },
    fog: { near: -0.35, far: 1.0 },
  },
  sunIntensity: { sunny: 3.1, cloudy: 1.9, rain: 1.15, fog: 0.9 },
  weatherWeights: { sunny: 0.52, cloudy: 0.28, rain: 0.08, fog: 0.12 },
  seasonTint: {
    spring: 0xf4fbff,
    summer: 0xfff5eb,
    autumn: 0xffe5dc,
    winter: 0xdcefff,
  },
}
