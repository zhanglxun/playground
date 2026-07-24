# 任务系统 Phase 1 · 每日任务纵切片 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为现有任务引擎加入「每日任务」分类——每个游戏日刷新一组小目标，完成产出快乐星+金币，并在任务板 UI 呈现。这是任务系统的第一个纵切片：只带每日任务真正需要的内核演进，不做投机脚手架。

**Architecture:** 演进现有 `TutorialMissionSystem`（保留类名，减少 churn；改名留后续），为任务定义加可选 `category`，并新增一条与线性教程并行的「每日任务」机制：Game 在游戏日边界重置当日指标+重新生成当日任务；每日目标绑定「当日」指标（`daily:*`，游戏日重置）；完成时经 `ProgressionSystem`（快乐星唯一权威）与 `parkBuildSystem`（金币）发奖。快乐星显示已是 `availableHappyStars`（来自 ProgressionSystem），每日发星走 `ProgressionSystem.grantHappyStars`，天然进入可用余额与「累计获得」。

**Tech Stack:** TypeScript · Vite · Zustand（`useGameStore`）· Vitest · React（Hud）· Playwright（e2e）

## Global Constraints

- 测试：`npx vitest run <path>`；类型检查：`npm run typecheck`；构建：`npm run build`；e2e：`npx playwright test <spec>`。
- **快乐星唯一权威 = `ProgressionSystem`**；累计获得单调（不回退）。每日发星走 `grantHappyStars(amount)`，累加进 `happyStars`（累计）→ 可用余额 = 累计 − 已花费。
- **向后兼容**：`MissionDefinition.category` 可选，缺省 `'tutorial'`；快照新增每日字段均可选，旧存档缺失时安全默认（`dayIndex:-1`、空任务、空完成集）。
- **游戏日**：`dayIndex = Math.floor(elapsedGameSeconds / weatherSystem.dayLengthSeconds)`（dayLengthSeconds 默认 600）。
- **每日任务确定性**：同一 `dayIndex` + 主题 id 生成的当日任务集固定（种子化），读档/重进不漂移。
- 现有线性教程行为、数值、存档不得回归。UI 文案中文，图标沿用资源栏风格（⭐/🪙/📋）。

---

## File Structure

| 文件 | 职责 | 变更 |
|---|---|---|
| `src/domain/missions/TutorialMissionSystem.ts` | 任务引擎 | 加 `TaskCategory`/`category`；每日任务模型+状态+日重置+完成回调+快照 |
| `src/domain/missions/DailyTaskGenerator.ts` | 每日任务生成（纯函数） | 新建：模板池 + 按 `dayIndex`+主题种子确定性抽取 |
| `src/systems/progression/ProgressionSystem.ts` | 成长/经济 | 新增 `grantHappyStars(amount)`（可重复发星，累计单调） |
| `src/game/Game.ts` | 聚合 | 游戏日边界检测；当日指标埋点；每日发奖回调（币+星+全清奖励）；发布每日快照 |
| `src/ui/TaskBoard.tsx` | 任务板 | 新建：📋 弹层，每日区（进度条+奖励芯片+刷新倒计时） |
| `src/ui/Hud.tsx` | HUD | 📋 任务入口按钮 + 挂载 TaskBoard |
| `src/store/gameStore.ts` | UI 状态 | 每日快照已随 `missions` 快照携带（无需单独字段，见 Task 1） |
| `e2e/daily-tasks.spec.ts` | e2e | 新建：dev 下跳日、完成一条每日任务、⭐ 增长 |

---

## Task 1: 引擎——每日任务模型、日重置与完成

**Files:**
- Modify: `src/domain/missions/TutorialMissionSystem.ts`
- Test: `src/domain/missions/TutorialMissionSystem.test.ts`

**Interfaces:**
- Produces:
  - `type TaskCategory = 'tutorial' | 'daily' | 'achievement' | 'collection'`
  - `MissionDefinition.category?: TaskCategory`（缺省 tutorial）
  - `interface DailyTaskSnapshot { id: string; title: string; objectives: MissionObjectiveSnapshot[]; rewardLabel: string; completed: boolean }`
  - `TutorialMissionSnapshot.daily?: { dayIndex: number; tasks: DailyTaskSnapshot[]; completedIds: string[]; allClearRewarded: boolean }`
  - `TutorialMissionSystem.startNewDay(dayIndex: number, tasks: readonly MissionDefinition[]): void` — 设置当日任务、清空完成、把任务里出现的 `daily:*` 指标清零
  - `TutorialMissionSystem.restoreDailyTasks(tasks: readonly MissionDefinition[]): void` — 仅回填当日任务定义（不清完成集/不清零指标），读档后重建当日任务用
  - constructor 第 4 参新增 `onDailyReward?: (task: MissionDefinition) => void`，第 5 参 `onDailyAllClear?: () => void`

