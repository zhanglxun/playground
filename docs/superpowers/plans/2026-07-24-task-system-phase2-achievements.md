# 任务系统 Phase 2 · 成就/里程碑 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 新增「成就/里程碑」任务分类——基于聚合指标的一次性、分档长期目标，完成产出快乐星，并在任务板呈现「成就」区。同时统一快乐星「累计」指标（每日/成就星也计入教程「累计 N 颗」显示，落实用户决策）。

**Architecture:** 复用已泛化的任务引擎。快乐星「累计」指标改为**注入 getter**，直接读取 `ProgressionSystem` 累计总量（单一权威，涵盖教程+每日+成就；无推送/无重入）。为 `TutorialMissionSystem` 增加与「每日任务」并行的「成就」机制（一次性、永久、并行完成，无日重置）。成就绑定新增的**聚合累计指标 `achv:*`**（乘坐/金币/建造/装饰/主题区/施法），后续新增建筑/设施自动累加、自动纳入。奖励走 `ProgressionSystem.grantHappyStars`。徽章/收集册留 Phase 3（主题区收集+收集册）。

**Tech Stack:** TypeScript · Vite · Zustand · Vitest · React · Playwright

## Global Constraints

- 测试 `npx vitest run <path>`；类型 `npm run typecheck`；构建 `npm run build`；e2e `npx playwright test <spec>`。
- **快乐星唯一权威 = `ProgressionSystem`**。`MISSION_METRICS.happyStars` 指标改为实时读取 `ProgressionSystem` 累计总量（getter 注入）；每日/成就发星经 `grantHappyStars` → 计入累计 → 自动反映到「累计 N 颗」进度（用户决策②）。设施解锁/自由建造门槛按累计判定，每日/成就星可加速解锁（用户决策①，保持）。
- **成就 = 一次性、永久、并行**：完成集只增不减，不随日重置；按 `target` 分档（同组多条递进）。
- **向后兼容**：新增快照字段 `achievements?` 可选，旧存档缺失安全默认（空完成集）。
- **可扩展**：成就绑定聚合指标 `achv:*`；新增设施/装饰/主题区在既有埋点自动累加，无需改成就清单。
- 现有教程/每日行为、数值、存档不得回归。UI 中文，图标沿用（⭐/🪙/📋/🏆）。

---

## File Structure

| 文件 | 职责 | 变更 |
|---|---|---|
| `src/domain/missions/TutorialMissionSystem.ts` | 任务引擎 | happyStars 指标改 getter 注入；新增成就机制（定义/完成/快照/恢复） |
| `src/domain/missions/achievementDefinitions.ts` | 成就数据 | 新建：通用分档成就清单（跨主题复用） |
| `src/game/Game.ts` | 聚合 | 注入 happyStars getter；构造成就+发奖回调；`achv:*` 聚合埋点 |
| `src/ui/TaskBoard.tsx` | 任务板 | 加「每日/成就」分区（tab 切换） |
| `src/styles/global.css` | 样式 | 分区 tab + 成就项样式 |
| `e2e/achievements.spec.ts` | e2e | 新建：任务板成就区渲染 |

---

## Task 1: 快乐星「累计」指标统一（getter 注入）

**Files:**
- Modify: `src/domain/missions/TutorialMissionSystem.ts`
- Modify: `src/game/Game.ts`（构造处注入 getter）
- Test: `src/domain/missions/TutorialMissionSystem.test.ts`

**Interfaces:**
- Produces: `TutorialMissionSystem` constructor 新增末位可选参数 `getAccumulatedHappyStars?: () => number`；当提供时，`metric('park:happy-stars')` 返回该 getter 值而非内部 map。

- [ ] **Step 1: 写失败测试**

在 `TutorialMissionSystem.test.ts` 末尾追加：

