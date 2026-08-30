import type { WeatherPalette } from '../../domain/weather/Weather'

export const sydneyWeatherPalette: WeatherPalette = {
  sky: {
    sunny: { day: 0x9adcf7, night: 0x0d1a33 },
    cloudy: { day: 0xb9cdd6, night: 0x111c30 },
    rain: { day: 0x8a9aa6, night: 0x0c1420 },
    fog: { day: 0xcdd7dc, night: 0x141b26 },
  },
  // Baseline harbour air. Coefficients are multiples of the screen's vertical
  // world span, measured off the camera's focal depth — see `FogRange`.
  // Sydney's camera sits 33.8 degrees above the horizon, so the visible ground
  // spans roughly focal depth +/- 0.7 spans; every value below is chosen
  // against that band.
  twilightSky: { dawn: 0xcfc6d2, dusk: 0xdcb4ac },
  fogRange: {
    sunny: { near: 0.2, far: 2.6 },
    cloudy: { near: 0.0, far: 1.7 },
    rain: { near: -0.2, far: 1.15 },
    fog: { near: -0.6, far: 0.6 },
  },
  sunIntensity: { sunny: 3.2, cloudy: 2, rain: 1.2, fog: 0.85 },
  weatherWeights: { sunny: 0.55, cloudy: 0.25, rain: 0.12, fog: 0.08 },
  seasonTint: {
    spring: 0xffffff,
    summer: 0xfdf4e0,
    autumn: 0xe0a050,
    winter: 0xaabcc4,
  },
}