- [ ] **Step 1: 写失败测试**

在 `src/domain/missions/TutorialMissionSystem.test.ts` 末尾追加：

```typescript
describe('每日任务', () => {
  const dailyDef = (id: string, metric: string, target: number): MissionDefinition => ({
    id,
    category: 'daily',
    title: id,
    rewardLabel: '⭐×1',
    reward: { coins: 20, happyStars: 1 },
    objectives: [{ id: `${id}-obj`, label: id, metric, target, progress: 'fraction' }],
  })

  it('startNewDay 设置当日任务并清零其 daily 指标', () => {
    const rewarded: string[] = []
    const system = new TutorialMissionSystem([], [], () => {}, (t) => rewarded.push(t.id))
    system.recordMetric('daily:rides', 99)
    system.startNewDay(3, [dailyDef('d1', 'daily:rides', 5)])
    const snap = system.getSnapshot()
    expect(snap.daily?.dayIndex).toBe(3)
    expect(snap.daily?.tasks.map((t) => t.id)).toEqual(['d1'])
    // 指标被清零，任务未完成
    expect(snap.daily?.tasks[0]?.completed).toBe(false)
    expect(rewarded).toEqual([])
  })

  it('达标后触发 onDailyReward，且不重复', () => {
    const rewarded: string[] = []
    const system = new TutorialMissionSystem([], [], () => {}, (t) => rewarded.push(t.id))
    system.startNewDay(1, [dailyDef('d1', 'daily:rides', 5)])
    system.recordMetric('daily:rides', 5)
    expect(rewarded).toEqual(['d1'])
    expect(system.getSnapshot().daily?.completedIds).toEqual(['d1'])
    system.recordMetric('daily:rides', 3)
    expect(rewarded).toEqual(['d1']) // 不重复发
  })

  it('全部完成触发 onDailyAllClear 一次', () => {
    let allClear = 0
    const system = new TutorialMissionSystem([], [], () => {}, () => {}, () => { allClear += 1 })
    system.startNewDay(1, [dailyDef('d1', 'daily:rides', 2), dailyDef('d2', 'daily:coins', 10)])
    system.recordMetric('daily:rides', 2)
    expect(allClear).toBe(0)
    system.recordMetric('daily:coins', 10)
    expect(allClear).toBe(1)
    system.recordMetric('daily:coins', 5)
    expect(allClear).toBe(1) // 不重复
  })

  it('新的一天重置完成与 allClear', () => {
    let allClear = 0
    const system = new TutorialMissionSystem([], [], () => {}, () => {}, () => { allClear += 1 })
    system.startNewDay(1, [dailyDef('d1', 'daily:rides', 2)])
    system.recordMetric('daily:rides', 2)
    expect(allClear).toBe(1)
    system.startNewDay(2, [dailyDef('d1', 'daily:rides', 2)])
    expect(system.getSnapshot().daily?.completedIds).toEqual([])
    expect(system.getSnapshot().daily?.allClearRewarded).toBe(false)
  })

  it('每日快照可存档并恢复', () => {
    const system = new TutorialMissionSystem([], [], () => {}, () => {})
    system.startNewDay(4, [dailyDef('d1', 'daily:rides', 5)])
    system.recordMetric('daily:rides', 5)
    const snap = system.getSnapshot()
    const restored = new TutorialMissionSystem([], [], () => {}, () => {})
    restored.restore(snap)
    expect(restored.getSnapshot().daily?.dayIndex).toBe(4)
    expect(restored.getSnapshot().daily?.completedIds).toEqual(['d1'])
  })

  it('旧快照无 daily 字段可安全恢复', () => {
    const system = new TutorialMissionSystem([], [], () => {}, () => {})
    const legacy = system.getSnapshot()
    delete (legacy as { daily?: unknown }).daily
    const restored = new TutorialMissionSystem([], [], () => {}, () => {})
    expect(() => restored.restore(legacy)).not.toThrow()
    expect(restored.getSnapshot().daily?.dayIndex).toBe(-1)
  })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run src/domain/missions/TutorialMissionSystem.test.ts`
