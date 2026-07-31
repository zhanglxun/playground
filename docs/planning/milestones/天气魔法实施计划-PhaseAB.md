# 天气魔法（Phase A + B）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把开发环境专用的天气调试面板升级为正式玩法「天气魔法」，用「可用快乐星」余额消耗施法（每次 1 星），并在教程阶段放开顶部资源栏显示。

**Architecture:** 引入「可用余额 = 累计获得 − 已花费」模型：`ProgressionSystem` 新增 `spentHappyStars` 与 `spendHappyStars`/`getAvailableHappyStars`，累计获得（用于设施解锁与教程「累计 8 颗」指标）保持单调不受花费影响。`WeatherSystem` 新增带锁定计时的 `forceWeather`，锁定 1 个游戏日后自然恢复随机模拟。`Game.castWeatherMagic(overrides, { chargeStars })` 组合两者：正式环境扣星、debug 环境不扣。是否扣星的环境判断放在 `App.tsx` 胶水层（沿用现有 `import.meta.env.DEV` 接线模式），保持 `Game`/`ProgressionSystem`/`WeatherSystem` 纯净可测。

**Tech Stack:** TypeScript · Vite（`import.meta.env.DEV`）· Zustand（`useGameStore`）· Vitest · React（Hud）

## Global Constraints

- 测试运行器：`npx vitest run <path>`；类型检查：`npm run typecheck`。
- 所有 UI 文案用中文，emoji 图标沿用现有资源栏风格（🪙/👨‍👩‍👧/⭐/🧹/🏅）。
- **累计获得快乐星（`ProgressionSystem.happyStars`、`TutorialMissionSystem` 的 `happyStars` 指标）必须保持单调递增**——花费只增加 `spentHappyStars`，绝不回退累计值（否则破坏 Sydney 任务「累计获得 8 颗快乐星星」[sydneyMissions.ts:218](../../../src/themes/sydney/sydneyMissions.ts) 与设施解锁门槛 [Progression.ts:32](../../../src/domain/progression/Progression.ts)）。
- 存档向后兼容：`ProgressionSnapshot.spentHappyStars` 为可选字段，旧存档缺失时默认 `0`（可用余额 = 累计获得）。
- 天气魔法锁定时长 = `weatherSystem.dayLengthSeconds`（默认 600s，一个游戏日）。
- 施法开启门槛：正式环境「可用余额 ≥ 1」；debug 环境无限制、不扣星。锁定态 **不入存档**（MVP，读档回到随机模拟）。

---

## File Structure

| 文件 | 职责 | 变更 |
|---|---|---|
| `src/domain/progression/Progression.ts` | 成长数据类型 | `ProgressionSnapshot` 增加可选 `spentHappyStars` |
| `src/systems/progression/ProgressionSystem.ts` | 成长/经济逻辑 | 新增 `spentHappyStars`、`spendHappyStars`、`getAvailableHappyStars`；快照读写该字段 |
| `src/systems/weather/WeatherSystem.ts` | 天气模拟 | 新增 `forceWeather(overrides, lockSeconds)` + 锁定计时 |
| `src/game/Game.ts` | 游戏聚合 | 新增 `castWeatherMagic`；抽取 `applyHourOfDay`；`publishProgression` 发布可用余额 |
| `src/store/gameStore.ts` | UI 状态 | 新增 `availableHappyStars`；`setProgression` 携带该值 |
| `src/ui/Hud.tsx` | 顶部 HUD | 教程放开资源栏；⭐ 显示可用余额；🪄 天气魔法按钮 + 弹出面板 |
| `src/app/App.tsx` | 装配胶水 | 接线 `onCastWeatherMagic`，按环境决定是否扣星 |
| `src/styles/global.css` | 样式 | 天气魔法按钮 + 弹出面板样式 |

---

## Task 1: ProgressionSystem — 可用余额与扣星

**Files:**
- Modify: `src/domain/progression/Progression.ts:20-27`（`ProgressionSnapshot`）
- Modify: `src/systems/progression/ProgressionSystem.ts`
- Test: `src/systems/progression/ProgressionSystem.test.ts`

**Interfaces:**
- Produces:
  - `ProgressionSystem.getAvailableHappyStars(): number` — 累计获得 − 已花费
  - `ProgressionSystem.spendHappyStars(count: number): boolean` — 余额足够则扣减返回 `true`，否则不扣返回 `false`
  - `ProgressionSnapshot.spentHappyStars?: number`

