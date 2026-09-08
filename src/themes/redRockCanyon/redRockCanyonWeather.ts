import type { WeatherPalette } from '../../domain/weather/Weather'

/** Red sandstone in clear blue daylight; peach horizon and cool ambient at dusk. */
export const redRockCanyonWeatherPalette: WeatherPalette = {
  sky: {
    // Clear blue zenith; the separate gradient supplies the pale horizon.
    sunny: { day: 0x81afe2, night: 0x0b1430 },
    cloudy: { day: 0xa8aec0, night: 0x121828 },
    rain: { day: 0x8a8fa0, night: 0x0b111c },
    fog: { day: 0xd0c3b4, night: 0x161a22 },
  },
  twilightSky: { dawn: 0xbeb4d9, dusk: 0xa899cc },
  skyGradient: { day: 0xe4dce0, night: 0x1d233e, dawn: 0xf0c5b5, dusk: 0xf2b4a6 },
  lighting: {
    phases: {
      day: { sun: 0xffeee0, hemisphereSky: 0xe1eafa, hemisphereGround: 0xae9298 },
      dawn: { sun: 0xffd2aa, hemisphereSky: 0xc8c6e4, hemisphereGround: 0x938498 },
      dusk: { sun: 0xffbd97, hemisphereSky: 0xc4bfdf, hemisphereGround: 0x97869e },
    },
    twilightAmbientLift: 1.05,
    twilightSunFraction: 0.82,
    twilightExposureLift: 0.18,
  },
  // 雾在这个主题里**不是天气，是大气透视**。第一版把 sunny 推到 near 0.9 / far 3.4，
  // 等于没有雾，于是远景台地和脚下的岩石一样实、一样红，整张图糊成一片。收近之后
  // 远处会朝天空色淡下去——「看得很远」这个感觉是雾给的，不是把东西画小给的。
  fogRange: {
    sunny: { near: 0.25, far: 1.9 },
    cloudy: { near: 0.2, far: 1.6 },
    rain: { near: 0.0, far: 1.2 },
    fog: { near: -0.4, far: 0.7 },
  },
  sunIntensity: { sunny: 3.2, cloudy: 2.1, rain: 1.3, fog: 0.9 },
  // 沙漠：晴天压倒性，雨极少。雨少也让「暴洪」事件真的算稀客。
  weatherWeights: { sunny: 0.7, cloudy: 0.18, rain: 0.06, fog: 0.06 },
  seasonTint: {
    spring: 0xffffff,
    summer: 0xfff0d8,
    autumn: 0xf0c08c,
    winter: 0xc8ccd8,
  },
}