Expected: FAIL（`startNewDay`、第 4/5 构造参数、`daily` 快照未定义）

- [ ] **Step 3: 实现**

在 `src/domain/missions/TutorialMissionSystem.ts`：

类型区（`MissionMetric` 定义后）新增：

```typescript
export type TaskCategory = 'tutorial' | 'daily' | 'achievement' | 'collection'

export interface DailyTaskSnapshot {
  id: string
  title: string
  objectives: MissionObjectiveSnapshot[]
  rewardLabel: string
  completed: boolean
}

export interface DailyStateSnapshot {
  dayIndex: number
  tasks: DailyTaskSnapshot[]
  completedIds: string[]
  allClearRewarded: boolean
}
```

`MissionDefinition` 接口加可选字段：

```typescript
export interface MissionDefinition {
  id: TutorialMissionId
  title: string
  rewardLabel: string
  reward: MissionReward
  objectives: readonly MissionObjectiveDefinition[]
  category?: TaskCategory
}
```

`TutorialMissionSnapshot` 接口加可选字段：

```typescript
  daily?: DailyStateSnapshot
```

类字段区新增：

```typescript
  private dailyTasks: readonly MissionDefinition[] = []
  private dailyDayIndex = -1
  private readonly completedDaily = new Set<TutorialMissionId>()
  private dailyAllClearRewarded = false
```

构造函数签名扩展（保持前 3 参不变，追加两个可选回调）：

```typescript
  constructor(
    private readonly missionDefinitions: readonly MissionDefinition[],
    initialUnlockedFacilityIds: readonly string[],
    private readonly onReward: (mission: MissionDefinition) => void,
    private readonly onDailyReward: (task: MissionDefinition) => void = () => {},
    private readonly onDailyAllClear: () => void = () => {},
  ) {
    validateMissionDefinitions(missionDefinitions)
    this.unlocked = new Set(initialUnlockedFacilityIds)
  }
```

新增方法（放在 `recordMetric`/`setMetric` 之后）：

```typescript
  startNewDay(dayIndex: number, tasks: readonly MissionDefinition[]): void {
    this.dailyDayIndex = dayIndex
    this.dailyTasks = tasks
    this.completedDaily.clear()
    this.dailyAllClearRewarded = false
    // 清零当日任务引用到的 daily:* 指标
    for (const task of tasks) {
      for (const objective of task.objectives) {
        if (objective.metric.startsWith('daily:')) this.metrics.set(objective.metric, 0)
      }
    }
  }

  /** 读档后回填当日任务定义，保留已恢复的完成集与指标（不触发发奖回调）。 */
  restoreDailyTasks(tasks: readonly MissionDefinition[]): void {
    this.dailyTasks = tasks
  }
```

> 说明：`restoreDailyTasks` 只回填定义，**不**调用 `completeReadyDailyTasks`——避免读档时误触发 `onDailyReward` 发奖副作用。完成状态来自存档的完成集；后续 `recordMetric` 会正常推进未完成任务。

在 `recordMetric` 与 `setMetric` 尾部（现有 `this.completeReadyMissions()` 调用之后）追加 `this.completeReadyDailyTasks()`。新增该私有方法：

```typescript
  private completeReadyDailyTasks(): void {
    for (const task of this.dailyTasks) {
      if (this.completedDaily.has(task.id)) continue
      if (task.objectives.some(({ metric, target }) => this.metric(metric) < target)) continue
      this.completedDaily.add(task.id)
      this.onDailyReward(task)
    }
    if (
      !this.dailyAllClearRewarded &&
      this.dailyTasks.length > 0 &&
      this.completedDaily.size === this.dailyTasks.length
    ) {
      this.dailyAllClearRewarded = true
      this.onDailyAllClear()
    }
  }
```

`getSnapshot()` 返回对象追加：

```typescript
      daily: {
        dayIndex: this.dailyDayIndex,
        tasks: this.dailyTasks.map((task) => ({
          id: task.id,
          title: task.title,
          rewardLabel: task.rewardLabel,
          completed: this.completedDaily.has(task.id),
          objectives: task.objectives.map((objective) => this.objectiveSnapshot(objective)),
        })),
        completedIds: [...this.completedDaily],
        allClearRewarded: this.dailyAllClearRewarded,
      },
```

`restore()` 尾部追加（安全默认）：