- [ ] **Step 1: 写失败测试**

在 `src/systems/progression/ProgressionSystem.test.ts` 末尾追加：

```typescript
describe('ProgressionSystem 可用余额与扣星', () => {
  it('初始可用余额为 0', () => {
    const system = new ProgressionSystem()
    expect(system.getAvailableHappyStars()).toBe(0)
  })

  it('花费后可用余额下降但累计获得不变', () => {
    const system = new ProgressionSystem()
    system.claimReward('r1', { happyStars: 3 })
    expect(system.getAvailableHappyStars()).toBe(3)

    expect(system.spendHappyStars(1)).toBe(true)
    expect(system.getAvailableHappyStars()).toBe(2)
    // 累计获得（设施解锁/教程指标用）不受花费影响
    expect(system.getSnapshot().happyStars).toBe(3)
    expect(system.getSnapshot().spentHappyStars).toBe(1)
  })

  it('余额不足时拒绝扣减且不改变状态', () => {
    const system = new ProgressionSystem()
    system.claimReward('r1', { happyStars: 1 })
    system.spendHappyStars(1)
    expect(system.getAvailableHappyStars()).toBe(0)
    expect(system.spendHappyStars(1)).toBe(false)
    expect(system.getAvailableHappyStars()).toBe(0)
  })

  it('花费金额必须为正整数', () => {
    const system = new ProgressionSystem()
    system.claimReward('r1', { happyStars: 5 })
    expect(() => system.spendHappyStars(0)).toThrow(RangeError)
    expect(() => system.spendHappyStars(-1)).toThrow(RangeError)
    expect(() => system.spendHappyStars(1.5)).toThrow(RangeError)
  })

  it('花费后不会反锁已解锁设施', () => {
    const system = new ProgressionSystem()
    // ferris-wheel 需 3 星 + 2 级；给足经验与星星
    system.claimReward('r1', { happyStars: 3, experience: 100 })
    expect(system.isFacilityUnlocked('ferris-wheel')).toBe(true)
    system.spendHappyStars(3)
    expect(system.isFacilityUnlocked('ferris-wheel')).toBe(true)
  })

  it('快照可携带并恢复 spentHappyStars；旧快照缺失时默认 0', () => {
    const system = new ProgressionSystem()
    system.claimReward('r1', { happyStars: 4 })
    system.spendHappyStars(1)
    const snapshot = system.serialize()
    expect(snapshot.spentHappyStars).toBe(1)

    const restored = new ProgressionSystem()
    restored.restore(snapshot)
    expect(restored.getAvailableHappyStars()).toBe(3)

    // 旧存档无 spentHappyStars 字段
    const legacy = new ProgressionSystem()
    const { spentHappyStars, ...legacySnapshot } = snapshot
    void spentHappyStars
    legacy.restore(legacySnapshot as typeof snapshot)
    expect(legacy.getAvailableHappyStars()).toBe(4)
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/systems/progression/ProgressionSystem.test.ts`
Expected: FAIL（`getAvailableHappyStars`/`spendHappyStars` 未定义）

- [ ] **Step 3: 类型增加可选字段**

在 `src/domain/progression/Progression.ts` 的 `ProgressionSnapshot` 接口（第 20-27 行）中加入 `spentHappyStars`：

```typescript
export interface ProgressionSnapshot {
  happyStars: number
  experience: number
  parkLevel: number
  unlockedFacilityIds: string[]
  freeBuildUnlocked: boolean
  claimedRewardIds: string[]
  spentHappyStars?: number
}
```

- [ ] **Step 4: 实现字段与方法**

在 `src/systems/progression/ProgressionSystem.ts`：

字段（`private experience = 0` 附近，第 17 行后）新增：

```typescript
  private spentHappyStars = 0
```

新增两个公开方法（放在 `claimReward` 之后）：

```typescript
  /** 当前可花费的快乐星（累计获得 − 已花费）。 */
  getAvailableHappyStars(): number {
    return this.happyStars - this.spentHappyStars
  }

  /**
   * 花费快乐星。余额足够则扣减并返回 true；不足则不改变状态返回 false。
   * 仅增加 spentHappyStars，不回退累计获得——保持设施解锁与教程指标单调。
   */
  spendHappyStars(count: number): boolean {
    if (!Number.isInteger(count) || count <= 0) {
      throw new RangeError('花费快乐星数量必须是正整数')
    }
    if (this.getAvailableHappyStars() < count) return false
    this.spentHappyStars += count
    return true
  }
```