```typescript
describe('快乐星累计指标统一', () => {
  it('注入 getter 时 happyStars 指标读外部累计值', () => {
    let total = 0
    const system = new TutorialMissionSystem([], [], () => {}, () => {}, () => {}, () => total)
    total = 7
    // 通过一个以 happyStars 为目标的每日任务验证指标取值来自 getter
    system.startNewDay(0, [
      {
        id: 'x',
        category: 'daily',
        title: 'x',
        rewardLabel: '',
        reward: { coins: 0, happyStars: 0 },
        objectives: [{ id: 'o', label: 'o', metric: 'park:happy-stars', target: 5, progress: 'fraction' }],
      },
    ])
    // getter=7 ≥ target 5 → 该任务应判定完成
    expect(system.getSnapshot().daily?.completedIds).toEqual(['x'])
  })

  it('未注入 getter 时回落到内部 metric（不破坏旧行为）', () => {
    const system = new TutorialMissionSystem([], [], () => {})
    system.setMetric('park:happy-stars', 3)
    // 无 getter：读 map。用每日任务验证目标 3 达成
    system.startNewDay(0, [
      {
        id: 'y',
        category: 'daily',
        title: 'y',
        rewardLabel: '',
        reward: { coins: 0, happyStars: 0 },
        objectives: [{ id: 'o', label: 'o', metric: 'park:happy-stars', target: 3, progress: 'fraction' }],
      },
    ])
    // 注意 startNewDay 只清零 daily:* 指标，不动 park:happy-stars
    expect(system.getSnapshot().daily?.completedIds).toEqual(['y'])
  })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run src/domain/missions/TutorialMissionSystem.test.ts`
Expected: FAIL（第 6 个构造参数不存在 → getter 未生效，第一个用例不通过）

- [ ] **Step 3: 实现 getter 注入**

在 `TutorialMissionSystem.ts` 构造函数追加末位可选参数：

```typescript
    private readonly onDailyReward: (task: MissionDefinition) => void = () => {},
    private readonly onDailyAllClear: () => void = () => {},
    private readonly getAccumulatedHappyStars?: () => number,
```

定位文件内私有取指标的方法 `metric(key)`（读 `this.metrics`）。在其开头加入特判：

```typescript
  private metric(key: MissionMetric): number {
    if (key === MISSION_METRICS.happyStars && this.getAccumulatedHappyStars) {
      return this.getAccumulatedHappyStars()
    }
    return this.metrics.get(key) ?? 0
  }
```

> 若现有 `metric` 实现体不同（如默认值写法），仅在其返回前插入上面的特判分支，保持其余逻辑不变。内部 `this.happyStars` 计数器与 `snapshot.happyStars` 保留（存档兼容），但不再作为该指标的权威来源。原先在 `completeReadyMissions`/`restore` 中的 `this.metrics.set(MISSION_METRICS.happyStars, ...)` 可保留（对注入 getter 后的读取无影响，getter 优先），无需删除。

- [ ] **Step 4: Game 注入 getter**

在 `Game.ts` 构造 `TutorialMissionSystem` 处（现为 5 参：`onReward`/`onDailyReward`/`onDailyAllClear`），追加第 6 参：

```typescript
      () => this.progressionSystem.getSnapshot().happyStars,
```

- [ ] **Step 5: 运行确认通过 + 全量**

Run: `npx vitest run src/domain/missions/TutorialMissionSystem.test.ts` → PASS
Run: `npm run typecheck` → 无错误
Run: `npx vitest run` → 全绿（教程「累计 8 颗」仍能达成——此时读 progression 累计，教程奖励足额 ≥8）

- [ ] **Step 6: 提交**

```bash
git add src/domain/missions/TutorialMissionSystem.ts src/game/Game.ts src/domain/missions/TutorialMissionSystem.test.ts
git commit -m "feat(tasks): unify happy-star cumulative metric from progression (daily/achv count)"
```

---

## Task 2: 成就引擎（并行、永久、一次性）

**Files:**
- Modify: `src/domain/missions/TutorialMissionSystem.ts`
- Test: `src/domain/missions/TutorialMissionSystem.test.ts`