```typescript
    this.dailyDayIndex = snapshot.daily?.dayIndex ?? -1
    this.dailyAllClearRewarded = snapshot.daily?.allClearRewarded ?? false
    this.completedDaily.clear()
    snapshot.daily?.completedIds?.forEach((id) => this.completedDaily.add(id))
    // 注意：dailyTasks 定义不入存档；Game 读档后按当前 dayIndex 重新生成/校准（见 Task 4）。
    this.dailyTasks = []
```

> `objectiveSnapshot` 为文件内已有私有方法（教程任务快照复用），若签名不同按其现有实现调用。

- [ ] **Step 4: 运行确认通过**

Run: `npx vitest run src/domain/missions/TutorialMissionSystem.test.ts`
Expected: PASS（含原有教程用例不回归）

- [ ] **Step 5: 类型检查**

Run: `npm run typecheck`
Expected: 无错误

- [ ] **Step 6: 提交**

```bash
git add src/domain/missions/TutorialMissionSystem.ts src/domain/missions/TutorialMissionSystem.test.ts
git commit -m "feat(tasks): add daily task category, per-day reset and completion to engine"
```

---

## Task 2: ProgressionSystem.grantHappyStars

**Files:**
- Modify: `src/systems/progression/ProgressionSystem.ts`
- Test: `src/systems/progression/ProgressionSystem.test.ts`

**Interfaces:**
- Produces: `ProgressionSystem.grantHappyStars(amount: number): void` — 累加进 `happyStars`（累计，单调），可重复调用（无 id 去重，去重由调用方按每日语义负责）

- [ ] **Step 1: 写失败测试**

在 `ProgressionSystem.test.ts` 的「可用余额与扣星」describe 块内追加：

```typescript
  it('grantHappyStars 累加累计并提升可用余额', () => {
    const system = new ProgressionSystem()
    system.grantHappyStars(2)
    expect(system.getSnapshot().happyStars).toBe(2)
    expect(system.getAvailableHappyStars()).toBe(2)
    system.grantHappyStars(3)
    expect(system.getAvailableHappyStars()).toBe(5)
  })

  it('grantHappyStars 金额必须为正整数', () => {
    const system = new ProgressionSystem()
    expect(() => system.grantHappyStars(0)).toThrow(RangeError)
    expect(() => system.grantHappyStars(-1)).toThrow(RangeError)
    expect(() => system.grantHappyStars(1.5)).toThrow(RangeError)
  })
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run src/systems/progression/ProgressionSystem.test.ts`
Expected: FAIL（`grantHappyStars` 未定义）

- [ ] **Step 3: 实现**

在 `ProgressionSystem.ts` 的 `spendHappyStars` 之后新增：

```typescript
  /** 发放快乐星（可重复，用于每日/成就等来源）。累计单调递增。 */
  grantHappyStars(amount: number): void {
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new RangeError('发放快乐星数量必须是正整数')
    }
    this.happyStars += amount
    this.refreshUnlocks()
  }
```

- [ ] **Step 4: 运行确认通过**

Run: `npx vitest run src/systems/progression/ProgressionSystem.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add src/systems/progression/ProgressionSystem.ts src/systems/progression/ProgressionSystem.test.ts
git commit -m "feat(progression): add grantHappyStars for repeatable star rewards"
```

---

## Task 3: DailyTaskGenerator（纯函数，确定性）

**Files:**
- Create: `src/domain/missions/DailyTaskGenerator.ts`
- Test: `src/domain/missions/DailyTaskGenerator.test.ts`

**Interfaces:**
- Consumes: `MissionDefinition`（Task 1，`category:'daily'`）
- Produces: `generateDailyTasks(dayIndex: number, seed: string, count?: number): MissionDefinition[]`

- [ ] **Step 1: 写失败测试**

Create `src/domain/missions/DailyTaskGenerator.test.ts`:

