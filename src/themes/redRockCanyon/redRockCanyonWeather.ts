import type { WeatherPalette } from '../../domain/weather/Weather'

/**
 * 高原沙漠的天色：晴天是**很硬的深蓝**（干燥空气几乎不散射，这是纪念碑谷那张照片
 * 的底色），阴天转灰紫而不是灰白。雾比海港主题薄得多——沙漠能见度本来就远，浓雾会
 * 把远景台地整片吃掉，那正是这个主题最想要的纵深。
 */
export const redRockCanyonWeatherPalette: WeatherPalette = {
  sky: {
    // 高原沙漠的晴空是很硬的深蓝（干燥空气几乎不散射），但天顶太深会把地面压得更闷，
    // 所以取中间偏亮的一档，让它和浅了一档的红土互相托着。
    sunny: { day: 0x74baea, night: 0x0b1430 },
    cloudy: { day: 0xa8aec0, night: 0x121828 },
    rain: { day: 0x8a8fa0, night: 0x0b111c },
    fog: { day: 0xd0c3b4, night: 0x161a22 },
  },
  twilightSky: { dawn: 0xe8b48c, dusk: 0xe07a4c },
  // 雾在这个主题里**不是天气，是大气透视**。第一版把 sunny 推到 near 0.9 / far 3.4，
  // 等于没有雾，于是远景台地和脚下的岩石一样实、一样红，整张图糊成一片。收近之后
  // 远处会朝天空色淡下去——「看得很远」这个感觉是雾给的，不是把东西画小给的。
  fogRange: {
    sunny: { near: 0.35, far: 2.0 },
    cloudy: { near: 0.2, far: 1.6 },
    rain: { near: 0.0, far: 1.2 },
    fog: { near: -0.4, far: 0.7 },
  },
  sunIntensity: { sunny: 3.6, cloudy: 2.1, rain: 1.3, fog: 0.9 },
  // 沙漠：晴天压倒性，雨极少。雨少也让「暴洪」事件真的算稀客。
  weatherWeights: { sunny: 0.7, cloudy: 0.18, rain: 0.06, fog: 0.06 },
  seasonTint: {
    spring: 0xffffff,
    summer: 0xfff0d8,
    autumn: 0xf0c08c,
    winter: 0xc8ccd8,
  },
}