`getSnapshot()`（第 57-66 行）返回对象追加 `spentHappyStars: this.spentHappyStars,`。

`restore()`（第 68-79 行）在设置 `this.happyStars` 后加入：

```typescript
    this.spentHappyStars = snapshot.spentHappyStars ?? 0
```

`validateSnapshot()`（第 109-120 行）在现有校验后追加对可选字段的校验：

```typescript
    if (
      snapshot.spentHappyStars !== undefined &&
      (!Number.isInteger(snapshot.spentHappyStars) || snapshot.spentHappyStars < 0)
    ) {
      throw new RangeError('成长存档无效')
    }
```

- [ ] **Step 5: 运行测试确认通过**

Run: `npx vitest run src/systems/progression/ProgressionSystem.test.ts`
Expected: PASS（全部用例通过）

- [ ] **Step 6: 类型检查**

Run: `npm run typecheck`
Expected: 无错误

- [ ] **Step 7: 提交**

```bash
git add src/domain/progression/Progression.ts src/systems/progression/ProgressionSystem.ts src/systems/progression/ProgressionSystem.test.ts
git commit -m "feat(progression): add spendable happy-star balance"
```

---

## Task 2: WeatherSystem — forceWeather 带锁定恢复

**Files:**
- Modify: `src/systems/weather/WeatherSystem.ts`
- Test: `src/systems/weather/WeatherSystem.test.ts`

**Interfaces:**
- Consumes: `WeatherSystem.dayLengthSeconds`（已存在）
- Produces: `WeatherSystem.forceWeather(overrides: { baseWeather?: BaseWeather; windLevel?: WindLevel; season?: Season }, lockSeconds: number): void`

- [ ] **Step 1: 写失败测试**

在 `src/systems/weather/WeatherSystem.test.ts` 末尾追加（`palette` 构造参照文件内已有用例的写法；下面用一个确定的 palette 与固定随机源）：

```typescript
describe('WeatherSystem.forceWeather 锁定与恢复', () => {
  const palette = {
    weatherWeights: { sunny: 1, cloudy: 1, rain: 1 },
    windWeights: { calm: 1, breezy: 1, windy: 1 },
  }

  it('立即应用强制天气/风力/季节', () => {
    const system = new WeatherSystem(palette, () => 0.5)
    system.forceWeather({ baseWeather: 'rain', windLevel: 'windy', season: 'winter' }, 600)
    const state = system.getState()
    expect(state.baseWeather).toBe('rain')
    expect(state.windLevel).toBe('windy')
    expect(state.season).toBe('winter')
    // 无过渡残留
    expect(state.transitionProgress).toBe(1)
  })

  it('锁定期内不发生随机天气过渡', () => {
    const system = new WeatherSystem(palette, () => 0.5)
    system.forceWeather({ baseWeather: 'rain' }, 600)
    // 推进远超默认过渡间隔（最长 240s），但仍在锁定期内
    for (let i = 0; i < 100; i += 1) system.update(5, i * 5)
    expect(system.getState().baseWeather).toBe('rain')
  })

  it('锁定到期后恢复随机模拟（允许天气改变）', () => {
    // 固定随机源使到期后的下一次过渡确定选中非 rain
    const randoms = [0.9] // chooseWeighted 用；0.9 落在最后一档
    const system = new WeatherSystem(palette, () => randoms[0]!)
    system.forceWeather({ baseWeather: 'rain' }, 30)
    // 先推进耗尽 30s 锁定
    system.update(30, 30)
    // 再推进足够长，触发到期后重排的随机过渡
    for (let i = 0; i < 60; i += 1) system.update(5, 30 + i * 5)
    // 到期后应已能过渡到非 rain
    expect(system.getState().baseWeather).not.toBe('rain')
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/systems/weather/WeatherSystem.test.ts`
Expected: FAIL（`forceWeather` 未定义）

- [ ] **Step 3: 实现 forceWeather 与锁定逻辑**

在 `src/systems/weather/WeatherSystem.ts`：

导入补充 `Season` 类型——将第 1-11 行的 import 中加入 `type Season`：