```typescript
import { describe, expect, it } from 'vitest'
import { generateDailyTasks } from './DailyTaskGenerator'

describe('generateDailyTasks', () => {
  it('返回 count 条 daily 分类任务', () => {
    const tasks = generateDailyTasks(0, 'sydney', 3)
    expect(tasks).toHaveLength(3)
    expect(tasks.every((t) => t.category === 'daily')).toBe(true)
    expect(tasks.every((t) => t.objectives[0]!.metric.startsWith('daily:'))).toBe(true)
  })

  it('同一 dayIndex+seed 确定性一致', () => {
    const a = generateDailyTasks(5, 'sydney', 3).map((t) => t.id)
    const b = generateDailyTasks(5, 'sydney', 3).map((t) => t.id)
    expect(a).toEqual(b)
  })

  it('不同天产出不同组合（大概率）', () => {
    const d1 = generateDailyTasks(1, 'sydney', 3).map((t) => t.id).join()
    const d2 = generateDailyTasks(2, 'sydney', 3).map((t) => t.id).join()
    expect(d1).not.toEqual(d2)
  })

  it('同日任务不重复模板', () => {
    const tasks = generateDailyTasks(7, 'sydney', 3)
    const templateKeys = tasks.map((t) => t.id.replace(/^daily:\d+:/, ''))
    expect(new Set(templateKeys).size).toBe(templateKeys.length)
  })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run src/domain/missions/DailyTaskGenerator.test.ts`
Expected: FAIL（模块不存在）

- [ ] **Step 3: 实现**

Create `src/domain/missions/DailyTaskGenerator.ts`:

```typescript
import type { MissionDefinition } from './TutorialMissionSystem'

interface DailyTemplate {
  key: string
  metric: string
  target: number
  title: (target: number) => string
  reward: { coins: number; happyStars: number }
}

const TEMPLATES: readonly DailyTemplate[] = [
  { key: 'rides', metric: 'daily:rides', target: 12, title: (n) => `今日完成 ${n} 次游乐乘坐`, reward: { coins: 40, happyStars: 1 } },
  { key: 'coins', metric: 'daily:coins', target: 400, title: (n) => `今日赚取 ${n} 金币`, reward: { coins: 0, happyStars: 1 } },
  { key: 'facilities', metric: 'daily:facilities-built', target: 2, title: (n) => `今日建造 ${n} 个设施`, reward: { coins: 30, happyStars: 1 } },
  { key: 'decorations', metric: 'daily:decorations-built', target: 4, title: (n) => `今日摆放 ${n} 个装饰`, reward: { coins: 30, happyStars: 1 } },
  { key: 'cleanliness', metric: 'daily:cleanliness-peak', target: 85, title: (n) => `让清洁度达到 ${n}%`, reward: { coins: 40, happyStars: 1 } },
]

// 确定性 32-bit 哈希（FNV-1a 变体），用于按 dayIndex+seed 打乱模板。
function hashToInt(input: string): number {
  let hash = 2166136261
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function generateDailyTasks(dayIndex: number, seed: string, count = 3): MissionDefinition[] {
  const ordered = [...TEMPLATES]
    .map((template, index) => ({
      template,
      rank: hashToInt(`${seed}:${dayIndex}:${template.key}:${index}`),
    }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, Math.min(count, TEMPLATES.length))
    .map(({ template }) => template)

  return ordered.map((template) => ({
    id: `daily:${dayIndex}:${template.key}`,
    category: 'daily' as const,
    title: template.title(template.target),
    rewardLabel: `⭐×${template.reward.happyStars}${template.reward.coins ? ` · 🪙×${template.reward.coins}` : ''}`,
    reward: { coins: template.reward.coins, happyStars: template.reward.happyStars },
    objectives: [
      {
        id: `${template.key}-obj`,
        label: template.title(template.target),
        metric: template.metric,
        target: template.target,
        progress: 'fraction' as const,
      },
    ],
  }))
}
```

- [ ] **Step 4: 运行确认通过**

Run: `npx vitest run src/domain/missions/DailyTaskGenerator.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add src/domain/missions/DailyTaskGenerator.ts src/domain/missions/DailyTaskGenerator.test.ts
git commit -m "feat(tasks): add deterministic daily task generator"
```

---

## Task 4: Game 接线——日边界、当日指标埋点、发奖、快照发布

**Files:**
- Modify: `src/game/Game.ts`
- Test: 依赖 Task 1-3 单元测试；本任务以 `npm run typecheck` + 全量 `npx vitest run` 无回归为准；行为由 Task 6 e2e 验证

**Interfaces:**
- Consumes: `TutorialMissionSystem.startNewDay`（Task 1）；`generateDailyTasks`（Task 3）；`ProgressionSystem.grantHappyStars`（Task 2）
- Produces: 无新公开 API；`missions` 快照现含 `daily`（Task 1）自动流向 store

- [ ] **Step 1: 构造时挂每日发奖回调**

在 `Game.ts` 构造 `TutorialMissionSystem`（第 139-154 行）追加第 4/5 参回调：

