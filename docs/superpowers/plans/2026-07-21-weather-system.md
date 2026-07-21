# 天气系统（昼夜 / 天气 / 风 / 季节）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为悉尼/广州/巴黎三个主题实现一套共享的天气系统：连续昼夜循环、晴/多云/雨/雾四态天气、独立的风力轴、雨后彩虹、按游戏日推进的季节色彩分级，以及对应的天空/雾/光照/降水粒子/路灯自发光/风摆/烟花渲染表现。仅做视觉与氛围，不改变任何玩法数值。

**Architecture:** 领域层 `WeatherSystem`（`src/systems/weather/`，不依赖 Three.js，风格镜像现有 `ParkEventSystem`）纯模拟出 `WeatherState`；`Game.fixedUpdate` 每帧驱动它并把状态连同已有的 `elapsedGameSeconds` 一起传给 `SceneManager.update(...)`；`SceneManager` 内部挂载一个主题无关的 `EnvironmentRenderer` 及若干职责单一的渲染子模块（天空/雾/光照、路灯自发光、雨滴粒子、风摆、彩虹、烟花、季节色调），这些子模块只消费 `WeatherState` + 主题提供的 `WeatherPalette` 数据，不感知天气状态机内部实现。存档新增一个加法式字段 `weather`，走与 `events`/`maintenance` 完全相同的 `getSnapshot()`/`restore()`/迁移套路。

**Tech Stack:** TypeScript strict, Three.js `^0.185`, Zustand（本功能不使用，纯直接方法调用，与 `SceneManager`/`ParkEventSystem` 现有集成方式一致），Vitest。

## Global Constraints

- 本阶段**不做音效**、**不做玩法数值耦合**（不影响游客生成率、行走速度、视野判定）、**不做雪/雷暴/沙尘等极端天气**、**不加 HUD 天气图标**——这些是已批准 spec（`docs/superpowers/specs/2026-07-21-weather-system-design.md`）明确排除的范围，任务中不要顺手加上。
- 现有 `rain-shower` 玩法事件与本系统的视觉雨天彼此独立，两者不互相触发，这是有意的架构解耦（见 spec §7），不要在本计划任何任务里把它们接起来。
- 存档 schema 只做加法式扩展，`CURRENT_GAME_SAVE_VERSION` 从 4 升到 5，旧存档（version 4 及更早）必须能通过迁移链正常加载，缺省用晴天/无风/春季回填。
- 三个主题（`src/themes/sydney`、`src/themes/guangzhou`、`src/themes/paris`）必须同步接入，不能只做一个主题。
- 所有新增粒子/网格必须用对象池或 `InstancedMesh`，不允许每帧 `new THREE.Mesh`；加入天气系统后，现有"80 游客同屏 60 FPS"验收线不能被拖累。
- 每个任务完成后运行 `npm run typecheck` 和相关的 `npm test` / `npx vitest run <file>`，全部通过后再提交。

---

### Task 1: 天气领域类型

**Files:**
- Create: `src/domain/weather/Weather.ts`
- Test: `src/domain/weather/Weather.test.ts`

**Interfaces:**
- Produces: `BaseWeather`、`WindLevel`、`Season`、`BASE_WEATHERS`、`WIND_LEVELS`、`SEASONS`、`WeatherState`、`WeatherSaveState`、`WeatherPalette`、`DEFAULT_WIND_WEIGHTS`、`computeWeatherIntensity(state, type)` —— 后续所有任务都从这个文件导入类型，不要在其他文件里重复定义。

- [ ] **Step 1: 写类型定义与纯函数**

```ts
// src/domain/weather/Weather.ts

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
```

- [ ] **Step 2: 写测试**

```ts
// src/domain/weather/Weather.test.ts
import { describe, expect, it } from 'vitest'
import { computeWeatherIntensity, type WeatherState } from './Weather'

function makeState(overrides: Partial<WeatherState>): WeatherState {
  return {
    baseWeather: 'sunny',
    previousWeather: 'sunny',
    transitionProgress: 1,
    windLevel: 'calm',
    season: 'spring',
    daylight: 1,
    rainbowActive: false,
    rainbowRemainingSeconds: 0,
    ...overrides,
  }
}

describe('computeWeatherIntensity', () => {
  it('returns transitionProgress when the target weather is the current one', () => {
    const state = makeState({ baseWeather: 'rain', previousWeather: 'sunny', transitionProgress: 0.4 })
    expect(computeWeatherIntensity(state, 'rain')).toBeCloseTo(0.4)
  })

  it('returns the fade-out complement when the target weather is the previous one', () => {
    const state = makeState({ baseWeather: 'sunny', previousWeather: 'rain', transitionProgress: 0.4 })
    expect(computeWeatherIntensity(state, 'rain')).toBeCloseTo(0.6)
  })

  it('returns 0 when the target weather is neither current nor previous', () => {
    const state = makeState({ baseWeather: 'sunny', previousWeather: 'cloudy', transitionProgress: 0.5 })
    expect(computeWeatherIntensity(state, 'rain')).toBe(0)
  })
})
```

- [ ] **Step 3: 运行测试确认通过**

Run: `npx vitest run src/domain/weather/Weather.test.ts`
Expected: 3 个测试全部 PASS。

- [ ] **Step 4: 提交**

```bash
git add src/domain/weather/Weather.ts src/domain/weather/Weather.test.ts
git commit -m "feat(weather): add weather domain types and intensity helper"
```

---

### Task 2: `WeatherSystem` 状态机

**Files:**
- Create: `src/systems/weather/WeatherSystem.ts`
- Test: `src/systems/weather/WeatherSystem.test.ts`

**Interfaces:**
- Consumes: `BaseWeather`、`WindLevel`、`Season`、`SEASONS`、`WIND_LEVELS`、`BASE_WEATHERS`、`DEFAULT_WIND_WEIGHTS`、`WeatherPalette`、`WeatherState`、`WeatherSaveState`（Task 1）。
- Produces: `class WeatherSystem`，构造函数 `constructor(palette: WeatherPalette, random: () => number = Math.random, options: WeatherSystemOptions = {})`；方法 `update(deltaSeconds: number, elapsedGameSeconds: number): void`、`getState(): WeatherState`、`getSnapshot(): WeatherSaveState`、`restore(state: WeatherSaveState): void`、只读 getter `dayLengthSeconds: number`。后续 Task 4（Game.ts 接入）、Task 12（烟花）都依赖这些精确签名。

- [ ] **Step 1: 写状态机实现**

```ts
// src/systems/weather/WeatherSystem.ts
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

  private computeDaylight(): number {
    const dayLength = this.options.dayLengthSeconds
    const dayFraction = ((this.elapsedGameSeconds % dayLength) + dayLength) % dayLength / dayLength
    const hour = dayFraction * 24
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
      season: SEASONS[this.seasonIndex],
      daylight: this.computeDaylight(),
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
    const cloned = structuredClone(state)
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
  return entries[entries.length - 1][0]
}

function normalizeRandom(value: number): number {
  return Math.min(Math.max(value, 0), 0.9999999999999999)
}

function randomBetween(min: number, max: number, random: () => number): number {
  return min + normalizeRandom(random()) * (max - min)
}
```

- [ ] **Step 2: 写测试**