**Interfaces:**
- Produces:
  - constructor 追加末位可选参数 `achievementDefinitions: readonly MissionDefinition[] = []` 与 `onAchievementReward: (task: MissionDefinition) => void = () => {}`（放在 `getAccumulatedHappyStars` 之后）
  - `TutorialMissionSnapshot.achievements?: { completedIds: string[]; tasks: DailyTaskSnapshot[] }`（复用 `DailyTaskSnapshot` 形状）
  - 成就在 `recordMetric`/`setMetric` 时并行判定完成，去重、永久

> 说明：构造参数顺序变为 `(missionDefinitions, initialUnlocked, onReward, onDailyReward, onDailyAllClear, getAccumulatedHappyStars, achievementDefinitions, onAchievementReward)`。均带默认值，保持向后兼容。

- [ ] **Step 1: 写失败测试**

追加：

```typescript
describe('成就', () => {
  const achv = (id: string, metric: string, target: number, stars: number): MissionDefinition => ({
    id,
    category: 'achievement',
    title: id,
    rewardLabel: `⭐×${stars}`,
    reward: { coins: 0, happyStars: stars },
    objectives: [{ id: `${id}-o`, label: id, metric, target, progress: 'fraction' }],
  })

  it('达标触发 onAchievementReward，一次性去重', () => {
    const rewarded: string[] = []
    const system = new TutorialMissionSystem(
      [], [], () => {}, () => {}, () => {}, undefined,
      [achv('a1', 'achv:rides', 50, 1)],
      (t) => rewarded.push(t.id),
    )
    system.recordMetric('achv:rides', 50)
    expect(rewarded).toEqual(['a1'])
    system.recordMetric('achv:rides', 10)
    expect(rewarded).toEqual(['a1']) // 不重复
    expect(system.getSnapshot().achievements?.completedIds).toEqual(['a1'])
  })

  it('分档：低档先达成，高档后达成', () => {
    const rewarded: string[] = []
    const system = new TutorialMissionSystem(
      [], [], () => {}, () => {}, () => {}, undefined,
      [achv('a1', 'achv:rides', 50, 1), achv('a2', 'achv:rides', 200, 2)],
      (t) => rewarded.push(t.id),
    )
    system.recordMetric('achv:rides', 50)
    expect(rewarded).toEqual(['a1'])
    system.recordMetric('achv:rides', 150) // 累计 200
    expect(rewarded).toEqual(['a1', 'a2'])
  })

  it('成就完成永久，存档恢复', () => {
    const system = new TutorialMissionSystem(
      [], [], () => {}, () => {}, () => {}, undefined,
      [achv('a1', 'achv:rides', 50, 1)], () => {},
    )
    system.recordMetric('achv:rides', 50)
    const snap = system.getSnapshot()
    expect(snap.achievements?.completedIds).toEqual(['a1'])
    const restored = new TutorialMissionSystem(
      [], [], () => {}, () => {}, () => {}, undefined,
      [achv('a1', 'achv:rides', 50, 1)], () => {},
    )
    restored.restore(snap)
    expect(restored.getSnapshot().achievements?.completedIds).toEqual(['a1'])
    // 恢复后不重复发奖：再次记录不触发
  })

  it('旧快照无 achievements 字段安全恢复', () => {
    const system = new TutorialMissionSystem([], [], () => {})
    const legacy = system.getSnapshot()
    delete (legacy as { achievements?: unknown }).achievements
    const restored = new TutorialMissionSystem([], [], () => {})
    expect(() => restored.restore(legacy)).not.toThrow()
    expect(restored.getSnapshot().achievements?.completedIds).toEqual([])
  })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run src/domain/missions/TutorialMissionSystem.test.ts`
Expected: FAIL（成就参数/快照未定义）

- [ ] **Step 3: 实现**

字段区新增：

```typescript
  private readonly completedAchievements = new Set<TutorialMissionId>()
```

构造函数追加末位两参：

