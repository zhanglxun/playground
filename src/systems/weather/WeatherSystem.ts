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
    const daylight = this.computeDaylight()
    if (this.baseWeather === 'rain' && next !== 'rain' && daylight > 0.3) {
      if (normalizeRandom(this.random()) < this.options.rainbowChance) {
        this.rainbowActive = true
        this.rainbowRemainingSeconds = this.options.rainbowDurationSeconds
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

  /** 0~1 的一天进度，0 与 1 都是午夜。 */
  private computeDayFraction(): number {
    const dayLength = this.options.dayLengthSeconds
    return (((this.elapsedGameSeconds % dayLength) + dayLength) % dayLength) / dayLength
  }

  private computeDaylight(): number {
    const hour = this.computeDayFraction() * 24
    const raw = Math.sin(((hour - 5) / 14) * Math.PI)
    return Math.min(1, Math.max(0, raw))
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
      season: SEASONS[this.seasonIndex] as typeof SEASONS[number],
      daylight: this.computeDaylight(),
      dayFraction: this.computeDayFraction(),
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
  }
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