```ts
// src/systems/weather/WeatherSystem.test.ts
import { describe, expect, it } from 'vitest'
import { WeatherSystem } from './WeatherSystem'
import type { WeatherPalette } from '../../domain/weather/Weather'

const palette: WeatherPalette = {
  sky: {
    sunny: { day: 0xffffff, night: 0x000010 },
    cloudy: { day: 0xcccccc, night: 0x000010 },
    rain: { day: 0x888888, night: 0x000010 },
    fog: { day: 0xdddddd, night: 0x000010 },
  },
  fogDensity: { sunny: 0.005, cloudy: 0.008, rain: 0.015, fog: 0.05 },
  sunIntensity: { sunny: 3, cloudy: 2, rain: 1.2, fog: 0.8 },
  weatherWeights: { sunny: 1, cloudy: 0, rain: 0, fog: 0 },
}

describe('WeatherSystem', () => {
  it('starts sunny/calm/spring and stays there without ticking', () => {
    const system = new WeatherSystem(palette, () => 0)
    const state = system.getState()
    expect(state.baseWeather).toBe('sunny')
    expect(state.windLevel).toBe('calm')
    expect(state.season).toBe('spring')
  })

  it('transitions to the only non-zero weighted weather once the timer elapses', () => {
    const rainOnlyPalette: WeatherPalette = {
      ...palette,
      weatherWeights: { sunny: 0, cloudy: 0, rain: 1, fog: 0 },
    }
    const system = new WeatherSystem(rainOnlyPalette, () => 0.5, { minWeatherDurationSeconds: 10, maxWeatherDurationSeconds: 10 })
    system.update(10, 10)
    expect(system.getState().baseWeather).toBe('rain')
    expect(system.getState().previousWeather).toBe('sunny')
  })

  it('advances transitionProgress smoothly after a weather change', () => {
    const rainOnlyPalette: WeatherPalette = {
      ...palette,
      weatherWeights: { sunny: 0, cloudy: 0, rain: 1, fog: 0 },
    }
    const system = new WeatherSystem(rainOnlyPalette, () => 0.5, {
      minWeatherDurationSeconds: 10,
      maxWeatherDurationSeconds: 10,
      transitionDurationSeconds: 4,
    })
    system.update(10, 10)
    system.update(2, 12)
    expect(system.getState().transitionProgress).toBeCloseTo(0.5)
  })

  it('advances season after seasonLengthDays worth of game time', () => {
    const system = new WeatherSystem(palette, () => 0, {
      dayLengthSeconds: 100,
      seasonLengthDays: 2,
    })
    system.update(199, 199)
    expect(system.getState().season).toBe('spring')
    system.update(2, 201)
    expect(system.getState().season).toBe('summer')
  })

  it('round-trips through getSnapshot/restore including a JSON hop', () => {
    const system = new WeatherSystem(palette, () => 0.5, { minWeatherDurationSeconds: 5, maxWeatherDurationSeconds: 5 })
    system.update(6, 6)
    const snapshot = JSON.parse(JSON.stringify(system.getSnapshot()))
    const restored = new WeatherSystem(palette, () => 0)
    restored.restore(snapshot)
    expect(restored.getSnapshot()).toEqual(system.getSnapshot())
  })

  it('rejects an unknown baseWeather on restore', () => {
    const system = new WeatherSystem(palette)
    expect(() =>
      system.restore({
        baseWeather: 'blizzard' as never,
        stateElapsedSeconds: 0,
        nextTransitionInSeconds: 10,
        windLevel: 'calm',
        seasonIndex: 0,
        seasonElapsedDays: 0,
      }),
    ).toThrow()
  })
})
```

- [ ] **Step 3: 运行测试确认通过**

Run: `npx vitest run src/systems/weather/WeatherSystem.test.ts`
Expected: 全部 PASS。

- [ ] **Step 4: 提交**

```bash
git add src/systems/weather/WeatherSystem.ts src/systems/weather/WeatherSystem.test.ts
git commit -m "feat(weather): add WeatherSystem state machine"
```

---

### Task 3: 存档 schema 加法式扩展（V4 → V5）

**Files:**
- Modify: `src/save/GameSave.ts`
- Modify: `src/save/GameSaveMigration.ts`
- Test: `src/save/GameSaveMigration.test.ts`（如已存在同名测试文件，在其中追加 `describe` 块；否则新建）

**Interfaces:**
- Consumes: `WeatherSaveState`（Task 1）。
- Produces: `CURRENT_GAME_SAVE_VERSION = 5`，`GameSave.weather: WeatherSaveState` 字段，`createGameSave` 的 `weather` 可选输入默认值。Task 4（Game.ts 接入）依赖这些。

- [ ] **Step 1: 修改 `GameSave.ts`**

把 `export const CURRENT_GAME_SAVE_VERSION = 4 as const` 改为 `5`；接口改名 `GameSaveV4` → `GameSaveV5`；新增字段与默认值：

```ts
import type { WeatherSaveState } from '../domain/weather/Weather'
```

在 `GameSaveV5`（原 `GameSaveV4`）里追加一行：

```ts
  weather: WeatherSaveState
```

`CreateGameSaveInput` 的 `Omit` 列表追加 `'weather'`，并追加可选字段：

```ts
  weather?: WeatherSaveState
```

`createGameSave` 里追加默认值（与 `maintenance` 的默认值风格一致）：

```ts
    weather: input.weather ?? {
      baseWeather: 'sunny',
      stateElapsedSeconds: 0,
      nextTransitionInSeconds: 90,
      windLevel: 'calm',
      seasonIndex: 0,
      seasonElapsedDays: 0,
    },
```

`validateGameSave` 在校验 `events`/`maintenance` 的那个 `if` 块里追加 `!isRecord(value.weather)`：

```ts
  if (
    !isRecord(value.progression) ||
    !isRecord(value.events) ||
    !isRecord(value.maintenance) ||
    !isRecord(value.weather)
  ) {
    throw new TypeError('M3 存档状态无效')
  }
```

`export type GameSave = GameSaveV5`。

- [ ] **Step 2: 修改 `GameSaveMigration.ts`**

`migrateGameSave` 的 dispatcher 追加一行 `if (version === 4) return migrateV4(value)`（放在 `migrateV3` 判断之后）：

```ts
  if (version === 3) return migrateV3(value)
  if (version === 4) return migrateV4(value)
```

新增 `migrateV4` 函数（紧跟在 `migrateV3` 后面）：

```ts
function migrateV4(value: Record<string, unknown>): GameSave {
  const migrated = {
    ...value,
    version: CURRENT_GAME_SAVE_VERSION,
    weather: {
      baseWeather: 'sunny',
      stateElapsedSeconds: 0,
      nextTransitionInSeconds: 90,
      windLevel: 'calm',
      seasonIndex: 0,
      seasonElapsedDays: 0,
    },
  }
  validateGameSave(migrated)
  return structuredClone(migrated)
}
```

原来 `migrateV3` 结尾的 `version: CURRENT_GAME_SAVE_VERSION` 会变成不正确（它现在应该产出 version 4 再转交 `migrateV4`），把 `migrateV3` 的返回值改成调用 `migrateV4`：

```ts
function migrateV3(value: Record<string, unknown>): GameSave {
  const migrated = {
    ...value,
    version: 4,
    decorations: [],
    facilitySkinSelections: {},
    completedZonePackIds: [],
  }
  return migrateV4(migrated)
}
```

- [ ] **Step 3: 写迁移测试**

```ts
// src/save/GameSaveMigration.test.ts
import { describe, expect, it } from 'vitest'
import { migrateGameSave } from './GameSaveMigration'
import { CURRENT_GAME_SAVE_VERSION } from './GameSave'

function v4Fixture(): Record<string, unknown> {
  return {
    version: 4,
    themeId: 'sydney',
    themeVersion: 1,
    initialSceneVersion: 1,
    savedAt: new Date().toISOString(),
    resources: { coins: 100, happyStars: 0 },
    facilities: [],
    roads: [],
    missions: {},
    visitors: [],
    statistics: { elapsedGameSeconds: 0, totalVisitors: 0, completedRides: 0, totalRevenue: 0 },
    progression: {
      happyStars: 0,
      experience: 0,
      parkLevel: 1,
      unlockedFacilityIds: [],
      freeBuildUnlocked: false,
      claimedRewardIds: [],
    },
    events: {
      elapsedSeconds: 0,
      nextEventInSeconds: 120,
      nextEventSequence: 1,
      activeEvents: [],
      history: [],
      cooldowns: {},
    },
    maintenance: { elapsedSeconds: 0, faults: [] },
    decorations: [],
    facilitySkinSelections: {},
    completedZonePackIds: [],
  }
}

describe('migrateGameSave weather field', () => {
  it('backfills a default sunny/calm/spring weather state for a V4 save', () => {
    const migrated = migrateGameSave(v4Fixture())
    expect(migrated.version).toBe(CURRENT_GAME_SAVE_VERSION)
    expect(migrated.weather).toEqual({
      baseWeather: 'sunny',
      stateElapsedSeconds: 0,
      nextTransitionInSeconds: 90,
      windLevel: 'calm',
      seasonIndex: 0,
      seasonElapsedDays: 0,
    })
  })

  it('passes through an already-current save unchanged', () => {
    const current = { ...v4Fixture(), version: CURRENT_GAME_SAVE_VERSION, weather: {
      baseWeather: 'rain',
      stateElapsedSeconds: 12,
      nextTransitionInSeconds: 30,
      windLevel: 'gusty',
      seasonIndex: 2,
      seasonElapsedDays: 1.5,
    } }
    const migrated = migrateGameSave(current)
    expect(migrated.weather.baseWeather).toBe('rain')
  })
})
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/save/GameSaveMigration.test.ts`
Expected: 全部 PASS。若仓库已有其他 `GameSave`/迁移相关测试文件，额外运行 `npx vitest run src/save/` 确认没有被这次改动破坏。