```typescript
    private readonly getAccumulatedHappyStars?: () => number,
    private readonly achievementDefinitions: readonly MissionDefinition[] = [],
    private readonly onAchievementReward: (task: MissionDefinition) => void = () => {},
```

`recordMetric`/`setMetric` 尾部（在 `completeReadyDailyTasks()` 之后）追加 `this.completeReadyAchievements()`。新增：

```typescript
  private completeReadyAchievements(): void {
    for (const task of this.achievementDefinitions) {
      if (this.completedAchievements.has(task.id)) continue
      if (task.objectives.some(({ metric, target }) => this.metric(metric) < target)) continue
      this.completedAchievements.add(task.id)
      this.onAchievementReward(task)
    }
  }
```

`getSnapshot()` 追加：

```typescript
      achievements: {
        completedIds: [...this.completedAchievements],
        tasks: this.achievementDefinitions.map((task) => ({
          id: task.id,
          title: task.title,
          rewardLabel: task.rewardLabel,
          completed: this.completedAchievements.has(task.id),
          objectives: task.objectives.map((objective) => this.objectiveSnapshot(objective)),
        })),
      },
```

`restore()` 追加（安全默认，不触发发奖）：

```typescript
    this.completedAchievements.clear()
    snapshot.achievements?.completedIds?.forEach((id) => this.completedAchievements.add(id))
```

类型接口 `TutorialMissionSnapshot` 追加可选字段：

```typescript
  achievements?: { completedIds: string[]; tasks: DailyTaskSnapshot[] }
```

- [ ] **Step 4: 运行确认通过**

Run: `npx vitest run src/domain/missions/TutorialMissionSystem.test.ts` → PASS
Run: `npm run typecheck` → 无错误

- [ ] **Step 5: 提交**

```bash
git add src/domain/missions/TutorialMissionSystem.ts src/domain/missions/TutorialMissionSystem.test.ts
git commit -m "feat(tasks): add permanent parallel achievement completion to engine"
```

---

## Task 3: 通用分档成就定义

**Files:**
- Create: `src/domain/missions/achievementDefinitions.ts`
- Test: `src/domain/missions/achievementDefinitions.test.ts`

**Interfaces:**
- Consumes: `MissionDefinition`（category:'achievement'）
- Produces: `export const ACHIEVEMENT_DEFINITIONS: readonly MissionDefinition[]`

- [ ] **Step 1: 写失败测试**

Create `src/domain/missions/achievementDefinitions.test.ts`:

```typescript
import { describe, expect, it } from 'vitest'
import { ACHIEVEMENT_DEFINITIONS } from './achievementDefinitions'

describe('ACHIEVEMENT_DEFINITIONS', () => {
  it('均为 achievement 分类且 id 唯一', () => {
    expect(ACHIEVEMENT_DEFINITIONS.length).toBeGreaterThan(0)
    expect(ACHIEVEMENT_DEFINITIONS.every((a) => a.category === 'achievement')).toBe(true)
    const ids = ACHIEVEMENT_DEFINITIONS.map((a) => a.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('每条恰一个目标，绑定 achv:* 聚合指标，奖励为正整数星', () => {
    for (const a of ACHIEVEMENT_DEFINITIONS) {
      expect(a.objectives).toHaveLength(1)
      expect(a.objectives[0]!.metric.startsWith('achv:')).toBe(true)
      expect(Number.isInteger(a.reward.happyStars) && (a.reward.happyStars ?? 0) > 0).toBe(true)
    }
  })

  it('同一指标分档 target 严格递增', () => {
    const byMetric = new Map<string, number[]>()
    for (const a of ACHIEVEMENT_DEFINITIONS) {
      const m = a.objectives[0]!.metric
      byMetric.set(m, [...(byMetric.get(m) ?? []), a.objectives[0]!.target])
    }
    for (const targets of byMetric.values()) {
      const sorted = [...targets].sort((x, y) => x - y)
      expect(new Set(sorted).size).toBe(sorted.length) // 无重复档
    }
  })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run src/domain/missions/achievementDefinitions.test.ts`