```typescript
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
```

字段区（`private rainbowRemainingSeconds = 0` 后，第 54 行附近）新增：

```typescript
  private forcedLockRemainingSeconds = 0
```

新增公开方法（放在 `update` 之前或之后均可，建议紧跟 `dayLengthSeconds` getter 之后）：

```typescript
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
```

在 `update()` 中加入锁定短路。定位到彩虹计时块之后、`this.nextTransitionInSeconds -= deltaSeconds` 之前（第 100 行附近），插入：

```typescript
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
```

> 说明：`return` 会跳过随机天气/风力过渡与季节推进；`elapsedGameSeconds`、`stateElapsedSeconds`、过渡进度、彩虹计时已在此之前更新，昼夜光照（`computeDaylight`）仍随时钟正常变化。

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/systems/weather/WeatherSystem.test.ts`
Expected: PASS

- [ ] **Step 5: 类型检查**

Run: `npm run typecheck`
Expected: 无错误

- [ ] **Step 6: 提交**

```bash
git add src/systems/weather/WeatherSystem.ts src/systems/weather/WeatherSystem.test.ts
git commit -m "feat(weather): add forceWeather with timed lock and auto-resume"
```

---

## Task 3: Game.castWeatherMagic + 发布可用余额 + store 字段

**Files:**
- Modify: `src/store/gameStore.ts:45-46,69,96-97,170`
- Modify: `src/game/Game.ts`（新增 `castWeatherMagic`、抽取 `applyHourOfDay`、`publishProgression` 发布可用余额）
- Test: 依赖 Task 1/2 单元测试；本任务以 `npm run typecheck` + 全量 `npx vitest run` 无回归 + Task 4 浏览器验证为准

**Interfaces:**
- Consumes: `ProgressionSystem.spendHappyStars`、`getAvailableHappyStars`（Task 1）；`WeatherSystem.forceWeather`（Task 2）
- Produces:
  - `Game.castWeatherMagic(overrides: { baseWeather?: BaseWeather; windLevel?: WindLevel; season?: Season; hourOfDay?: number }, options?: { chargeStars?: boolean }): boolean`
  - store 字段 `availableHappyStars: number`；`setProgression(parkLevel, experience, availableHappyStars)`

- [ ] **Step 1: 扩展 store**

在 `src/store/gameStore.ts`：

状态字段区（第 45-46 行 `parkLevel`/`experience` 附近）新增：

```typescript
  availableHappyStars: number
```

`setProgression` 类型（第 69 行）改为：

```typescript
  setProgression: (parkLevel: number, experience: number, availableHappyStars: number) => void
```

默认值（第 96-97 行附近）新增：

```typescript
  availableHappyStars: 0,
```

实现（第 170 行）改为：

```typescript
  setProgression: (parkLevel, experience, availableHappyStars) =>
    set({ parkLevel, experience, availableHappyStars }),
```

- [ ] **Step 2: Game 发布可用余额**

在 `src/game/Game.ts` 的 `publishProgression()`（第 1051-1054 行）改为：

```typescript
  private publishProgression(): void {
    const progression = this.progressionSystem.getSnapshot()
    useGameStore
      .getState()
      .setProgression(
        progression.parkLevel,
        progression.experience,
        this.progressionSystem.getAvailableHappyStars(),
      )
  }
```

- [ ] **Step 3: 抽取 applyHourOfDay 并新增 castWeatherMagic**

在 `src/game/Game.ts`：将 `debugSetHourOfDay`（第 388-398 行）主体抽到一个私有方法，两处复用：

```typescript
  debugSetHourOfDay(hour: number): void {
    if (!import.meta.env.DEV) return
    this.applyHourOfDay(hour)
  }

  private applyHourOfDay(hour: number): void {
    if (!Number.isFinite(hour) || hour < 0 || hour >= 24) return
    const dayLengthSeconds = this.weatherSystem.dayLengthSeconds
    const currentElapsedSeconds = this.clock.getSnapshot().elapsedGameSeconds
    const currentDay = Math.floor(currentElapsedSeconds / dayLengthSeconds)
    this.clock.restoreElapsedGameSeconds(
      currentDay * dayLengthSeconds + (hour / 24) * dayLengthSeconds,
    )
    this.publishClock()
  }