- [ ] **Step 5: 提交**

```bash
git add src/save/GameSave.ts src/save/GameSaveMigration.ts src/save/GameSaveMigration.test.ts
git commit -m "feat(save): extend GameSave to v5 with a weather field"
```

---

### Task 4: 主题调色板契约 + 三主题数据

**Files:**
- Modify: `src/themes/types.ts`
- Create: `src/themes/sydney/sydneyWeather.ts`
- Create: `src/themes/guangzhou/guangzhouWeather.ts`
- Create: `src/themes/paris/parisWeather.ts`
- Modify: `src/themes/sydney/sydneyTheme.ts`
- Modify: `src/themes/guangzhou/guangzhouTheme.ts`
- Modify: `src/themes/paris/parisTheme.ts`
- Test: `src/themes/validateThemePack.test.ts`（追加用例；若不存在同名文件先用 `ls src/themes/*.test.ts` 确认再决定新建还是追加）

**Interfaces:**
- Consumes: `WeatherPalette`（Task 1）。
- Produces: `ThemePack.weatherPalette: WeatherPalette`，三个具体主题的调色板常量 `sydneyWeatherPalette`、`guangzhouWeatherPalette`、`parisWeatherPalette`。Task 6（SceneManager）、Task 5（Game.ts）依赖这个字段一定存在。

- [ ] **Step 1: 在 `ThemePack` 里新增字段**

在 `src/themes/types.ts` 顶部 import 区加入：

```ts
import type { WeatherPalette } from '../domain/weather/Weather'
```

在 `ThemePack` 接口（194-209 行附近）里，`events` 字段后面追加：

```ts
  weatherPalette: WeatherPalette
```

- [ ] **Step 2: 写悉尼调色板**

```ts
// src/themes/sydney/sydneyWeather.ts
import type { WeatherPalette } from '../../domain/weather/Weather'

export const sydneyWeatherPalette: WeatherPalette = {
  sky: {
    sunny: { day: 0x9adcf7, night: 0x0d1a33 },
    cloudy: { day: 0xb9cdd6, night: 0x111c30 },
    rain: { day: 0x8a9aa6, night: 0x0c1420 },
    fog: { day: 0xcdd7dc, night: 0x141b26 },
  },
  fogDensity: { sunny: 0.0045, cloudy: 0.0065, rain: 0.013, fog: 0.05 },
  sunIntensity: { sunny: 3.2, cloudy: 2, rain: 1.2, fog: 0.85 },
  weatherWeights: { sunny: 0.55, cloudy: 0.25, rain: 0.12, fog: 0.08 },
  seasonTint: {
    spring: 0xffffff,
    summer: 0xfdf4e0,
    autumn: 0xf2c98a,
    winter: 0xd7e2e8,
  },
}
```

- [ ] **Step 3: 写广州调色板**

```ts
// src/themes/guangzhou/guangzhouWeather.ts
import type { WeatherPalette } from '../../domain/weather/Weather'

export const guangzhouWeatherPalette: WeatherPalette = {
  sky: {
    sunny: { day: 0xa8d9ee, night: 0x101f36 },
    cloudy: { day: 0xc0d6de, night: 0x131f30 },
    rain: { day: 0x8fa0ab, night: 0x0d1622 },
    fog: { day: 0xd6dee0, night: 0x18202a },
  },
  fogDensity: { sunny: 0.0045, cloudy: 0.007, rain: 0.014, fog: 0.06 },
  sunIntensity: { sunny: 3.2, cloudy: 2, rain: 1.2, fog: 0.8 },
  weatherWeights: { sunny: 0.5, cloudy: 0.22, rain: 0.13, fog: 0.15 },
  seasonTint: {
    spring: 0xffffff,
    summer: 0xfaf0d8,
    autumn: 0xecc487,
    winter: 0xd2dee2,
  },
}
```

- [ ] **Step 4: 写巴黎调色板（更容易下雨）**

```ts
// src/themes/paris/parisWeather.ts
import type { WeatherPalette } from '../../domain/weather/Weather'

export const parisWeatherPalette: WeatherPalette = {
  sky: {
    sunny: { day: 0xc7ddea, night: 0x141c2e },
    cloudy: { day: 0xc5cdd2, night: 0x161c28 },
    rain: { day: 0x94a0aa, night: 0x0f151f },
    fog: { day: 0xd8dcdd, night: 0x1a1e26 },
  },
  fogDensity: { sunny: 0.0045, cloudy: 0.007, rain: 0.015, fog: 0.055 },
  sunIntensity: { sunny: 3, cloudy: 1.8, rain: 1.1, fog: 0.8 },
  weatherWeights: { sunny: 0.35, cloudy: 0.3, rain: 0.25, fog: 0.1 },
  seasonTint: {
    spring: 0xffffff,
    summer: 0xfaf2df,
    autumn: 0xe8b978,
    winter: 0xd9e0e4,
  },
}
```

- [ ] **Step 5: 在三个 `xxxTheme.ts` 里接入调色板**

在 `src/themes/sydney/sydneyTheme.ts` 顶部加 `import { sydneyWeatherPalette } from './sydneyWeather'`，在返回的主题对象里、`events` 字段后追加 `weatherPalette: sydneyWeatherPalette,`。对 `guangzhouTheme.ts`/`parisTheme.ts` 做同样的事（对应各自的 import 和常量名）。

- [ ] **Step 6: 类型检查确认三个主题对象仍满足 `ThemePack`**

Run: `npm run typecheck`
Expected: 无报错。如果报"缺少 weatherPalette 属性"，说明某个主题文件遗漏了 Step 5。

- [ ] **Step 7: 提交**

```bash
git add src/themes/types.ts src/themes/sydney/sydneyWeather.ts src/themes/sydney/sydneyTheme.ts \
  src/themes/guangzhou/guangzhouWeather.ts src/themes/guangzhou/guangzhouTheme.ts \
  src/themes/paris/parisWeather.ts src/themes/paris/parisTheme.ts
git commit -m "feat(weather): add weatherPalette contract and per-theme palettes"
```

---

### Task 5: `Game.ts` 接入 `WeatherSystem`（构建、tick、存档）

**Files:**
- Modify: `src/game/Game.ts`

**Interfaces:**
- Consumes: `WeatherSystem`（Task 2）、`theme.weatherPalette`（Task 4）、`GameSave.weather`（Task 3）。
- Produces: `Game` 私有字段 `weatherSystem: WeatherSystem`，供 Task 6 的 `SceneManager.update` 调用消费。

- [ ] **Step 1: 引入 `WeatherSystem` 并声明字段**

在 `src/game/Game.ts` 顶部 import 区（`ParkEventSystem` 那一行附近）加入：

```ts
import { WeatherSystem } from '../systems/weather/WeatherSystem'
```

在类字段区（`private readonly parkEventSystem: ParkEventSystem` 那一行附近）加入：

```ts
  private readonly weatherSystem: WeatherSystem
```

- [ ] **Step 2: 在构造函数里初始化**

在 `this.parkEventSystem = new ParkEventSystem(...)`（现第 239-259 行）语句之后加入：

```ts
    this.weatherSystem = new WeatherSystem(theme.weatherPalette)
```

- [ ] **Step 3: 在 `fixedUpdate` 里驱动并传给 `SceneManager`**

把现有：

```ts
  private fixedUpdate(deltaSeconds: number): void {
    this.sceneManager.update(this.clock.getSnapshot().elapsedGameSeconds)
```

改为：

```ts
  private fixedUpdate(deltaSeconds: number): void {
    const elapsedGameSeconds = this.clock.getSnapshot().elapsedGameSeconds
    this.weatherSystem.update(deltaSeconds, elapsedGameSeconds)
    this.sceneManager.update(elapsedGameSeconds, this.weatherSystem.getState())
```