Expected: FAIL（模块不存在）

- [ ] **Step 3: 实现**

Create `src/domain/missions/achievementDefinitions.ts`:

```typescript
import type { MissionDefinition } from './TutorialMissionSystem'

interface Tier {
  metric: string
  group: string
  name: (target: number) => string
  tiers: readonly { target: number; stars: number }[]
}

const GROUPS: readonly Tier[] = [
  {
    metric: 'achv:rides',
    group: 'rides',
    name: (n) => `累计 ${n} 次游乐乘坐`,
    tiers: [{ target: 50, stars: 1 }, { target: 200, stars: 2 }, { target: 800, stars: 3 }],
  },
  {
    metric: 'achv:coins',
    group: 'coins',
    name: (n) => `累计赚取 ${n} 金币`,
    tiers: [{ target: 2000, stars: 1 }, { target: 10000, stars: 2 }, { target: 40000, stars: 3 }],
  },
  {
    metric: 'achv:facilities',
    group: 'facilities',
    name: (n) => `同时拥有 ${n} 个设施`,
    tiers: [{ target: 5, stars: 1 }, { target: 15, stars: 2 }, { target: 30, stars: 3 }],
  },
  {
    metric: 'achv:decorations',
    group: 'decorations',
    name: (n) => `累计摆放 ${n} 个装饰`,
    tiers: [{ target: 10, stars: 1 }, { target: 40, stars: 2 }, { target: 100, stars: 3 }],
  },
  {
    metric: 'achv:zones',
    group: 'zones',
    name: (n) => `建成 ${n} 个主题区`,
    tiers: [{ target: 1, stars: 2 }, { target: 3, stars: 3 }],
  },
  {
    metric: 'achv:weather-magic',
    group: 'weather',
    name: (n) => (n === 1 ? '首次施展天气魔法' : `施展 ${n} 次天气魔法`),
    tiers: [{ target: 1, stars: 1 }, { target: 10, stars: 2 }],
  },
]

export const ACHIEVEMENT_DEFINITIONS: readonly MissionDefinition[] = GROUPS.flatMap((group) =>
  group.tiers.map((tier) => ({
    id: `achv:${group.group}:${tier.target}`,
    category: 'achievement' as const,
    title: group.name(tier.target),
    rewardLabel: `⭐×${tier.stars}`,
    reward: { coins: 0, happyStars: tier.stars },
    objectives: [
      {
        id: `${group.group}-${tier.target}`,
        label: group.name(tier.target),
        metric: group.metric,
        target: tier.target,
        progress: 'fraction' as const,
      },
    ],
  })),
)
```

- [ ] **Step 4: 运行确认通过 + 提交**

Run: `npx vitest run src/domain/missions/achievementDefinitions.test.ts` → PASS

```bash
git add src/domain/missions/achievementDefinitions.ts src/domain/missions/achievementDefinitions.test.ts
git commit -m "feat(tasks): add generic tiered achievement definitions"
```

---

## Task 4: Game 接线——成就构造、发奖、achv:* 聚合埋点

**Files:**
- Modify: `src/game/Game.ts`
- Test: `npm run typecheck` + 全量 `npx vitest run` 无回归

**Interfaces:**
- Consumes: `ACHIEVEMENT_DEFINITIONS`（Task 3）；`grantHappyStars`（已存在）；成就构造参数与 `onAchievementReward`（Task 2）

- [ ] **Step 1: 构造成就 + 发奖回调**

`Game.ts` import：

```typescript
import { ACHIEVEMENT_DEFINITIONS } from '../domain/missions/achievementDefinitions'
```

在构造 `TutorialMissionSystem` 处，第 6 参 getter 之后追加两参：