```

在其后新增正式施法方法：

```typescript
  /**
   * 正式玩法「天气魔法」。chargeStars 为 true 时扣 1 快乐星（余额不足则不施法返回 false）；
   * debug 面板传 chargeStars:false 表示不扣星、无限制。
   */
  castWeatherMagic(
    overrides: {
      baseWeather?: BaseWeather
      windLevel?: WindLevel
      season?: Season
      hourOfDay?: number
    },
    options: { chargeStars?: boolean } = {},
  ): boolean {
    const chargeStars = options.chargeStars ?? true
    if (chargeStars && !this.progressionSystem.spendHappyStars(1)) {
      return false
    }
    this.weatherSystem.forceWeather(
      {
        baseWeather: overrides.baseWeather,
        windLevel: overrides.windLevel,
        season: overrides.season,
      },
      this.weatherSystem.dayLengthSeconds,
    )
    if (overrides.hourOfDay !== undefined) {
      this.applyHourOfDay(overrides.hourOfDay)
    }
    if (chargeStars) this.publishProgression()
    return true
  }
```

> `BaseWeather`/`WindLevel`/`Season` 已在 [Game.ts:38](../../../src/game/Game.ts) 导入，无需新增 import。

- [ ] **Step 4: 类型检查**

Run: `npm run typecheck`
Expected: 无错误（若报 `setProgression` 参数不匹配，检查 Step 1 是否漏改实现或类型）

- [ ] **Step 5: 全量测试无回归**

Run: `npx vitest run`
Expected: 全绿（含 Task 1/2 新增用例；`parkLoop.integration.test.ts` 等原有用例不受影响）

- [ ] **Step 6: 提交**

```bash
git add src/store/gameStore.ts src/game/Game.ts
git commit -m "feat(game): add castWeatherMagic and publish available happy stars"
```

---

## Task 4: HUD 天气魔法面板 + 教程放开资源栏 + App 接线

**Files:**
- Modify: `src/ui/Hud.tsx`
- Modify: `src/app/App.tsx:512-529`
- Modify: `src/styles/global.css`（第 922 行后追加样式）
- Test: 浏览器验证（superpowers 无 RTL 前置，UI+环境胶水以真机验证为准）

**Interfaces:**
- Consumes: store `availableHappyStars`（Task 3）；`Game.castWeatherMagic`（Task 3）
- Produces: `Hud` 新增 props `onCastWeatherMagic?`、`weatherMagicUnlimited?`

- [ ] **Step 1: Hud props 与 top-bar 放开资源栏**

在 `src/ui/Hud.tsx`：

`HudProps` 接口中，把现有 `onDebugForceWeather`/`onDebugSetHourOfDay` 替换/补充为正式施法接口（保留 debug 两个可继续用于 DEV，也可移除；此处新增正式入口）：

```typescript
  onCastWeatherMagic?: (overrides: {
    baseWeather?: BaseWeather
    windLevel?: WindLevel
    season?: Season
    hourOfDay?: number
  }) => void
  /** dev 环境：无视余额、始终可施法且不扣星 */
  weatherMagicUnlimited?: boolean
```

在 `Hud({ ... })` 解构参数中加入 `onCastWeatherMagic`、`weatherMagicUnlimited`；在 `useGameStore()` 解构中加入 `availableHappyStars`。

把资源栏（第 90-99 行）由「教程隐藏」改为始终显示，并用可用余额：

```tsx
        <div className="resource-list" aria-label="公园资源">
          <span className="resource-coins">🪙 {coins}</span>
          <span className="resource-visitors">👨‍👩‍👧 {visitorCount}</span>
          <span className="resource-stars">⭐ {availableHappyStars}</span>
          {onCastWeatherMagic && (
            <WeatherMagicButton
              availableHappyStars={availableHappyStars}
              unlimited={weatherMagicUnlimited ?? false}
              onCast={onCastWeatherMagic}
            />
          )}
          <span className="resource-cleanliness">🧹 {Math.round(cleanliness)}%</span>
          <span className="resource-level">
            🏅 Lv.{parkLevel} · XP {experience}
          </span>
          {missions.freeBuildUnlocked && <span className="resource-freebuild">✨ 自由建造</span>}
        </div>
```

- [ ] **Step 2: 新增 WeatherMagicButton 组件**

在 `src/ui/Hud.tsx` 文件内（`Hud` 函数外，复用已有 `BASE_WEATHERS`/`WIND_LEVELS`/`SEASONS`/`WEATHER_LABELS`/`SEASON_LABELS`）新增：

```tsx
import { useState } from 'react'