并删除该方法后面重复的 `this.clock.getSnapshot().elapsedGameSeconds` 调用改为复用局部变量（`visitorSystem.update` 那一行）：

```ts
    this.visitorSystem.update(deltaSeconds, elapsedGameSeconds)
```

（`SceneManager.update` 的第二个参数在 Task 6 才会新增，本任务先按新签名调用，Task 6 完成前 `npm run typecheck` 会报 `SceneManager.update` 参数数量不匹配，这是预期的——务必连续做完 Task 5 和 Task 6 再跑一次 `npm run typecheck` 确认。）

- [ ] **Step 4: 存档读取与写入**

在 `loadGame()` 里，`this.parkEventSystem.restore(save.events)`（现第 431 行）之后加入：

```ts
    this.weatherSystem.restore(save.weather)
```

在 `persistCurrentGame()` 里，`createGameSave({...})` 对象字面量中、`events: this.parkEventSystem.getSnapshot(),` 之后加入：

```ts
        weather: this.weatherSystem.getSnapshot(),
```

- [ ] **Step 5: 提交（先不跑 typecheck，等 Task 6 一起验证）**

```bash
git add src/game/Game.ts
git commit -m "feat(weather): wire WeatherSystem into Game lifecycle"
```

---

### Task 6: `SceneManager` 支持动态天气（`FogExp2` + 挂载 `EnvironmentRenderer`）

**Files:**
- Modify: `src/rendering/SceneManager.ts`
- Create: `src/rendering/environment/EnvironmentRenderer.ts`

**Interfaces:**
- Consumes: `WeatherState`、`WeatherPalette`（Task 1）。
- Produces: `SceneManager.update(elapsedGameSeconds: number, weatherState: WeatherState): void`（新签名）；`class EnvironmentRenderer` 的 `update(state: WeatherState): void`、`dispose(): void`。Task 7（路灯）、Task 8（雨滴）、Task 9（风摆）、Task 10（彩虹）、Task 11（烟花）都会被 `SceneManager` 以同样的方式挂载和驱动，参照本任务的接线方式。

- [ ] **Step 1: 写 `EnvironmentRenderer`**

```ts
// src/rendering/environment/EnvironmentRenderer.ts
import * as THREE from 'three'

import type { WeatherPalette, WeatherState } from '../../domain/weather/Weather'

export class EnvironmentRenderer {
  private readonly currentSky = new THREE.Color()
  private readonly fromSky = new THREE.Color()
  private readonly toSky = new THREE.Color()

  constructor(
    private readonly scene: THREE.Scene,
    private readonly renderer: THREE.WebGLRenderer,
    private readonly hemisphere: THREE.HemisphereLight,
    private readonly sun: THREE.DirectionalLight,
    private readonly palette: WeatherPalette,
  ) {
    this.scene.fog = new THREE.FogExp2(0xffffff, this.palette.fogDensity.sunny)
  }

  update(state: WeatherState): void {
    const progress = clamp01(state.transitionProgress)

    const fromEntry = this.palette.sky[state.previousWeather]
    const toEntry = this.palette.sky[state.baseWeather]
    this.fromSky.set(lerpHex(fromEntry.night, fromEntry.day, state.daylight))
    this.toSky.set(lerpHex(toEntry.night, toEntry.day, state.daylight))
    this.currentSky.copy(this.fromSky).lerp(this.toSky, progress)
    this.scene.background = this.currentSky.clone()

    const fog = this.scene.fog as THREE.FogExp2
    fog.color.copy(this.currentSky)
    fog.density = lerp(
      this.palette.fogDensity[state.previousWeather],
      this.palette.fogDensity[state.baseWeather],
      progress,
    )

    const sunIntensity = lerp(
      this.palette.sunIntensity[state.previousWeather],
      this.palette.sunIntensity[state.baseWeather],
      progress,
    )
    this.sun.intensity = sunIntensity * state.daylight
    this.hemisphere.intensity = 0.6 + state.daylight * 1.5
    this.renderer.toneMappingExposure = 0.72 + state.daylight * 0.28
  }
}

function lerpHex(fromHex: number, toHex: number, t: number): number {
  return new THREE.Color(fromHex).lerp(new THREE.Color(toHex), clamp01(t)).getHex()
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t)
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}
```

- [ ] **Step 2: 改造 `SceneManager`**

把 `hemisphere`/`sun` 从构造函数局部变量提升为类字段，并挂载 `EnvironmentRenderer`。完整替换后的文件：

```ts
// src/rendering/SceneManager.ts
import * as THREE from 'three'

import type { WeatherPalette, WeatherState } from '../domain/weather/Weather'
import type { MapGrid } from '../domain/world/MapGrid'
import type { WorldDefinition, WorldFactory, WorldRuntime } from '../themes/types'
import { EnvironmentRenderer } from './environment/EnvironmentRenderer'
import { GridOverlay } from './GridOverlay'

export class SceneManager {
  readonly scene = new THREE.Scene()
  readonly renderer: THREE.WebGLRenderer
  private readonly world: WorldRuntime
  private readonly gridOverlay: GridOverlay
  private readonly hemisphere: THREE.HemisphereLight
  private readonly sun: THREE.DirectionalLight
  private readonly environmentRenderer: EnvironmentRenderer

  constructor(
    canvas: HTMLCanvasElement,
    mapGrid: MapGrid,
    worldDefinition: Readonly<WorldDefinition>,
    createWorld: WorldFactory,
    weatherPalette: WeatherPalette,
  ) {
    const { environment } = worldDefinition
    this.world = createWorld(worldDefinition)
    this.scene.background = new THREE.Color(environment.backgroundColor)

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.gridOverlay = new GridOverlay(mapGrid, environment.groundSurfaceY)

    this.hemisphere = new THREE.HemisphereLight(0xdaf4ff, 0x557044, 2.1)
    this.sun = new THREE.DirectionalLight(0xfff1cd, 3.2)
    this.sun.position.set(-35, 55, 24)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(1024, 1024)
    this.sun.shadow.camera.left = -70
    this.sun.shadow.camera.right = 70
    this.sun.shadow.camera.top = 70
    this.sun.shadow.camera.bottom = -70
    this.sun.shadow.camera.near = 1
    this.sun.shadow.camera.far = 150

    this.scene.add(this.hemisphere, this.sun, this.world.root, this.gridOverlay.root)

    this.environmentRenderer = new EnvironmentRenderer(
      this.scene,
      this.renderer,
      this.hemisphere,
      this.sun,
      weatherPalette,
    )
  }

  update(elapsedGameSeconds: number, weatherState: WeatherState): void {
    this.world.update(elapsedGameSeconds)
    this.environmentRenderer.update(weatherState)
  }

  render(camera: THREE.Camera): void {
    this.renderer.render(this.scene, camera)
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.renderer.setPixelRatio(pixelRatio)
    this.renderer.setSize(width, height, false)
  }

  setGridVisible(visible: boolean): void {
    this.gridOverlay.setVisible(visible)
  }

  dispose(): void {
    this.gridOverlay.dispose()
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      object.geometry.dispose()
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      materials.forEach((material) => material.dispose())
    })
    this.world.dispose()
    this.renderer.dispose()
  }
}
```

- [ ] **Step 3: 更新 `Game.ts` 里的 `SceneManager` 构造调用**

把 `src/game/Game.ts` 第 147 行：

```ts
    this.sceneManager = new SceneManager(canvas, this.mapGrid, world, theme.createWorld)
```

改为：

```ts
    this.sceneManager = new SceneManager(
      canvas,
      this.mapGrid,
      world,
      theme.createWorld,
      theme.weatherPalette,
    )
```

- [ ] **Step 4: 类型检查**

Run: `npm run typecheck`
Expected: 无报错（这一步会同时验证 Task 5 遗留的签名不匹配已解决）。

- [ ] **Step 5: 真实浏览器手动验证**

Run: `npm run dev`，打开任意主题存档，观察画面在几分钟内天空色是否随时间/天气缓慢变化（可以临时把 `WeatherSystem` 构造时的 `minWeatherDurationSeconds`/`maxWeatherDurationSeconds` 调小来加速观察，验证后记得改回默认值再提交）。确认控制台没有 Three.js 报错。

- [ ] **Step 6: 提交**

```bash
git add src/rendering/SceneManager.ts src/rendering/environment/EnvironmentRenderer.ts src/game/Game.ts
git commit -m "feat(weather): drive sky/fog/light from WeatherState via EnvironmentRenderer"
```