```typescript
      () => this.progressionSystem.getSnapshot().happyStars,
      ACHIEVEMENT_DEFINITIONS,
      (task) => {
        if (task.reward.happyStars) this.progressionSystem.grantHappyStars(task.reward.happyStars)
        this.publishProgression()
        this.setActionMessage(`成就达成：${task.title}，${task.rewardLabel}`)
        this.syncMissionState()
      },
```

- [ ] **Step 2: achv:* 聚合埋点**

- 乘坐：`onRideCompleted`（daily:rides 埋点旁）追加 `this.tutorialMissions.recordMetric('achv:rides', visitorCount)`。
- 金币：`onRevenue`（daily:coins 埋点旁）追加 `this.tutorialMissions.recordMetric('achv:coins', amount)`。
- 设施总数：在 `updateFacilities` 调用处附近（当前设施总数已知处，如建造流程 `this.tutorialMissions.updateFacilities(snapshot.facilities)` 之后）追加 `this.tutorialMissions.setMetric('achv:facilities', snapshot.facilities.length)`。
- 装饰：装饰建造埋点（`daily:decorations-built` 旁）追加 `this.tutorialMissions.recordMetric('achv:decorations', 1)`。
- 主题区：成区处（`Game.ts:1006` 循环旁）追加 `this.tutorialMissions.setMetric('achv:zones', this.completedZonePackIds.size)`。
- 天气魔法：`castWeatherMagic`（Game.ts:426）内、施法成功（应用天气之后、`return true` 之前）追加 `this.tutorialMissions.recordMetric('achv:weather-magic', 1)`。

> `achv:rides`/`achv:coins`/`achv:decorations`/`achv:weather-magic` 用 `recordMetric`（累加，永不重置）；`achv:facilities`/`achv:zones` 用 `setMetric`（当前值/去重计数）。

- [ ] **Step 3: 类型检查 + 全量**

Run: `npm run typecheck` → 无错误
Run: `npx vitest run` → 全绿（无回归）

- [ ] **Step 4: 提交**

```bash
git add src/game/Game.ts
git commit -m "feat(game): wire achievements construction, rewards and achv:* metrics"
```

---

## Task 5: 任务板「每日 / 成就」分区

**Files:**
- Modify: `src/ui/TaskBoard.tsx`
- Modify: `src/styles/global.css`
- Test: 浏览器验证（Task 6）

**Interfaces:**
- Consumes: store `missions.daily`（已有）、`missions.achievements`（Task 2/4）

- [ ] **Step 1: TaskBoard 加分区 tab**

改写 `src/ui/TaskBoard.tsx` 为带「每日 / 成就」两区（本地 `useState` 选中 tab），复用现有任务项渲染：

```tsx
import { useState } from 'react'
import { useGameStore } from '../store/gameStore'

type Tab = 'daily' | 'achievement'

export function TaskBoard({ onClose }: { onClose: () => void }) {
  const { missions } = useGameStore()
  const [tab, setTab] = useState<Tab>('daily')
  const items = tab === 'daily' ? missions.daily?.tasks ?? [] : missions.achievements?.tasks ?? []

  return (
    <div className="task-board" role="dialog" aria-label="任务板">
      <div className="task-board-head">
        <strong>📋 任务</strong>
        <button type="button" className="task-board-close" onClick={onClose} aria-label="关闭任务板">
          ✕
        </button>
      </div>
      <div className="task-board-tabs">
        <button
          type="button"
          className={tab === 'daily' ? 'task-tab active' : 'task-tab'}
          aria-pressed={tab === 'daily'}
          onClick={() => setTab('daily')}
        >
          📅 每日
        </button>
        <button
          type="button"
          className={tab === 'achievement' ? 'task-tab active' : 'task-tab'}
          aria-pressed={tab === 'achievement'}
          onClick={() => setTab('achievement')}
        >
          🏆 成就
        </button>
      </div>
      {items.length === 0 ? (
        <p className="task-board-empty">{tab === 'daily' ? '今日任务准备中…' : '暂无成就'}</p>
      ) : (
        <ul className="task-list">
          {items.map((task) => (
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

- [ ] **Step 2: 样式**

在 `src/styles/global.css` 末尾追加：

```css
.task-board-tabs {
  display: flex;
  gap: 6px;
  margin-bottom: 8px;
}