const WIND_LABELS: Record<WindLevel, string> = {
  calm: '无风',
  breezy: '微风',
  windy: '大风',
}

function WeatherMagicButton({
  availableHappyStars,
  unlimited,
  onCast,
}: {
  availableHappyStars: number
  unlimited: boolean
  onCast: (overrides: {
    baseWeather?: BaseWeather
    windLevel?: WindLevel
    season?: Season
    hourOfDay?: number
  }) => void
}) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState<{
    baseWeather?: BaseWeather
    windLevel?: WindLevel
    season?: Season
    hourOfDay?: number
  }>({})

  const canCast = unlimited || availableHappyStars >= 1
  const hasSelection = Object.keys(pending).length > 0

  const cast = () => {
    if (!canCast || !hasSelection) return
    onCast(pending)
    setPending({})
    setOpen(false)
  }

  return (
    <div className="weather-magic">
      <button
        type="button"
        className="weather-magic-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        🪄 天气魔法
      </button>
      {open && (
        <div className="weather-magic-panel" aria-label="天气魔法">
          <div className="weather-magic-head">
            <strong>🪄 天气魔法</strong>
            <span>花费 1⭐</span>
          </div>
          <div className="debug-weather-row">
            <span className="debug-weather-row-label">天气</span>
            {BASE_WEATHERS.map((weather) => (
              <button
                key={weather}
                type="button"
                className={
                  pending.baseWeather === weather
                    ? 'debug-weather-button active'
                    : 'debug-weather-button'
                }
                onClick={() => setPending((p) => ({ ...p, baseWeather: weather }))}
              >
                {WEATHER_LABELS[weather]}
              </button>
            ))}
          </div>
          <div className="debug-weather-row">
            <span className="debug-weather-row-label">风力</span>
            {WIND_LEVELS.map((wind) => (
              <button
                key={wind}
                type="button"
                className={
                  pending.windLevel === wind
                    ? 'debug-weather-button active'
                    : 'debug-weather-button'
                }
                onClick={() => setPending((p) => ({ ...p, windLevel: wind }))}
              >
                {WIND_LABELS[wind]}
              </button>
            ))}
          </div>
          <div className="debug-weather-row">
            <span className="debug-weather-row-label">季节</span>
            {SEASONS.map((season) => (
              <button
                key={season}
                type="button"
                className={
                  pending.season === season
                    ? 'debug-weather-button active'
                    : 'debug-weather-button'
                }
                onClick={() => setPending((p) => ({ ...p, season }))}
              >
                {SEASON_LABELS[season]}
              </button>
            ))}
          </div>
          <div className="debug-weather-row">
            <span className="debug-weather-row-label">时间</span>
            <button
              type="button"
              className={
                pending.hourOfDay === 12 ? 'debug-weather-button active' : 'debug-weather-button'
              }
              onClick={() => setPending((p) => ({ ...p, hourOfDay: 12 }))}
            >
              🌞白天
            </button>
            <button
              type="button"
              className={
                pending.hourOfDay === 22 ? 'debug-weather-button active' : 'debug-weather-button'
              }
              onClick={() => setPending((p) => ({ ...p, hourOfDay: 22 }))}
            >
              🌙夜晚
            </button>
          </div>
          <button
            type="button"
            className="weather-magic-cast"
            disabled={!canCast || !hasSelection}
            onClick={cast}
          >
            🪄 施法 -1⭐
          </button>
        </div>
      )}
    </div>
  )
}
```

> `BASE_WEATHERS`/`WIND_LEVELS`/`SEASONS` 已在 [Hud.tsx:1](../../../src/ui/Hud.tsx) 导入；`SEASON_LABELS` 已在文件顶部定义。若 `import { useState }` 与文件已有 React import 冲突，合并到现有 import 行。

- [ ] **Step 3: App 接线（按环境决定是否扣星）**

在 `src/app/App.tsx` 的 `<Hud .../>`（第 512-529 行），把两个 debug 回调替换为正式施法接线：

```tsx
        <Hud
          branding={activeTheme.branding}
          onGridVisibilityChange={(visible) => gameRef.current?.setGridVisible(visible)}
          onPauseChange={(paused) => gameRef.current?.setPaused(paused)}
          onResetCamera={() => gameRef.current?.resetCamera()}
          onSave={() => {
            void saveAndSyncCurrentPark()
          }}
          onSpeedChange={handleSpeedChange}
          onCastWeatherMagic={(overrides) =>
            gameRef.current?.castWeatherMagic(overrides, { chargeStars: !import.meta.env.DEV })
          }
          weatherMagicUnlimited={import.meta.env.DEV}
        />