---

### Task 7: 路灯自发光（三主题灯泡打标签 + `StreetlightGlowController`）

**Files:**
- Modify: `src/themes/sydney/createSydneyWorld.ts:304`
- Modify: `src/themes/guangzhou/createGuangzhouWorld.ts:325-329`
- Modify: `src/themes/paris/createParisWorld.ts:327-331`
- Create: `src/rendering/environment/StreetlightGlowController.ts`
- Modify: `src/rendering/SceneManager.ts`

**Interfaces:**
- Consumes: 场景里 `userData.isLampBulb === true` 的 `THREE.Mesh`/`THREE.InstancedMesh`。
- Produces: `class StreetlightGlowController`，`update(daylight: number): void`、`dispose(): void`。

- [ ] **Step 1: 给三个主题的灯泡 mesh 打标签**

`src/themes/sydney/createSydneyWorld.ts` 第 304 行：

```ts
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.31, 7, 5), sharedMaterials.lampGlow)
```

改为：

```ts
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.31, 7, 5), sharedMaterials.lampGlow)
    bulb.userData.isLampBulb = true
```

`src/themes/guangzhou/createGuangzhouWorld.ts` 第 325-329 行的 `bulbs` 是 `InstancedMesh`，在其创建语句后追加一行：

```ts
  const bulbs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.32, 7, 5),
    materials.lampGlow,
    positions.length,
  )
  bulbs.userData.isLampBulb = true
```

`src/themes/paris/createParisWorld.ts` 第 327-331 行：

```ts
      const light = new THREE.Mesh(
        new THREE.SphereGeometry(0.25, 8, 6),
        new THREE.MeshStandardMaterial({ color: 0xffd791, emissive: 0x5c3510 }),
      )
      light.position.set(x, groundY + 3.23, z)
```

改为：

```ts
      const light = new THREE.Mesh(
        new THREE.SphereGeometry(0.25, 8, 6),
        new THREE.MeshStandardMaterial({
          color: 0xffd791,
          emissive: 0x5c3510,
          emissiveIntensity: 1,
        }),
      )
      light.userData.isLampBulb = true
      light.position.set(x, groundY + 3.23, z)
```

- [ ] **Step 2: 写 `StreetlightGlowController`**

```ts
// src/rendering/environment/StreetlightGlowController.ts
import * as THREE from 'three'

interface TrackedBulb {
  material: THREE.MeshStandardMaterial
  nightIntensity: number
}

export class StreetlightGlowController {
  private readonly bulbs: TrackedBulb[] = []

  constructor(scene: THREE.Scene) {
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      if (!object.userData.isLampBulb) return
      const material = object.material as THREE.MeshStandardMaterial
      if (this.bulbs.some((bulb) => bulb.material === material)) return
      this.bulbs.push({ material, nightIntensity: material.emissiveIntensity })
    })
  }

  update(daylight: number): void {
    const glow = 1 - Math.min(1, Math.max(0, daylight))
    for (const bulb of this.bulbs) {
      bulb.material.emissiveIntensity = bulb.nightIntensity * glow
    }
  }
}
```

（用 `some((bulb) => bulb.material === material)` 去重，是因为悉尼/广州的灯泡共用同一个 `THREE.MeshStandardMaterial` 实例——多个 mesh 指向同一个材质对象，去重避免重复写入同一个 `nightIntensity` 基准值。）

- [ ] **Step 3: 在 `SceneManager` 里挂载并驱动**

在 `src/rendering/SceneManager.ts` 加入 import：

```ts
import { StreetlightGlowController } from './environment/StreetlightGlowController'
```

新增字段并在构造函数末尾初始化（紧跟 `this.environmentRenderer = new EnvironmentRenderer(...)` 之后）：

```ts
  private readonly streetlightGlowController: StreetlightGlowController
```

```ts
    this.streetlightGlowController = new StreetlightGlowController(this.scene)
```

在 `update` 方法里，`this.environmentRenderer.update(weatherState)` 之后追加：

```ts
    this.streetlightGlowController.update(weatherState.daylight)
```

- [ ] **Step 4: 类型检查 + 浏览器验证**

Run: `npm run typecheck`
Expected: 无报错。

浏览器手动验证：把 `WeatherSystem` 的 `dayLengthSeconds` 临时调小（例如 60），`npm run dev` 观察夜间路灯灯泡是否点亮变亮、白天是否变暗熄灭。验证后改回默认值。

- [ ] **Step 5: 提交**

```bash
git add src/themes/sydney/createSydneyWorld.ts src/themes/guangzhou/createGuangzhouWorld.ts \
  src/themes/paris/createParisWorld.ts src/rendering/environment/StreetlightGlowController.ts \
  src/rendering/SceneManager.ts
git commit -m "feat(weather): fade streetlight glow with the day/night cycle"
```

---

### Task 8: 雨滴粒子 `RainParticles`

**Files:**
- Create: `src/rendering/environment/RainParticles.ts`
- Modify: `src/rendering/SceneManager.ts`

**Interfaces:**
- Consumes: `computeWeatherIntensity`（Task 1）、`WeatherState.windLevel`。
- Produces: `class RainParticles`，`update(deltaSeconds: number, intensity: number, windLevel: WindLevel): void`、`dispose(): void`。

- [ ] **Step 1: 写 `RainParticles`**

```ts
// src/rendering/environment/RainParticles.ts
import * as THREE from 'three'

import type { WindLevel } from '../../domain/weather/Weather'

const WIND_DRIFT: Record<WindLevel, number> = { calm: 0.4, breezy: 1.6, gusty: 3.2 }

export class RainParticles {
  private readonly mesh: THREE.InstancedMesh
  private readonly velocities: Float32Array
  private readonly dummy = new THREE.Object3D()

  constructor(
    private readonly scene: THREE.Scene,
    private readonly groundY: number,
    private readonly radius = 70,
    private readonly maxDrops = 260,
  ) {
    const geometry = new THREE.CylinderGeometry(0.02, 0.02, 0.6, 3)
    const material = new THREE.MeshBasicMaterial({
      color: 0xaecbe0,
      transparent: true,
      opacity: 0.55,
    })
    this.mesh = new THREE.InstancedMesh(geometry, material, maxDrops)
    this.mesh.visible = false
    this.velocities = new Float32Array(maxDrops)
    for (let index = 0; index < maxDrops; index += 1) {
      this.resetDrop(index)
    }
    scene.add(this.mesh)
  }

  private resetDrop(index: number): void {
    const x = (Math.random() * 2 - 1) * this.radius
    const z = (Math.random() * 2 - 1) * this.radius
    const y = this.groundY + 10 + Math.random() * 20
    this.dummy.position.set(x, y, z)
    this.dummy.updateMatrix()
    this.mesh.setMatrixAt(index, this.dummy.matrix)
    this.velocities[index] = 14 + Math.random() * 6
  }

  update(deltaSeconds: number, intensity: number, windLevel: WindLevel): void {
    this.mesh.visible = intensity > 0
    if (intensity <= 0) return
    const activeCount = Math.max(1, Math.floor(this.maxDrops * intensity))
    const drift = WIND_DRIFT[windLevel]
    for (let index = 0; index < activeCount; index += 1) {
      this.mesh.getMatrixAt(index, this.dummy.matrix)
      this.dummy.matrix.decompose(this.dummy.position, this.dummy.quaternion, this.dummy.scale)
      this.dummy.position.y -= this.velocities[index] * deltaSeconds
      this.dummy.position.x += drift * deltaSeconds
      if (this.dummy.position.y < this.groundY) {
        this.resetDrop(index)
        continue
      }
      this.dummy.updateMatrix()
      this.mesh.setMatrixAt(index, this.dummy.matrix)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }

  dispose(): void {
    this.scene.remove(this.mesh)
    this.mesh.geometry.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
  }
}
```

- [ ] **Step 2: 在 `SceneManager` 里挂载并驱动**

`SceneManager` 目前的 `update` 只有 `elapsedGameSeconds`/`weatherState`，没有 `deltaSeconds`。给 `update` 方法新增第三个参数 `deltaSeconds: number`，并同步修改 `Game.ts` 的调用点。

`src/rendering/SceneManager.ts` 加入 import：

