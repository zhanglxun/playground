import {
  BASE_WEATHERS,
  DEFAULT_WIND_WEIGHTS,
  SEASONS,
  WIND_LEVELS,
  type BaseWeather,
  type Season,
  type WeatherPalette,
  type WeatherSaveState,
  type WeatherState,
  type WindLevel,
} from '../../domain/weather/Weather'
import {
  dayFractionForLabel,
  describeTimeOfDay,
  type TimeOfDayLabel,
} from '../../domain/weather/dayCycle'

export interface WeatherSystemOptions {
  dayLengthSeconds?: number
  minWeatherDurationSeconds?: number
  maxWeatherDurationSeconds?: number
  transitionDurationSeconds?: number
  minWindDurationSeconds?: number
  maxWindDurationSeconds?: number
  seasonLengthDays?: number
  rainbowChance?: number
  rainbowDurationSeconds?: number
}

const DEFAULT_OPTIONS: Required<WeatherSystemOptions> = {
  dayLengthSeconds: 600,
  minWeatherDurationSeconds: 90,
  maxWeatherDurationSeconds: 240,
  transitionDurationSeconds: 10,
  minWindDurationSeconds: 60,
  maxWindDurationSeconds: 180,
  seasonLengthDays: 7,
  rainbowChance: 0.35,
  rainbowDurationSeconds: 40,
}

export class WeatherSystem {
  private readonly options: Required<WeatherSystemOptions>
  private elapsedGameSeconds = 0
  /**
   * 非 null 时昼夜观感冻结在这个进度上，游戏时钟照常走。
   * 见 `computeEffectiveDayFraction` 的注释。
   */
  private pinnedDayFraction: number | null = null
  /**
   * 观赏模式的取景时刻：优先级高于 `pinnedDayFraction`，**不进存档**。
   *
   * 与刻度尺钉选分开，是因为两者语义不同：钉选是玩家花快乐星买的、会存档的常驻状态；
   * 取景是拍照时临时拖一下滑块，退出观赏模式就还原，不能覆盖玩家原来的钉选。
   */
  private viewingDayFraction: number | null = null

  /** 主题要求"夜更长"（鲸屿的星海航线）：只改观感，不进存档，钉选与取景优先。 */
  private longNight = false

  private baseWeather: BaseWeather = 'sunny'
  private previousWeather: BaseWeather = 'sunny'
  private transitionElapsedSeconds: number
  private stateElapsedSeconds = 0
  private nextTransitionInSeconds: number

  private windLevel: WindLevel = 'calm'
  private nextWindChangeInSeconds: number

  private seasonIndex = 0
  private seasonElapsedDays = 0

  private rainbowActive = false
  private rainbowRemainingSeconds = 0

  private forcedLockRemainingSeconds = 0

  constructor(
    private readonly palette: WeatherPalette,
    private readonly random: () => number = Math.random,
    options: WeatherSystemOptions = {},
  ) {
    this.options = { ...DEFAULT_OPTIONS, ...options }
    this.transitionElapsedSeconds = this.options.transitionDurationSeconds
    this.nextTransitionInSeconds = randomBetween(
      this.options.minWeatherDurationSeconds,
      this.options.maxWeatherDurationSeconds,
      this.random,
    )
    this.nextWindChangeInSeconds = randomBetween(
      this.options.minWindDurationSeconds,
      this.options.maxWindDurationSeconds,
      this.random,
    )
  }

  get dayLengthSeconds(): number {
    return this.options.dayLengthSeconds
  }

  /** 手动召唤彩虹，重复施法重新计时。 */
  showRainbow(): void {
    this.rainbowActive = true
    this.rainbowRemainingSeconds = this.options.rainbowDurationSeconds
  }

  /**
   * 正式玩法「天气魔法」：立即强制天气/风力/季节，并锁定 lockSeconds。
   * 锁定期跳过随机过渡，到期后重排下一次过渡自然恢复模拟。
   */
  forceWeather(
    overrides: { baseWeather?: BaseWeather; windLevel?: WindLevel; season?: Season },
    lockSeconds: number,
  ): void {
    if (overrides.baseWeather !== undefined) {
      this.baseWeather = overrides.baseWeather
      this.previousWeather = overrides.baseWeather
      this.transitionElapsedSeconds = this.options.transitionDurationSeconds
      this.stateElapsedSeconds = 0
    }
    if (overrides.windLevel !== undefined) {
      this.windLevel = overrides.windLevel
    }
    if (overrides.season !== undefined) {
      this.seasonIndex = SEASONS.indexOf(overrides.season)
      this.seasonElapsedDays = 0
    }
    this.forcedLockRemainingSeconds = Math.max(0, lockSeconds)
  }

  update(deltaSeconds: number, elapsedGameSeconds: number): void {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) {
      throw new RangeError('deltaSeconds 必须是非负有限数')
    }
    this.elapsedGameSeconds = elapsedGameSeconds
    this.stateElapsedSeconds += deltaSeconds

