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
  // Roughly 40% of what the city themes use, because this map is roughly six
  // times longer. `EnvironmentRenderer` drives a `FogExp2` from these, and its
  // falloff goes with distance squared: at the city figure of 0.0026, ground
  // 300 units away — an ordinary distance here, where the two islands span 600 —
  // came back 46% blended into the sky, which flattened the far island to a
  // grey-green wash and hid the terrain relief entirely.
  fogDensity: { sunny: 0.0015, cloudy: 0.0028, rain: 0.0048, fog: 0.011 },
  sunIntensity: { sunny: 3.4, cloudy: 2.1, rain: 1.3, fog: 1.0 },
  weatherWeights: { sunny: 0.46, cloudy: 0.28, rain: 0.16, fog: 0.1 },
  seasonTint: {
    spring: 0xf2fff0,
    summer: 0xffffff,
    autumn: 0xf0d79a,
    winter: 0xd8e4ee,
  },
}