```ts
import { computeWeatherIntensity } from '../domain/weather/Weather'
import { RainParticles } from './environment/RainParticles'
```

新增字段：

```ts
  private readonly rainParticles: RainParticles
```

在构造函数末尾初始化（`groundSurfaceY` 用 `environment.groundSurfaceY`）：

```ts
    this.rainParticles = new RainParticles(this.scene, environment.groundSurfaceY)
```

`update` 方法签名与实现改为：

```ts
  update(elapsedGameSeconds: number, deltaSeconds: number, weatherState: WeatherState): void {
    this.world.update(elapsedGameSeconds)
    this.environmentRenderer.update(weatherState)
    this.streetlightGlowController.update(weatherState.daylight)
    this.rainParticles.update(
      deltaSeconds,
      computeWeatherIntensity(weatherState, 'rain'),
      weatherState.windLevel,
    )
  }
```

`dispose()` 方法里，`this.world.dispose()` 之前追加：

```ts
    this.rainParticles.dispose()
```

- [ ] **Step 3: 更新 `Game.ts` 的调用点**

把 `src/game/Game.ts` 的 `fixedUpdate` 里（Task 5 已改过）：

```ts
    this.sceneManager.update(elapsedGameSeconds, this.weatherSystem.getState())
```

改为：

```ts
    this.sceneManager.update(elapsedGameSeconds, deltaSeconds, this.weatherSystem.getState())
```

- [ ] **Step 4: 类型检查 + 浏览器验证**

Run: `npm run typecheck`
Expected: 无报错。

浏览器验证：临时把某主题调色板的 `weatherWeights.rain` 设成 `1`、其余设成 `0`（验证完记得改回来），`npm run dev` 确认下雨时能看到雨滴粒子从天而降、天气切走后雨滴消失。

- [ ] **Step 5: 提交**

```bash
git add src/rendering/environment/RainParticles.ts src/rendering/SceneManager.ts src/game/Game.ts
git commit -m "feat(weather): add pooled rain particle effect"
```

---

### Task 9: 风摆 `WindSwayController`（三主题植被打标签）

**Files:**
- Modify: `src/themes/sydney/createSydneyWorld.ts:286`
- Modify: `src/themes/guangzhou/createGuangzhouWorld.ts:266`（`lingnan-vegetation` 分组，实际行号以 `register(new THREE.Group(), 'lingnan-vegetation')` 所在函数的 `return group` 为准）
- Modify: `src/themes/paris/createParisWorld.ts:181`（`paris-street-trees` 分组）
- Create: `src/rendering/environment/WindSwayController.ts`
- Modify: `src/rendering/SceneManager.ts`

**Interfaces:**
- Consumes: `WeatherState.windLevel`。
- Produces: `class WindSwayController`，`update(deltaSeconds: number, windLevel: WindLevel): void`。

- [ ] **Step 1: 给三个主题的植被分组打标签**

在 `src/themes/sydney/createSydneyWorld.ts` 第 286 行 `return registerSceneElement(group, 'sydney-vegetation')` 之前插入一行：

```ts
  group.userData.isSwayGroup = true
  return registerSceneElement(group, 'sydney-vegetation')
```

在 `src/themes/guangzhou/createGuangzhouWorld.ts` 里创建 `lingnan-vegetation` 分组的函数末尾（`return group` 之前）加入同样一行 `group.userData.isSwayGroup = true`。

在 `src/themes/paris/createParisWorld.ts` 第 181 行 `const root = register(new THREE.Group(), 'paris-street-trees')` 之后加入：

```ts
  root.userData.isSwayGroup = true
```

- [ ] **Step 2: 写 `WindSwayController`**

```ts
// src/rendering/environment/WindSwayController.ts
import * as THREE from 'three'

import type { WindLevel } from '../../domain/weather/Weather'

const WIND_SWAY_AMPLITUDE: Record<WindLevel, number> = { calm: 0.01, breezy: 0.035, gusty: 0.07 }

export class WindSwayController {
  private readonly targets: THREE.Object3D[] = []
  private elapsedSeconds = 0

  constructor(scene: THREE.Scene) {
    scene.traverse((object) => {
      if (!object.userData.isSwayGroup) return
      this.targets.push(...object.children)
    })
  }

  update(deltaSeconds: number, windLevel: WindLevel): void {
    this.elapsedSeconds += deltaSeconds
    const amplitude = WIND_SWAY_AMPLITUDE[windLevel]
    this.targets.forEach((target, index) => {
      const phase = index * 0.37
      target.rotation.z = Math.sin(this.elapsedSeconds * 1.6 + phase) * amplitude
    })
  }
}
```

- [ ] **Step 3: 在 `SceneManager` 里挂载并驱动**

加入 import `import { WindSwayController } from './environment/WindSwayController'`，新增字段 `private readonly windSwayController: WindSwayController`，构造函数末尾初始化 `this.windSwayController = new WindSwayController(this.scene)`。

`update` 方法里追加一行：

```ts
    this.windSwayController.update(deltaSeconds, weatherState.windLevel)
```

- [ ] **Step 4: 类型检查 + 浏览器验证**

Run: `npm run typecheck`
Expected: 无报错。

浏览器验证：临时把某主题调色板加一个 `windWeights: { calm: 0, breezy: 0, gusty: 1 }`（验证完删除），确认树木/灌木有轻微摇摆，且不同树的摆动相位不完全同步（不会看起来像整片一起生硬抖动）。

- [ ] **Step 5: 提交**

```bash
git add src/themes/sydney/createSydneyWorld.ts src/themes/guangzhou/createGuangzhouWorld.ts \
  src/themes/paris/createParisWorld.ts src/rendering/environment/WindSwayController.ts \
  src/rendering/SceneManager.ts
git commit -m "feat(weather): sway vegetation groups with wind level"
```

---

### Task 10: 彩虹效果 `RainbowEffect`

**Files:**
- Create: `src/rendering/environment/RainbowEffect.ts`
- Modify: `src/rendering/SceneManager.ts`

**Interfaces:**
- Consumes: `WeatherState.rainbowActive`、`WeatherState.rainbowRemainingSeconds`、`WeatherSystem` 的 `rainbowDurationSeconds`（Task 2 默认值 40，直接在调用处写常量 `40`，与 `WeatherSystem` 的 `DEFAULT_OPTIONS.rainbowDurationSeconds` 保持一致，若后续改了默认值记得同步这里）。
- Produces: `class RainbowEffect`，`update(active: boolean, remainingSeconds: number, totalSeconds: number): void`、`dispose(): void`。

- [ ] **Step 1: 写 `RainbowEffect`**

```ts
// src/rendering/environment/RainbowEffect.ts
import * as THREE from 'three'

const RAINBOW_COLORS = [0xef4444, 0xf59e0b, 0xfacc15, 0x22c55e, 0x3b82f6, 0x8b5cf6]
const FADE_WINDOW_SECONDS = 6

export class RainbowEffect {
  private readonly group = new THREE.Group()
  private readonly meshes: THREE.Mesh[]

  constructor(
    private readonly scene: THREE.Scene,
    groundY: number,
  ) {
    this.meshes = RAINBOW_COLORS.map((color, index) => {
      const radius = 38 + index * 1.4
      const geometry = new THREE.TorusGeometry(radius, 0.5, 6, 48, Math.PI)
      const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0 })
      const mesh = new THREE.Mesh(geometry, material)
      this.group.add(mesh)
      return mesh
    })
    this.group.position.set(0, groundY + 0.1, -60)
    this.group.rotation.x = Math.PI / 2
    this.group.visible = false
    scene.add(this.group)
  }

  update(active: boolean, remainingSeconds: number, totalSeconds: number): void {
    this.group.visible = active
    if (!active) return
    const fadeIn = Math.min(1, (totalSeconds - remainingSeconds) / FADE_WINDOW_SECONDS)
    const fadeOut = Math.min(1, remainingSeconds / FADE_WINDOW_SECONDS)
    const opacity = 0.6 * Math.min(fadeIn, fadeOut)
    this.meshes.forEach((mesh) => {
      ;(mesh.material as THREE.MeshBasicMaterial).opacity = opacity
    })
  }

  dispose(): void {
    this.scene.remove(this.group)
    this.meshes.forEach((mesh) => {
      mesh.geometry.dispose()
      ;(mesh.material as THREE.Material).dispose()
    })
  }
}
```