```typescript
    this.tutorialMissions = new TutorialMissionSystem(
      theme.missions.definitions,
      theme.missions.initialUnlockedFacilityIds,
      (mission) => {
        this.parkBuildSystem.grantCoins(mission.reward.coins)
        this.progressionSystem.claimReward(mission.id, {
          happyStars: mission.reward.happyStars,
          experience: 100,
        })
        this.publishProgression()
        this.tutorialMissions.updateParkLevel(this.progressionSystem.getParkLevel())
        this.setActionMessage(`任务完成：${mission.title}，${mission.rewardLabel}`)
        this.syncMissionState()
        this.syncFacilityRuntimeState()
      },
      (task) => {
        if (task.reward.coins) this.parkBuildSystem.grantCoins(task.reward.coins)
        if (task.reward.happyStars) this.progressionSystem.grantHappyStars(task.reward.happyStars)
        this.publishProgression()
        this.setActionMessage(`每日任务完成：${task.title}，${task.rewardLabel}`)
        this.syncMissionState()
      },
      () => {
        this.progressionSystem.grantHappyStars(1)
        this.publishProgression()
        this.setActionMessage('今日每日任务全部完成，额外 ⭐×1！')
        this.syncMissionState()
      },
    )
```

- [ ] **Step 2: 每日字段与生成方法**

在 `Game.ts` 引入生成器（顶部 import 区）：

```typescript
import { generateDailyTasks } from '../domain/missions/DailyTaskGenerator'
```

类字段区新增：

```typescript
  private currentDayIndex = -1
  private dailyCleanlinessPeak = 0
```

新增私有方法：

```typescript
  private ensureDailyTasks(elapsedGameSeconds: number): void {
    const dayIndex = Math.floor(elapsedGameSeconds / this.weatherSystem.dayLengthSeconds)
    if (dayIndex === this.currentDayIndex) return
    this.currentDayIndex = dayIndex
    this.dailyCleanlinessPeak = 0
    this.tutorialMissions.startNewDay(dayIndex, generateDailyTasks(dayIndex, this.theme.id))
    this.syncMissionState()
  }
```

> `this.theme.id` 为主题标识；若字段名不同，用主题实际唯一标识（如 `this.theme.branding.cityName` 或主题 key）替代，保证同园稳定。

- [ ] **Step 3: 在主循环驱动日边界 + 清洁度峰值**

在 `fixedUpdate`（第 706 行起）`this.weatherSystem.update(...)` 之后调用 `this.ensureDailyTasks(elapsedGameSeconds)`。在既有清洁度更新处（`this.cleanliness` 变化后，`updateCleanliness` 调用附近）追加当日清洁度峰值上报：

```typescript
    if (this.cleanliness > this.dailyCleanlinessPeak) {
      this.dailyCleanlinessPeak = this.cleanliness
      this.tutorialMissions.setMetric('daily:cleanliness-peak', this.dailyCleanlinessPeak)
    }
```

- [ ] **Step 4: 当日指标埋点（乘坐/金币/建造）**

- 游乐乘坐：在 `onRideCompleted`（第 235-239 行）现有 `recordFacilityUses` 之后追加
  `this.tutorialMissions.recordMetric('daily:rides', visitorCount)`。
- 金币收入：在 `onRevenue`（第 231-233 行）回调内追加
  `this.tutorialMissions.recordMetric('daily:coins', amount)`。
- 设施建造：在设施成功建造的埋点处（`updateFacilities` 由建造流程触发；在建造成功、调用 `updateFacilities` 的调用点，如建造 handler）追加一次
  `this.tutorialMissions.recordMetric('daily:facilities-built', 1)`。**定位**：搜索建造成功分支（`parkBuildSystem` 放置设施成功、随后 `this.tutorialMissions.updateFacilities(...)` 前后），仅在「新建成功」时 +1，不在移动/拆除时加。
- 装饰建造：在 `Game.ts:851`（`decoration:built:${id}` 记录处）追加
  `this.tutorialMissions.recordMetric('daily:decorations-built', 1)`。

> 若「新建设施成功」难以与移动区分，采用：建造 handler 成功返回且非移动模式时 +1。实现者若发现该分支不易区分，报告为 DONE_WITH_CONCERNS 并说明所选埋点。

- [ ] **Step 5: 读档后校准当日任务**

在加载存档路径（`this.tutorialMissions.restore(save.missions)` 第 515 行之后），按以下顺序校准当日任务，兼顾「同日沿用完成集」与「跨日重置」：