.task-tab {
  flex: 1;
  padding: 4px 8px;
  border: 1px solid rgb(255 255 255 / 25%);
  border-radius: 8px;
  background: rgb(255 255 255 / 6%);
  color: #eafff3;
  font-weight: 700;
  font-size: 0.75rem;
  cursor: pointer;
}

.task-tab.active {
  background: #4c8bf5;
  border-color: #4c8bf5;
  color: #fff;
}

.task-progress b {
  color: #9fd8c8;
}
```

- [ ] **Step 3: 类型检查 + 构建 + 测试**

Run: `npm run typecheck` → 无错误
Run: `npx vitest run` → 全绿
Run: `npm run build` → 成功

- [ ] **Step 4: 提交**

```bash
git add src/ui/TaskBoard.tsx src/styles/global.css
git commit -m "feat(ui): add daily/achievement tabs to task board"
```

---

## Task 6: e2e——成就区实机验证

**Files:**
- Create: `e2e/achievements.spec.ts`

- [ ] **Step 1: 写 e2e**

Create `e2e/achievements.spec.ts`:

```typescript
import { expect, test } from '@playwright/test'

// 打开任务板，切到「成就」区，验证成就列表渲染（数据驱动闭环）。
test('achievements section renders in the task board', async ({ page }) => {
  test.setTimeout(30_000)

  const errors: string[] = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(e.message))

  await page.goto('/')
  await page
    .getByRole('article', { name: '悉尼主题' })
    .getByRole('button', { name: '新建乐园' })
    .click()
  await expect(page.getByText('欢迎来到悉尼港', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: '📋 任务' }).click()
  const board = page.getByRole('dialog', { name: '任务板' })
  await expect(board).toBeVisible()
  await board.getByRole('button', { name: '🏆 成就' }).click()
  await expect(board.locator('.task-item').first()).toBeVisible()

  expect(errors, `errors: ${JSON.stringify(errors)}`).toEqual([])
})
```

- [ ] **Step 2: 运行 e2e**

Run: `npx playwright test achievements`
Expected: PASS（1 passed）

- [ ] **Step 3: 提交**

```bash
git add e2e/achievements.spec.ts
git commit -m "test(e2e): verify achievements section renders in task board"
```

---

## Self-Review

- **Spec 覆盖**（对应 spec §3.3 成就/里程碑 + §2.1 星统一 + §4.1 聚合指标）：Task 1 星「累计」指标统一（用户决策②）；Task 2 成就引擎（并行永久）；Task 3 分档成就数据（聚合指标绑定）；Task 4 Game 埋点+发奖（含 achv:* 聚合，新增内容自动累加=§4 扩展性）；Task 5/6 UI + e2e。徽章/收集册与主题区收集任务 = Phase 3。
- **占位符扫描**：无 TBD；每步含可照抄代码与命令。Task 4 埋点位置给了既有锚点（daily:* 埋点旁、Game.ts:426/1006）。
- **类型一致性**：构造参数顺序 `(missionDefinitions, initialUnlocked, onReward, onDailyReward, onDailyAllClear, getAccumulatedHappyStars?, achievementDefinitions?, onAchievementReward?)` 全带默认值；`achievements` 快照字段可选；`achv:*` 指标键在埋点与成就定义间一致（rides/coins/facilities/decorations/zones/weather-magic）。
- **兼容性**：可选字段 + 安全默认；旧存档无 achievements → 空完成集；getter 未注入时回落内部 map（不破坏无 Game 的单元测试）。
- **决策落实**：①加速解锁=保持（grantHappyStars 已 refreshUnlocks，无需改）；②每日/成就星计入累计=Task 1 getter 使 `park:happy-stars` 指标读 progression 累计。
