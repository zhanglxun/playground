export type BaseWeather = 'sunny' | 'cloudy' | 'rain' | 'fog'
export type WindLevel = 'calm' | 'breezy' | 'gusty'
export type Season = 'spring' | 'summer' | 'autumn' | 'winter'

export const BASE_WEATHERS: readonly BaseWeather[] = ['sunny', 'cloudy', 'rain', 'fog']
export const WIND_LEVELS: readonly WindLevel[] = ['calm', 'breezy', 'gusty']
export const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter']

export const DEFAULT_WIND_WEIGHTS: Record<WindLevel, number> = {
  calm: 0.6,
  breezy: 0.3,
  gusty: 0.1,
}

/** 每帧由 WeatherSystem 产出，渲染层的唯一输入。 */
export interface WeatherState {
  baseWeather: BaseWeather
  previousWeather: BaseWeather
  /** 0~1，天气切换的渐变过渡进度，0 刚切换，1 过渡完成。 */
  transitionProgress: number
  windLevel: WindLevel
  season: Season
  /** 0~1 的连续昼夜亮度，0 为深夜，1 为正午。 */
  daylight: number
  rainbowActive: boolean
  rainbowRemainingSeconds: number
}

/** 随存档持久化的最小天气状态，加法式扩展 GameSave。 */
export interface WeatherSaveState {
  baseWeather: BaseWeather
  stateElapsedSeconds: number
  nextTransitionInSeconds: number
  windLevel: WindLevel
  seasonIndex: number
  seasonElapsedDays: number
}

/** 缺省天气存档状态：新建存档与 V4→V5 迁移共用同一份初始值。 */
export const DEFAULT_WEATHER_SAVE_STATE: WeatherSaveState = {
  baseWeather: 'sunny',
  stateElapsedSeconds: 0,
  nextTransitionInSeconds: 90,
  windLevel: 'calm',
  seasonIndex: 0,
  seasonElapsedDays: 0,
}

/** 主题包提供的纯数据调色板，渲染层照单插值，不写渲染代码。 */
export interface WeatherPalette {
  sky: Record<BaseWeather, { day: number; night: number }>
  /** THREE.FogExp2 的密度，值越大雾越浓。 */
  fogDensity: Record<BaseWeather, number>
  /** 正午（daylight=1）时的太阳光强度基准值。 */
  sunIntensity: Record<BaseWeather, number>
  weatherWeights: Record<BaseWeather, number>
  windWeights?: Record<WindLevel, number>
  /** 季节色调：应用到该主题登记的植被/地面材质上的乘法色调，可选。 */
  seasonTint?: Record<Season, number>
}

/**
 * 给定天气类型在当前过渡状态下的强度（0~1）。
 * 用于驱动雨滴粒子等"只在某天气下出现"的效果，天气切换时平滑淡入淡出。
 */
export function computeWeatherIntensity(state: WeatherState, type: BaseWeather): number {
  if (state.baseWeather === type) return clamp01(state.transitionProgress)
  if (state.previousWeather === type) return clamp01(1 - state.transitionProgress)
  return 0
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}