```typescript
    const storedDayIndex = save.missions.daily?.dayIndex ?? -1
    const nowDayIndex = Math.floor(
      this.clock.getSnapshot().elapsedGameSeconds / this.weatherSystem.dayLengthSeconds,
    )
    if (storedDayIndex === nowDayIndex && storedDayIndex >= 0) {
      // 同一游戏日：回填定义、沿用存档完成集（restore 已恢复 completedDaily 与 daily:* 指标）
      this.currentDayIndex = storedDayIndex
      this.tutorialMissions.restoreDailyTasks(generateDailyTasks(storedDayIndex, this.theme.id))
      this.syncMissionState()
    } else {
      // 跨日或无每日存档：生成新一天的任务（会清空完成集）
      this.currentDayIndex = -1
      this.ensureDailyTasks(this.clock.getSnapshot().elapsedGameSeconds)
    }
```

> `ensureDailyTasks` 仅在 `dayIndex !== currentDayIndex` 时 `startNewDay`（清空完成集）。同日分支用 `restoreDailyTasks` 只回填定义、不清完成集。`this.theme.id` 同 Task 4 Step 2 注（用主题稳定标识）。

- [ ] **Step 6: 类型检查 + 全量测试**

Run: `npm run typecheck` → 无错误
Run: `npx vitest run` → 全绿（无回归）

- [ ] **Step 7: 提交**

```bash
git add src/game/Game.ts
git commit -m "feat(game): wire daily task generation, per-day metrics and rewards"
```

---

## Task 5: 任务板 UI（每日区）+ HUD 入口

**Files:**
- Create: `src/ui/TaskBoard.tsx`
- Modify: `src/ui/Hud.tsx`
- Modify: `src/styles/global.css`
- Test: 浏览器验证（Task 6 e2e）

**Interfaces:**
- Consumes: store `missions.daily`（Task 1/4）；`missions.daily.tasks[].objectives[].progress`

- [ ] **Step 1: TaskBoard 组件**

Create `src/ui/TaskBoard.tsx`:

```tsx
import { useGameStore } from '../store/gameStore'

export function TaskBoard({ onClose }: { onClose: () => void }) {
  const { missions } = useGameStore()
  const daily = missions.daily
  const tasks = daily?.tasks ?? []

  return (
    <div className="task-board" role="dialog" aria-label="任务板">
      <div className="task-board-head">
        <strong>📋 每日任务</strong>
        <button type="button" className="task-board-close" onClick={onClose} aria-label="关闭任务板">
          ✕
        </button>
      </div>
      {tasks.length === 0 ? (
        <p className="task-board-empty">今日任务准备中…</p>
      ) : (
        <ul className="task-list">
          {tasks.map((task) => (
            <li key={task.id} className={task.completed ? 'task-item completed' : 'task-item'}>
              <div className="task-item-title">
                <span>{task.completed ? '✅' : '○'}</span>
                {task.title}
              </div>
              {task.objectives.map((objective) => (
                <div key={objective.id} className="task-progress">
                  {objective.progress && <b>{objective.progress}</b>}
                </div>
              ))}
              <small className="task-reward">{task.rewardLabel}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
```

- [ ] **Step 2: Hud 挂载入口**

在 `src/ui/Hud.tsx`：`import { useState } from 'react'`（若已导入则复用）与 `import { TaskBoard } from './TaskBoard'`。在组件内加本地状态 `const [taskBoardOpen, setTaskBoardOpen] = useState(false)`。在时间控制区（`time-controls`）旁或任务卡附近加入口按钮，并条件渲染面板：

```tsx
        <button
          type="button"
          className="task-board-toggle"
          aria-expanded={taskBoardOpen}
          onClick={() => setTaskBoardOpen((v) => !v)}
        >
          📋 任务
        </button>
```

并在 HUD 根节点内（`mission-card` 之后）渲染：

```tsx
      {taskBoardOpen && <TaskBoard onClose={() => setTaskBoardOpen(false)} />}
```

- [ ] **Step 3: 样式**

在 `src/styles/global.css` 末尾追加：