- [ ] **Step 2: 在 `SceneManager` 里挂载并驱动**

加入 import，新增字段，构造函数末尾用 `environment.groundSurfaceY` 初始化：

```ts
    this.rainbowEffect = new RainbowEffect(this.scene, environment.groundSurfaceY)
```

`update` 方法里追加：

```ts
    this.rainbowEffect.update(weatherState.rainbowActive, weatherState.rainbowRemainingSeconds, 40)
```

`dispose()` 追加 `this.rainbowEffect.dispose()`。

- [ ] **Step 3: 类型检查 + 浏览器验证**

Run: `npm run typecheck`
Expected: 无报错。

浏览器验证：把 `WeatherSystem` 的 `rainbowChance` 临时设为 `1`、`minWeatherDurationSeconds`/`maxWeatherDurationSeconds` 调小加速触发雨天结束，观察雨停转晴时是否出现彩虹弧形并在约 40 秒后淡出。验证后改回默认参数。

- [ ] **Step 4: 提交**

```bash
git add src/rendering/environment/RainbowEffect.ts src/rendering/SceneManager.ts
git commit -m "feat(weather): add fading rainbow effect after rain clears"
```

---

### Task 11: 烟花 `FireworksBurst`

**Files:**
- Create: `src/rendering/environment/FireworksBurst.ts`
- Modify: `src/rendering/SceneManager.ts`

**Interfaces:**
- Consumes: `WeatherState.daylight`、`elapsedGameSeconds`、`WeatherSystem.dayLengthSeconds`（通过 `SceneManager.update` 新增参数传入）。
- Produces: `class FireworksBurst`，`update(deltaSeconds: number, daylight: number, dayIndex: number): void`、`dispose(): void`——每晚（`daylight` 低于阈值且 `dayIndex` 相比上次触发时前进了）自动放一次烟花。

- [ ] **Step 1: 写 `FireworksBurst`**

```ts
// src/rendering/environment/FireworksBurst.ts
import * as THREE from 'three'

const MAX_PARTICLES = 40
const GRAVITY = 9.8
const PARTICLE_LIFETIME_SECONDS = 1.2
const NIGHT_DAYLIGHT_THRESHOLD = 0.15

export class FireworksBurst {
  private readonly pool: THREE.InstancedMesh
  private readonly velocities: THREE.Vector3[] = []
  private readonly lives: number[] = []
  private readonly dummy = new THREE.Object3D()
  private lastTriggeredDayIndex = -1

  constructor(
    private readonly scene: THREE.Scene,
    private readonly groundY: number,
  ) {
    const geometry = new THREE.SphereGeometry(0.18, 5, 4)
    const material = new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.9 })
    this.pool = new THREE.InstancedMesh(geometry, material, MAX_PARTICLES)
    this.pool.visible = false
    for (let index = 0; index < MAX_PARTICLES; index += 1) {
      this.velocities.push(new THREE.Vector3())
      this.lives.push(0)
    }
    scene.add(this.pool)
  }

  update(deltaSeconds: number, daylight: number, dayIndex: number): void {
    if (daylight < NIGHT_DAYLIGHT_THRESHOLD && dayIndex !== this.lastTriggeredDayIndex) {
      this.lastTriggeredDayIndex = dayIndex
      this.burst(new THREE.Vector3(0, this.groundY + 18, -50))
    }

    let anyAlive = false
    for (let index = 0; index < MAX_PARTICLES; index += 1) {
      if (this.lives[index] <= 0) continue
      anyAlive = true
      this.lives[index] -= deltaSeconds
      const velocity = this.velocities[index]
      velocity.y -= GRAVITY * deltaSeconds
      this.pool.getMatrixAt(index, this.dummy.matrix)
      this.dummy.matrix.decompose(this.dummy.position, this.dummy.quaternion, this.dummy.scale)
      this.dummy.position.addScaledVector(velocity, deltaSeconds)
      const scale = Math.max(0, this.lives[index] / PARTICLE_LIFETIME_SECONDS)
      this.dummy.scale.setScalar(scale)
      this.dummy.updateMatrix()
      this.pool.setMatrixAt(index, this.dummy.matrix)
    }
    this.pool.visible = anyAlive
    this.pool.instanceMatrix.needsUpdate = true
  }

  private burst(origin: THREE.Vector3): void {
    for (let index = 0; index < MAX_PARTICLES; index += 1) {
      const angle = Math.random() * Math.PI * 2
      const speed = 6 + Math.random() * 4
      this.velocities[index].set(Math.cos(angle) * speed, 8 + Math.random() * 4, Math.sin(angle) * speed)
      this.lives[index] = PARTICLE_LIFETIME_SECONDS
      this.dummy.position.copy(origin)
      this.dummy.scale.setScalar(1)
      this.dummy.updateMatrix()
      this.pool.setMatrixAt(index, this.dummy.matrix)
    }
  }

  dispose(): void {
    this.scene.remove(this.pool)
    this.pool.geometry.dispose()
    ;(this.pool.material as THREE.Material).dispose()
  }
}
```

- [ ] **Step 2: 在 `SceneManager` 里挂载并驱动**

`SceneManager.update` 需要知道"游戏内第几天"来判断是否已经放过今晚的烟花。给 `update` 新增第四个参数 `dayLengthSeconds: number`：

```ts
  update(
    elapsedGameSeconds: number,
    deltaSeconds: number,
    weatherState: WeatherState,
    dayLengthSeconds: number,
  ): void {
    this.world.update(elapsedGameSeconds)
    this.environmentRenderer.update(weatherState)
    this.streetlightGlowController.update(weatherState.daylight)
    this.rainParticles.update(
      deltaSeconds,
      computeWeatherIntensity(weatherState, 'rain'),
      weatherState.windLevel,
    )
    this.windSwayController.update(deltaSeconds, weatherState.windLevel)
    this.rainbowEffect.update(weatherState.rainbowActive, weatherState.rainbowRemainingSeconds, 40)
    const dayIndex = Math.floor(elapsedGameSeconds / dayLengthSeconds)
    this.fireworksBurst.update(deltaSeconds, weatherState.daylight, dayIndex)
  }
```

加入 import、字段、构造函数初始化（`environment.groundSurfaceY`）与 `dispose()` 追加，方式与前几个控制器一致。

- [ ] **Step 3: 更新 `Game.ts` 的调用点**

```ts
    this.sceneManager.update(
      elapsedGameSeconds,
      deltaSeconds,
      this.weatherSystem.getState(),
      this.weatherSystem.dayLengthSeconds,
    )
```

- [ ] **Step 4: 类型检查 + 浏览器验证**

Run: `npm run typecheck`
Expected: 无报错。

浏览器验证：把 `dayLengthSeconds` 临时调小（如 60），观察每次进入夜晚时是否触发一次烟花绽放，白天不触发，同一晚不会重复触发。验证后改回默认值。

- [ ] **Step 5: 提交**

```bash
git add src/rendering/environment/FireworksBurst.ts src/rendering/SceneManager.ts src/game/Game.ts
git commit -m "feat(weather): add nightly fireworks burst"
```

---

### Task 12: 季节色调 `SeasonTintController`（三主题登记可染色材质）

**Files:**
- Modify: `src/themes/types.ts`（`WorldRuntime` 新增可选字段）
- Modify: `src/themes/sydney/createSydneyWorld.ts`
- Modify: `src/themes/guangzhou/createGuangzhouWorld.ts`
- Modify: `src/themes/paris/createParisWorld.ts`
- Create: `src/rendering/environment/SeasonTintController.ts`
- Modify: `src/rendering/SceneManager.ts`

**Interfaces:**
- Consumes: `WeatherState.season`、`WeatherPalette.seasonTint`。
- Produces: `WorldRuntime.seasonalMaterials?: THREE.MeshStandardMaterial[]`；`class SeasonTintController`，`update(season: Season): void`。

- [ ] **Step 1: `WorldRuntime` 新增可选字段**

在 `src/themes/types.ts` 的 `WorldRuntime` 接口（106-112 行附近）里追加：

```ts
export interface WorldRuntime {
  root: THREE.Group
  update(elapsedGameSeconds: number): void
  dispose(): void
  /** 季节色调要染色的植被/地面共享材质，缺省表示该主题暂不支持季节染色。 */
  seasonalMaterials?: readonly THREE.MeshStandardMaterial[]
}
```

