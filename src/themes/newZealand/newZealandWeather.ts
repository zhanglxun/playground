import type { WeatherPalette } from '../../domain/weather/Weather'

/**
 * Maritime skies over two green islands.
 *
 * The pasture and the fern forest are both saturated greens, so the sky is
 * pushed cool and pale to keep them from bleeding into it — the opposite
 * problem to Egypt, where sand and sky had to be pulled apart in the other
 * direction. Rain is common and cheerful rather than gloomy: New Zealand's
 * weather is a big part of why it is that green, and a child should read a
 * shower as "the hills are drinking", not as a penalty.
 */
export const newZealandWeatherPalette: WeatherPalette = {
  sky: {
    sunny: { day: 0x9fd4ea, night: 0x141d38 },
    cloudy: { day: 0xc3ccd2, night: 0x161c30 },
    rain: { day: 0x9aa8ae, night: 0x111726 },
    fog: { day: 0xd6dee0, night: 0x1b2234 },
  },
  // The thinnest clear-weather haze of the five, and for a reason that changed
  // shape once fog moved off `FogExp2`. The old absolute densities here were cut
  // to ~40% of the city figures on the theory that this map is six times longer;
  // the real variable was never map size, it was that the orthographic camera's
  // focal depth is a large constant (139 here) that the squared exponential
  // falloff turned into a saturating pedestal. `FogRange` is measured off that
  // focal depth in screen spans, so map length no longer enters into it at all
  // — but the original art goal still does: the far island's terrain relief has
  // to stay legible instead of flattening into a grey-green wash, so the ranges
  // stay wide and only `fog` closes in.
  twilightSky: { dawn: 0xc8c4d4, dusk: 0xd2b4b8 },
  fogRange: {
    sunny: { near: 0.6, far: 3.4 },
    cloudy: { near: 0.3, far: 2.4 },
    rain: { near: -0.1, far: 1.4 },
    fog: { near: -0.6, far: 0.6 },
  },
  sunIntensity: { sunny: 3.4, cloudy: 2.1, rain: 1.3, fog: 1.0 },
  weatherWeights: { sunny: 0.46, cloudy: 0.28, rain: 0.16, fog: 0.1 },
  seasonTint: {
    spring: 0xf2fff0,
    summer: 0xffffff,
    autumn: 0xf0d79a,
    winter: 0xd8e4ee,
  },
}