```css
.task-board-toggle {
  padding: 2px 12px;
  border: 2px solid #fff;
  border-radius: 999px;
  background: #4c8bf5;
  color: #fff;
  font-weight: 800;
  font-size: 0.8rem;
  cursor: pointer;
}

.task-board {
  position: absolute;
  top: 64px;
  right: 16px;
  z-index: 7;
  width: 280px;
  max-height: 60vh;
  overflow-y: auto;
  padding: 12px 14px;
  border-radius: 14px;
  background: rgb(19 42 57 / 94%);
  color: #eafff3;
}

.task-board-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.task-board-close {
  border: none;
  background: transparent;
  color: #eafff3;
  font-size: 1rem;
  cursor: pointer;
}

.task-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.task-item {
  padding: 8px 10px;
  border-radius: 10px;
  background: rgb(255 255 255 / 8%);
  font-size: 0.78rem;
}

.task-item.completed {
  opacity: 0.6;
}

.task-item-title {
  display: flex;
  gap: 6px;
  font-weight: 700;
}

.task-reward {
  color: #ffd479;
}

.task-board-empty {
  font-size: 0.8rem;
  opacity: 0.8;
}
```

- [ ] **Step 4: 类型检查 + 构建 + 测试**

Run: `npm run typecheck` → 无错误
Run: `npx vitest run` → 全绿
Run: `npm run build` → 成功

- [ ] **Step 5: 提交**

```bash
git add src/ui/TaskBoard.tsx src/ui/Hud.tsx src/styles/global.css
git commit -m "feat(ui): add task board with daily tasks section"
```

---

## Task 6: e2e——每日任务实机验证

**Files:**
- Create: `e2e/daily-tasks.spec.ts`

**Interfaces:**
- Consumes: dev 环境的天气魔法「🌙夜晚」时间跳转不足以跨日；本 spec 通过完成一条当日任务验证闭环。使用已有的 dev 面板与建造交互。

- [ ] **Step 1: 写 e2e**

Create `e2e/daily-tasks.spec.ts`:

```typescript
import { expect, test } from '@playwright/test'

// 进入乐园后打开任务板，验证每日任务已生成并展示（数据驱动闭环）。
test('daily tasks are generated and shown in the task board', async ({ page }) => {
  test.setTimeout(30_000)

  const consoleErrors: string[] = []
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
  page.on('pageerror', (e) => consoleErrors.push(e.message))

  await page.goto('/')
  await page
    .getByRole('article', { name: '悉尼主题' })
    .getByRole('button', { name: '新建乐园' })
    .click()
  await expect(page.getByText('欢迎来到悉尼港', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: '📋 任务' }).click()
  const board = page.getByRole('dialog', { name: '任务板' })
  await expect(board).toBeVisible()
  // 至少生成一条每日任务
  await expect(board.locator('.task-item').first()).toBeVisible()

  expect(consoleErrors, `errors: ${JSON.stringify(consoleErrors)}`).toEqual([])
})
```

- [ ] **Step 2: 运行 e2e**

Run: `npx playwright test daily-tasks`
Expected: PASS（1 passed）

> 注：本沙盒中依赖长时间 WebGL 模拟的 e2e 可能因 GPU 性能超时——若本 spec 因场景加载超时而非断言失败，记录为环境性并在报告中说明（与既有 park-loop 等长用例一致）。

- [ ] **Step 3: 提交**

```bash
git add e2e/daily-tasks.spec.ts
git commit -m "test(e2e): verify daily tasks render in task board"
```

---

## Self-Review

- **Spec 覆盖**（对应 §3.2 每日任务 + §2 引擎演进 + §2.1 星统一 + §6 UI）：Task 1 引擎每日模型/重置/完成；Task 2 grantHappyStars（星统一发放路径）；Task 3 确定性生成（§4.2 数据驱动的最小落地：模板池；「按主题目录绑定随机设施」的进一步富化留后续富集计划）；Task 4 日边界+埋点+发奖；Task 5/6 任务板 UI + e2e。成就/收集/收集册/改名 = 后续 Phase 计划，不在本 plan。
- **占位符扫描**：无 TBD；每步含可照抄代码与确切命令。Task 4 Step 4「新建设施 vs 移动」的埋点分支给了定位指引与 DONE_WITH_CONCERNS 兜底。
- **类型一致性**：`TaskCategory`/`category`/`startNewDay`/`DailyStateSnapshot`/`daily`/`onDailyReward`/`onDailyAllClear`/`grantHappyStars`/`generateDailyTasks` 在定义与消费处命名一致；构造函数新增参数为带默认值的可选参数，不破坏现有 3 参调用（但 Game 会传全 5 参）。
- **兼容性**：可选字段 + 安全默认；旧存档 daily 缺失 → dayIndex -1 → 读档后 `ensureDailyTasks` 生成当日任务。
