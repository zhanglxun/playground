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
    dawn: 0xf0b7ad,
    dusk: 0xf4b99c,
  },
  // Fog supplies the distant horizon band while the clear-sky colour above it
  // stays lavender blue. Keeping the ambient light cool prevents white snow
  // from inheriting the horizon's pink hue.
  twilightSky: { dawn: 0xc8afce, dusk: 0xb6acd2 },
  lighting: {
    phases: {
      day: { sun: 0xfff4e8, hemisphereSky: 0xe7f5ff, hemisphereGround: 0x7795a8 },
      dawn: { sun: 0xffd2ae, hemisphereSky: 0xdcebf7, hemisphereGround: 0x76889b },
      dusk: { sun: 0xffbd98, hemisphereSky: 0xd4e5f3, hemisphereGround: 0x71869c },
    },
    twilightAmbientLift: 1.1,
    twilightSunFraction: 0.85,
    twilightExposureLift: 0.2,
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