```

> 正式环境 `chargeStars: true`（扣 1 星、余额 <1 时按钮已置灰）；dev 环境 `chargeStars: false` 且 `weatherMagicUnlimited` 使按钮始终可点、不扣星。旧的 `onDebugForceWeather`/`onDebugSetHourOfDay` 接线可移除（`Game.debugForceWeather`/`debugSetHourOfDay` 方法保留供控制台/未来调试）。

- [ ] **Step 4: 样式**

在 `src/styles/global.css` 第 964 行（`.debug-weather-button:hover` 之后）追加：

```css
.weather-magic {
  position: relative;
  display: inline-flex;
}

.weather-magic-toggle {
  padding: 2px 10px;
  border: 2px solid #fff;
  border-radius: 999px;
  background: #7b61ff;
  color: #fff;
  font-weight: 800;
  font-size: 0.8rem;
  cursor: pointer;
}

.weather-magic-panel {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  z-index: 6;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 13px;
  border-radius: 12px;
  background: rgb(19 42 57 / 92%);
  color: #eafff3;
  font-size: 0.72rem;
}

.weather-magic-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 2px;
}

.debug-weather-button.active {
  border-color: #f06c61;
  background: #f06c61;
  color: #fff;
}

.weather-magic-cast {
  margin-top: 4px;
  padding: 6px 10px;
  border: 2px solid #fff;
  border-radius: 999px;
  background: #f06c61;
  color: #fff;
  font-weight: 900;
  cursor: pointer;
}

.weather-magic-cast:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
```

- [ ] **Step 5: 类型检查 + 构建**

Run: `npm run typecheck`
Expected: 无错误

Run: `npx vitest run`
Expected: 全绿（无回归）

- [ ] **Step 6: 浏览器验证**

用 superpowers `run` 技能启动应用，进入任一乐园，验证：
1. **教程阶段**顶部资源栏已显示 ⭐ 星星与 🪄 天气魔法按钮（不再隐藏）。
2. 点 🪄 弹出面板，选择天气/风力/季节/时间后点「施法」——场景天气立即改变，⭐ 余额 −1。
3. 余额为 0 时（正式构建 `npm run build && npm run preview`），「施法」按钮置灰不可点。
4. dev 环境下按钮始终可点、施法不扣星。

- [ ] **Step 7: 提交**

```bash
git add src/ui/Hud.tsx src/app/App.tsx src/styles/global.css
git commit -m "feat(ui): weather magic panel + reveal resource bar during tutorial"
```

---

## 后续（不在本计划）

- **Phase C · 快乐星产出机制**：每日小目标、游客/客流里程碑、主题区成区奖励、成就系统——单独一份计划（`ProgressionSystem` 已具备累计获得/可用余额基建，新来源统一走「授予累计获得」路径）。
- **教程系统重构**：用户已指定为下一个独立任务。

---

## Self-Review

- **Spec 覆盖**：§2.1 环境/门槛 → Task 3/4；§2.2 先配置后施法 → Task 4 Step 2；§2.3 锁定 1 游戏日恢复 → Task 2 + Task 3；§2.4 面板位置（⭐ 旁 🪄 弹出）→ Task 4；§4 教程放开顶部栏 → Task 4 Step 1；§5 代码改动点 → Task 1-4；§8 锁定不入存档 → Task 2（`forcedLockRemainingSeconds` 不进 `getSnapshot`）。**新增**：可用余额模型（累计获得 − 已花费）——规划期发现的双计数器/累计指标约束，已写入 Global Constraints 与 Task 1。
- **占位符扫描**：无 TBD/TODO，所有步骤含可照抄代码与确切命令。
- **类型一致性**：`spendHappyStars`/`getAvailableHappyStars`/`forceWeather`/`castWeatherMagic`/`setProgression(3 参)`/`availableHappyStars`/`onCastWeatherMagic`/`weatherMagicUnlimited` 在定义与消费处命名一致。