    if (this.transitionElapsedSeconds < this.options.transitionDurationSeconds) {
      this.transitionElapsedSeconds = Math.min(
        this.transitionElapsedSeconds + deltaSeconds,
        this.options.transitionDurationSeconds,
      )
    }

    if (this.rainbowActive) {
      this.rainbowRemainingSeconds -= deltaSeconds
      if (this.rainbowRemainingSeconds <= 0) {
        this.rainbowActive = false
        this.rainbowRemainingSeconds = 0
      }
    }

    if (this.forcedLockRemainingSeconds > 0) {
      this.forcedLockRemainingSeconds = Math.max(0, this.forcedLockRemainingSeconds - deltaSeconds)
      if (this.forcedLockRemainingSeconds === 0) {
        // 锁定到期：重排下一次天气/风力过渡，恢复随机模拟
        this.nextTransitionInSeconds = randomBetween(
          this.options.minWeatherDurationSeconds,
          this.options.maxWeatherDurationSeconds,
          this.random,
        )
        this.nextWindChangeInSeconds = randomBetween(
          this.options.minWindDurationSeconds,
          this.options.maxWindDurationSeconds,
          this.random,
        )
      }
      return
    }

    this.nextTransitionInSeconds -= deltaSeconds
    if (this.nextTransitionInSeconds <= 0) {
      this.transitionToNextWeather()
    }

    this.nextWindChangeInSeconds -= deltaSeconds
    if (this.nextWindChangeInSeconds <= 0) {
      this.windLevel = chooseWeighted(this.palette.windWeights ?? DEFAULT_WIND_WEIGHTS, this.random)
      this.nextWindChangeInSeconds = randomBetween(
        this.options.minWindDurationSeconds,
        this.options.maxWindDurationSeconds,
        this.random,
      )
    }