- [ ] **Step 2: 三个主题在 `WorldRuntime` 返回值里附上 `seasonalMaterials`**

在 `src/themes/sydney/createSydneyWorld.ts` 的模块作用域 `sharedMaterials` 里已经有 `foliage`/`shrub` 之类的共享材质（若字段名不同，以文件里实际的键名为准，把所有代表"植被/草地"的 `THREE.MeshStandardMaterial` 收集进数组）。在该文件末尾 `return { root, update, dispose }` 之前追加：

```ts
  const seasonalMaterials = Object.values(sharedMaterials).filter(
    (material): material is THREE.MeshStandardMaterial =>
      material instanceof THREE.MeshStandardMaterial &&
      ['foliage', 'grass', 'shrub'].some((key) => sharedMaterials[key as keyof typeof sharedMaterials] === material),
  )
```

并把返回对象改为：

```ts
  return { root, update, dispose, seasonalMaterials }
```

对 `src/themes/guangzhou/createGuangzhouWorld.ts`（模块作用域 `materials` 对象里有 `grass`/`foliage`/`shrub`/`kapok`）和 `src/themes/paris/createParisWorld.ts` 做同样的事：找到各自代表植被/草地的共享材质集合，在 `WorldRuntime` 返回对象里追加 `seasonalMaterials` 数组。

（如果某个主题的植被材质不是模块级共享变量、而是每次创建都 `new` 出来的一次性实例，先返回一个只含该主题地面材质的数组即可，不必为了这个任务重构成共享材质——季节染色有一部分材质覆盖已经好于完全没有。）

- [ ] **Step 3: 写 `SeasonTintController`**

```ts
// src/rendering/environment/SeasonTintController.ts
import * as THREE from 'three'

import type { Season, WeatherPalette } from '../../domain/weather/Weather'

export class SeasonTintController {
  private readonly baseColors: THREE.Color[]
  private lastSeason: Season | null = null

  constructor(
    private readonly materials: readonly THREE.MeshStandardMaterial[],
    private readonly palette: WeatherPalette,
  ) {
    this.baseColors = materials.map((material) => material.color.clone())
  }

  update(season: Season): void {
    if (season === this.lastSeason) return
    this.lastSeason = season
    const tint = this.palette.seasonTint?.[season]
    if (tint === undefined) return
    const tintColor = new THREE.Color(tint)
    this.materials.forEach((material, index) => {
      material.color.copy(this.baseColors[index]).multiply(tintColor)
    })
  }
}
```

- [ ] **Step 4: 在 `SceneManager` 里挂载并驱动**

加入 import，构造函数里（`this.world = createWorld(worldDefinition)` 之后）：

```ts
    this.seasonTintController = new SeasonTintController(this.world.seasonalMaterials ?? [], weatherPalette)
```

`update` 方法里追加：

```ts
    this.seasonTintController.update(weatherState.season)
```

（`SeasonTintController` 只在季节变化那一帧真正做颜色乘法，其余帧是一次 `===` 比较，几乎零开销，不需要额外的脏检查。）

- [ ] **Step 5: 类型检查 + 浏览器验证**

Run: `npm run typecheck`
Expected: 无报错。

浏览器验证：把 `WeatherSystem` 的 `seasonLengthDays` 临时调到 `0.01`、`dayLengthSeconds` 调小，快速走过四季，观察植被颜色是否随季节切换变化（夏天偏暖黄、秋天偏橙、冬天偏冷灰）。验证后改回默认参数。

- [ ] **Step 6: 提交**

```bash
git add src/themes/types.ts src/themes/sydney/createSydneyWorld.ts \
  src/themes/guangzhou/createGuangzhouWorld.ts src/themes/paris/createParisWorld.ts \
  src/rendering/environment/SeasonTintController.ts src/rendering/SceneManager.ts
git commit -m "feat(weather): tint registered vegetation materials by season"
```

---

### Task 13: 存档兼容性 + 性能回归验证（收尾）

**Files:**
- 无新文件；本任务是验证性任务。

- [ ] **Step 1: 跑全部单元测试**

Run: `npm test`
Expected: 全部 PASS，包括 Task 1-3 新增的测试和现有的 `ParkEventSystem.test.ts` 等全部通过（确认没有破坏现有行为）。

- [ ] **Step 2: 跑 lint 和类型检查**

Run: `npm run lint && npm run typecheck`
Expected: 均无报错。

- [ ] **Step 3: 旧存档迁移的端到端手动验证**

在浏览器里用当前主分支（本功能开发前）打开游戏，正常游玩产生一份 IndexedDB 自动存档（version 4）。切到本功能分支后 `npm run dev` 重新打开同一个存档，确认：
- 游戏正常加载，不报错；
- 天气从晴天/无风/春季开始（因为旧存档没有 `weather` 字段，走 `migrateV4` 默认值）；
- 后续正常继续游玩、再次自动存档后，`weather` 字段已经被正确写入（可以在浏览器 DevTools 的 IndexedDB 面板里查看该记录）。

- [ ] **Step 4: 三主题真实浏览器验收**

依次打开悉尼、广州、巴黎三个主题的新档，各自观察：晴/多云/雨/雾四种天气至少各出现一次、一次风力变化、一次彩虹（雨转晴后）、一次夜间烟花、一次路灯明暗变化、季节色调变化（可临时调小 `seasonLengthDays`/`dayLengthSeconds` 加速观察，验证后必须改回默认值再进行下一步）。确认控制台全程无 Three.js 报错或未捕获异常。

- [ ] **Step 5: 性能验收**

在悉尼主题下用现有的"80 游客同屏"测试路径（若仓库有专门的性能测试脚本或 Playwright 场景，运行它；否则手动在自由建造模式下堆到接近 80 名游客同屏），打开 Chrome Performance 面板录制 10 秒，确认 FPS 稳定在 60 附近，没有因为新增的雨滴/风摆/路灯/烟花/彩虹渲染逻辑造成明显掉帧。如果发现掉帧，优先检查 `RainParticles`/`FireworksBurst` 的 `maxDrops`/`MAX_PARTICLES` 是否需要调低，而不是重新设计架构。

- [ ] **Step 6: 提交（如果前面步骤中有为验证临时调整又忘记改回的参数，在这一步统一核对复原）**

```bash
git status
git diff
```

确认工作区干净（所有临时调试用的参数都已经在各自任务里改回默认值），如果发现遗漏，修正后：

```bash
git add -A
git commit -m "chore(weather): final regression pass for save migration and perf"
```

（如果没有发现任何需要修正的遗漏，这一步不需要产生提交。）

---

## Self-Review Notes

- **Spec 覆盖**：昼夜连续曲线（Task 2/6）、四态天气+权重转移+过渡（Task 2/6）、独立风力轴（Task 2/9）、雨后彩虹（Task 2/10）、季节色调（Task 2/12）、天空/雾/光照插值（Task 6）、路灯自发光（Task 7）、降水粒子（Task 8）、风摆（Task 9）、烟花（Task 11）、存档加法式扩展与迁移（Task 3）、三主题同步（Task 4/7/9/12）、性能与存档回归验收（Task 13）——spec 每一节都能对应到具体任务。音效、玩法数值耦合、极端天气、HUD 图标已在 Global Constraints 里明确排除，未在任何任务中出现。
- **签名一致性**：`SceneManager.update` 的参数在 Task 6/8/11/12 中逐步从 `(elapsedGameSeconds, weatherState)` 演进到最终的 `(elapsedGameSeconds, deltaSeconds, weatherState, dayLengthSeconds)`，每次修改都同步更新了 `Game.ts` 的调用点，已核对最终签名在 Task 11 Step 2/3 和 Task 12 Step 4 之间保持一致（Task 12 只追加方法调用，不改签名）。`WeatherSystem.update(deltaSeconds, elapsedGameSeconds)`、`getState()`、`getSnapshot()`、`restore()` 在 Task 2 定义后，Task 5 的调用与之完全匹配。
- **范围裁剪说明**：spec 中"雾用整体雾浓度提高+可选低透明度飘浮雾片"，本计划只实现了密度提高（`fogDensity`），没有做额外的飘浮雾片精灵——这是为了控制本已很长的计划的实现量而做的合理裁剪，密度提高已经能达成"大雾"的核心视觉目标，若后续觉得不够可以单独加一个任务补飘浮雾片。
