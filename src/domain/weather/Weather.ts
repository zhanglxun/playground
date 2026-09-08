import type { DayPhase, PhaseLightColors, TimeOfDayLabel } from './dayCycle'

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
  /**
   * 0~1 的一天进度，0 与 1 都是午夜。
   *
   * `daylight` 在正午前后是对称的，同一个值既可能是清晨也可能是傍晚，所以分不出
   * 晨昏；晨昏光色的归属只能靠这个字段。不进存档——它是从
   * `elapsedGameSeconds` 纯算出来的。
   */
  dayFraction: number
  /**
   * 跟随游戏时钟的真实一天进度，**不受钉选影响**。
   *
   * 与 `dayFraction` 的分工：`dayFraction` 是昼夜系统实际渲染用的进度（可能被
   * 玩家钉住），这个是钟表上的真实时刻。顶部 HUD 的时间读数走这一个，光照、
   * 路灯、夜光和钟楼指针走 `dayFraction`——所以钉住「深夜」时，园子是夜景、
   * 钟楼指针指向 00:15，而 HUD 仍如实显示真实经过时间。
   */
  clockDayFraction: number
  /** 玩家钉住的时段名，null 表示昼夜跟随时钟。 */
  pinnedTimeOfDay: TimeOfDayLabel | null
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
  /**
   * 玩家把昼夜观感钉在哪个进度上，null 表示跟随时钟。
   *
   * 可选字段：老存档没有这个键，`createGameSave` 对缺失的 `weather` 整体有
   * 默认值、`WeatherSystem.restore` 对本字段单独兜底，因此**不需要 bump
   * `CURRENT_GAME_SAVE_VERSION`**。这一点是刻意的——上一次 bump 版本号
   * 曾经永久性破坏了已存在云存档的同步。
   */
  pinnedDayFraction?: number | null
}

/** 缺省天气存档状态：新建存档与 V4→V5 迁移共用同一份初始值。 */
export const DEFAULT_WEATHER_SAVE_STATE: WeatherSaveState = {
  baseWeather: 'sunny',
  stateElapsedSeconds: 0,
  nextTransitionInSeconds: 90,
  windLevel: 'calm',
  seasonIndex: 0,
  seasonElapsedDays: 0,
  pinnedDayFraction: null,
}

/**
 * 线性雾的起雾/满雾距离，**以屏幕纵向覆盖的世界尺寸 S 为单位**，基准点是相机
 * 焦平面深度 D（相机到视点的距离）。渲染层解算成 `near = D + near * S`、
 * `far = D + far * S`。
 *
 * 之所以不用绝对距离、也不用 `FogExp2` 的密度：这个游戏的相机是正交相机，
 * `OrbitControls` 对正交相机只改 `camera.zoom`、不移动机位，所以 D 是个跟缩放
 * 无关的常数（各主题 126~151）。`FogExp2` 的衰减是 `exp(-(密度 x 深度)^2)`，在
 * 这么大的深度基座上，密度稍微一动指数就爆炸——原来 sunny 0.0045 到 fog 0.020
 * 看着只差 4 倍，指数上却差 19.8 倍，结果五个主题在 fog 天气下视野中心的雾覆盖
 * 率全都是 99% 以上，整座城市糊成一片天空色，连带把「下雨 vs 多云」的区别也一起
 * 抹掉了。
 *
 * 换成「相对焦平面 + 以 S 为单位」之后：near/far 表达的是美术意图本身（焦平面往
 * 后多远开始起雾、多远完全化进天空），而且因为跟着 S 缩放，任意缩放级别下屏幕上
 * 看到的雾梯度是一致的——这是原来的绝对密度做不到的。
 *
 * 注意 three.js 的线性雾用的是 `smoothstep(near, far, depth)` 而不是线性插值
 * （见 `fog_fragment` 着色器块），所以两端比字面上更柔和。
 */
export interface FogRange {
  /** 起雾距离。负值表示焦平面之前就开始起雾。 */
  near: number
  /** 完全化进天空色的距离。必须大于 `near`。 */
  far: number
}

/** 主题包提供的纯数据调色板，渲染层照单插值，不写渲染代码。 */
export interface WeatherPalette {
  sky: Record<BaseWeather, { day: number; night: number }>
  /** Opt-in art direction; absent fields preserve all existing theme lighting. */
  skyGradient?: { day: number; night: number; dawn: number; dusk: number }
  lighting?: {
    phases?: Partial<Record<DayPhase, PhaseLightColors>>
    twilightAmbientLift?: number
    twilightSunFraction?: number
    twilightExposureLift?: number
  }
  /**
   * 晨昏时天空/雾色偏向的第三档颜色。
   *
   * `sky` 只有 day/night 两档，按 `daylight` 插值的结果在傍晚是「暗掉的白天蓝」，
   * 永远不会出现橙紫。这一档就是补那个缺口——因为雾色现在是真正的远景梯度
   * （见 `FogRange`），把它染成晚霞色，等价于把粉色画进画面深处，是我们对参考
   * 视频里那条地平线光带的替代物。刻意压低了饱和度：远处地块边缘是硬的，颜色太
   * 艳会读成一块色斑而不是一层光。
   */
  twilightSky: { dawn: number; dusk: number }
  fogRange: Record<BaseWeather, FogRange>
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