    this.seasonElapsedDays += deltaSeconds / this.options.dayLengthSeconds
    if (this.seasonElapsedDays >= this.options.seasonLengthDays) {
      this.seasonElapsedDays -= this.options.seasonLengthDays
      this.seasonIndex = (this.seasonIndex + 1) % SEASONS.length
    }
  }

  private transitionToNextWeather(): void {
    const next = chooseWeighted(this.palette.weatherWeights, this.random)
    // 用「观感」而非「时钟」的亮度：彩虹纯粹是渲染效果（只有 RainbowEffect
    // 消费 rainbowActive），钉在深夜的园子里挂一道彩虹说不通。
    const daylight = this.computeDaylightFor(this.computeEffectiveDayFraction())
    if (this.baseWeather === 'rain' && next !== 'rain' && daylight > 0.3) {
      if (normalizeRandom(this.random()) < this.options.rainbowChance) {
        this.showRainbow()
      }
    }

    this.previousWeather = this.baseWeather
    this.baseWeather = next
    this.transitionElapsedSeconds = 0
    this.stateElapsedSeconds = 0
    this.nextTransitionInSeconds = randomBetween(
      this.options.minWeatherDurationSeconds,
      this.options.maxWeatherDurationSeconds,
      this.random,
    )
  }

  /** 0~1 的一天进度，0 与 1 都是午夜。跟随游戏时钟，不受钉选影响。 */
  private computeClockDayFraction(): number {
    const dayLength = this.options.dayLengthSeconds
    return (((this.elapsedGameSeconds % dayLength) + dayLength) % dayLength) / dayLength
  }

  /**
   * 昼夜系统当前实际使用的一天进度：钉住了就用钉住的值，否则跟随时钟。
   *
   * **只有渲染层消费它**（SceneManager / 环境 / 路灯 / 装饰 / 设施 / 动物 /
   * 烟花）。游客、经济、任务、成就、存档统计一律走 `elapsedGameSeconds`，
   * 与这里无关——所以钉住时段纯粹是观感操作，不可能影响玩法，也永远不会
   * 回拨全局时钟。
   */
  private computeEffectiveDayFraction(): number {
    const clock = this.computeClockDayFraction()
    return (
      this.viewingDayFraction ??
      this.pinnedDayFraction ??
      (this.longNight ? longNightDayFraction(clock) : clock)
    )
  }

  private computeDaylightFor(dayFraction: number): number {
    const hour = dayFraction * 24
    const raw = Math.sin(((hour - 5) / 14) * Math.PI)
    return Math.min(1, Math.max(0, raw))
  }

  /**
   * 把昼夜观感钉在某个时段（传 `null` 恢复跟随时钟）。
   *
   * 刻意**不**接受任意小数，只接受 `dayFractionForLabel()` 给出的八个代表
   * 时刻之一——刻度尺上只有这八个可点，允许任意值等于开了一个没人用、却要
   * 一直维护的接口。
   */
  setPinnedTimeOfDay(label: TimeOfDayLabel | null): void {
    this.pinnedDayFraction = label === null ? null : dayFractionForLabel(label)
  }

  /**
   * 观赏模式取景用：把昼夜观感临时放到任意时刻（0~1 的一天进度），`null` 恢复。
   * 只影响渲染，不进存档、不动时钟，也不改玩家的钉选。
   */
  setViewingDayFraction(dayFraction: number | null): void {
    if (dayFraction === null || !Number.isFinite(dayFraction)) {
      this.viewingDayFraction = null
      return
    }
    this.viewingDayFraction = ((dayFraction % 1) + 1) % 1
  }

  setLongNight(on: boolean): void {
    this.longNight = on
  }

  /** 当前钉住的时段名，未钉住时为 null。 */
  getPinnedTimeOfDay(): TimeOfDayLabel | null {
    if (this.pinnedDayFraction === null) return null
    return describeTimeOfDay(this.pinnedDayFraction).label
  }

  getState(): WeatherState {
    return {
      baseWeather: this.baseWeather,
      previousWeather: this.previousWeather,
      transitionProgress:
        this.options.transitionDurationSeconds === 0
          ? 1
          : this.transitionElapsedSeconds / this.options.transitionDurationSeconds,
      windLevel: this.windLevel,
      season: SEASONS[this.seasonIndex] as (typeof SEASONS)[number],
      daylight: this.computeDaylightFor(this.computeEffectiveDayFraction()),
      dayFraction: this.computeEffectiveDayFraction(),
      clockDayFraction: this.computeClockDayFraction(),
      pinnedTimeOfDay: this.getPinnedTimeOfDay(),
      rainbowActive: this.rainbowActive,
      rainbowRemainingSeconds: this.rainbowRemainingSeconds,
    }
  }

  getSnapshot(): WeatherSaveState {
    return structuredClone({
      baseWeather: this.baseWeather,
      stateElapsedSeconds: this.stateElapsedSeconds,
      nextTransitionInSeconds: this.nextTransitionInSeconds,
      windLevel: this.windLevel,
      seasonIndex: this.seasonIndex,
      seasonElapsedDays: this.seasonElapsedDays,
      pinnedDayFraction: this.pinnedDayFraction,
    })
  }

  restore(state: WeatherSaveState): void {
    if (!BASE_WEATHERS.includes(state.baseWeather)) {
      throw new TypeError(`未知的天气类型: ${String(state.baseWeather)}`)
    }
    if (!WIND_LEVELS.includes(state.windLevel)) {
      throw new TypeError(`未知的风力等级: ${String(state.windLevel)}`)
    }
    if (
      !Number.isFinite(state.seasonIndex) ||
      state.seasonIndex < 0 ||
      state.seasonIndex >= SEASONS.length
    ) {
      throw new TypeError(`季节序号越界: ${String(state.seasonIndex)}`)
    }
    const cloned = structuredClone(state) as WeatherSaveState
    this.baseWeather = cloned.baseWeather
    this.previousWeather = cloned.baseWeather
    this.stateElapsedSeconds = cloned.stateElapsedSeconds
    this.nextTransitionInSeconds = cloned.nextTransitionInSeconds
    this.windLevel = cloned.windLevel
    this.seasonIndex = cloned.seasonIndex
    this.seasonElapsedDays = cloned.seasonElapsedDays
    this.transitionElapsedSeconds = this.options.transitionDurationSeconds
    this.rainbowActive = false
    this.rainbowRemainingSeconds = 0
    this.forcedLockRemainingSeconds = 0
    // 老存档没有这个键；缺失或非法一律回落为「跟随时钟」。
    const pinned = state.pinnedDayFraction
    this.pinnedDayFraction =
      typeof pinned === 'number' && Number.isFinite(pinned) && pinned >= 0 && pinned < 1
        ? pinned
        : null
  }
}

/**
 * "夜更长"的一天：清晨到正午照旧，之后太阳走得快，约 16 点就入夜，把省下的时间全给夜晚。
 * 单调、连续、首尾不动（0 → 0，1 → 1），所以日出日落各只发生一次。
 */
export function longNightDayFraction(clock: number): number {
  const points = [
    [0, 0],
    [0.5, 0.5],
    [0.66, 0.79],
    [1, 1],
  ] as const
  for (let i = 1; i < points.length; i += 1) {
    const [x1, y1] = points[i]!
    if (clock > x1) continue
    const [x0, y0] = points[i - 1]!
    return y0 + ((clock - x0) / (x1 - x0)) * (y1 - y0)
  }
  return clock
}

function chooseWeighted<T extends string>(weights: Record<T, number>, random: () => number): T {
  const entries = Object.entries(weights) as [T, number][]
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0)
  let roll = normalizeRandom(random()) * total
  for (const [key, weight] of entries) {
    roll -= weight
    if (roll <= 0) return key
  }
  return entries[entries.length - 1]![0]
}

function normalizeRandom(value: number): number {
  return Math.min(Math.max(value, 0), 0.9999999999999999)
}

function randomBetween(min: number, max: number, random: () => number): number {
  return min + normalizeRandom(random()) * (max - min)
}
