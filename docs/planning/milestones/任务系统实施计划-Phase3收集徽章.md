# 任务系统 Phase 3 · 主题区收集 + 徽章/收集册 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 新增「主题区收集」任务分类（建成主题区→产出星+徽章）与「徽章/收集册」奖励层。这是任务系统四大分类的最后一块。

**Architecture:** 收集任务与成就同属「一次性/并行/永久」，**复用成就完成机制**：把「按主题 zonePacks 生成的收集任务」与 `ACHIEVEMENT_DEFINITIONS` 合并成同一 one-time 列表传入引擎，靠 `category`（'achievement' | 'collection'）在 UI 区分。徽章作为奖励类型（`MissionReward.badgeId`）由 `ProgressionSystem` 统一持有（`badgeIds`），任务完成时经 Game 回调发放，并发布到 store 供「收集册」渲染。收集任务绑定既有 `zone:formed:{zonePackId}` 指标（Game.ts:1006 已埋点）。装饰解锁奖励本期不做（留后续），收集奖励=星+徽章。

**Tech Stack:** TypeScript · Vite · Zustand · Vitest · React · Playwright

## Global Constraints

- 测试 `npx vitest run <path>`；类型 `npm run typecheck`；构建 `npm run build`；e2e `npx playwright test <spec>`。
- **快乐星唯一权威 = `ProgressionSystem`**；徽章同样由 `ProgressionSystem` 持有（`badgeIds: Set<string>`，只增不减，去重）。
- **收集/成就 = 一次性、永久、并行**，复用现有 `completeReadyAchievements` 机制（合并列表，勿新增第 4 套完成机制）。
- **向后兼容**：`MissionReward.badgeId?`、`ProgressionSnapshot.badgeIds?`、任务快照 `category?` 均可选；旧存档缺失安全默认（空徽章集/category 视为 achievement）。
- **数据驱动可扩展**：收集任务由 `theme.content?.zonePacks` 生成（新增主题区自动新增收集任务）；无 zonePacks 的主题收集区为空态，不报错。
- 现有教程/每日/成就行为、数值、存档不得回归。UI 中文，图标沿用（⭐/🪙/📋/🏆/🧩/🎖️）。

---

## File Structure

| 文件 | 职责 | 变更 |
|---|---|---|
| `src/domain/progression/Progression.ts` | 成长类型 | `ProgressionReward`/`ProgressionSnapshot` 加可选 `badgeId`/`badgeIds` |
| `src/systems/progression/ProgressionSystem.ts` | 成长/经济 | 徽章集 `grantBadge`/快照读写 |
| `src/domain/missions/TutorialMissionSystem.ts` | 任务引擎 | 任务快照加 `category`（每日+成就块）；`MissionReward.badgeId?` |
| `src/domain/missions/collectionTasks.ts` | 收集数据 | 新建：`generateCollectionTasks(zonePacks)` |
| `src/domain/missions/achievementDefinitions.ts` | 成就数据 | 每条加 `badgeId` |
| `src/game/Game.ts` | 聚合 | 合并 one-time 列表；发奖回调加发徽章；发布 badges |
| `src/store/gameStore.ts` | UI 状态 | 新增 `badges: string[]` + setter |
| `src/ui/TaskBoard.tsx` | 任务板 | 加「🧩收集 / 🎖️收集册」分区 |
| `src/styles/global.css` | 样式 | 徽章墙样式 |
| `e2e/collection-badges.spec.ts` | e2e | 新建：收集/收集册区渲染 |

---

## Task 1: 徽章基础设施（ProgressionSystem + reward 类型）

**Files:**
- Modify: `src/domain/progression/Progression.ts`
- Modify: `src/systems/progression/ProgressionSystem.ts`
- Test: `src/systems/progression/ProgressionSystem.test.ts`

**Interfaces:**
- Produces: `ProgressionReward.badgeId?: string`；`ProgressionSnapshot.badgeIds?: string[]`；`ProgressionSystem.grantBadge(id: string): void`（去重、单调）；`getSnapshot().badgeIds: string[]`

- [ ] **Step 1: 写失败测试**

在 `ProgressionSystem.test.ts` 的「可用余额与扣星」describe 块内追加：

```typescript
  it('grantBadge 去重累加并入快照', () => {
    const system = new ProgressionSystem()
    system.grantBadge('b1')
    system.grantBadge('b1')
    system.grantBadge('b2')
    expect(system.getSnapshot().badgeIds).toEqual(['b1', 'b2'])
  })

  it('grantBadge 拒绝空 id', () => {
    const system = new ProgressionSystem()
    expect(() => system.grantBadge('')).toThrow()
  })

  it('徽章可存档恢复；旧快照无 badgeIds 默认空', () => {
    const system = new ProgressionSystem()
    system.grantBadge('b1')
    const snap = system.serialize()
    const restored = new ProgressionSystem()
    restored.restore(snap)
    expect(restored.getSnapshot().badgeIds).toEqual(['b1'])

    const legacy = new ProgressionSystem()
    const { badgeIds, ...legacySnap } = snap
    void badgeIds
    legacy.restore(legacySnap as typeof snap)
    expect(legacy.getSnapshot().badgeIds).toEqual([])
  })
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run src/systems/progression/ProgressionSystem.test.ts`
Expected: FAIL（`grantBadge`/`badgeIds` 未定义）

- [ ] **Step 3: 实现**

在 `Progression.ts`：
- `ProgressionReward` 接口加 `badgeId?: string`。
- `ProgressionSnapshot` 接口加 `badgeIds?: string[]`。

在 `ProgressionSystem.ts`：
- 字段区加 `private readonly badgeIds = new Set<string>()`。
- 新增方法（放在 `grantHappyStars` 之后）：

```typescript
  /** 发放徽章（去重、单调）。 */
  grantBadge(id: string): void {
    if (!id.trim()) throw new Error('徽章 ID 不能为空')
    this.badgeIds.add(id)
  }
```

- `getSnapshot()` 返回对象追加 `badgeIds: [...this.badgeIds],`。
- `restore()` 中追加：`this.badgeIds.clear(); snapshot.badgeIds?.forEach((id) => this.badgeIds.add(id))`。
- 文件顶部 `cloneSnapshot`（若存在，复制数组处）追加 `badgeIds: [...(snapshot.badgeIds ?? [])],`，使 `serialize()` 深拷贝该数组。
- `validateSnapshot()` 追加：`if (snapshot.badgeIds !== undefined && !Array.isArray(snapshot.badgeIds)) throw new RangeError('成长存档无效')`。

- [ ] **Step 4: 运行确认通过 + 类型**

Run: `npx vitest run src/systems/progression/ProgressionSystem.test.ts` → PASS
Run: `npm run typecheck` → 无错误

- [ ] **Step 5: 提交**

```bash
git add src/domain/progression/Progression.ts src/systems/progression/ProgressionSystem.ts src/systems/progression/ProgressionSystem.test.ts
git commit -m "feat(progression): add badge collection (grantBadge + snapshot)"
```

---

## Task 2: 引擎——任务快照加 `category` + `MissionReward.badgeId`

**Files:**
- Modify: `src/domain/missions/TutorialMissionSystem.ts`
- Test: `src/domain/missions/TutorialMissionSystem.test.ts`

**Interfaces:**
- Produces: `DailyTaskSnapshot.category?: TaskCategory`（每日+成就块快照均带上）；`MissionReward.badgeId?: string`

- [ ] **Step 1: 写失败测试**

追加：

```typescript
describe('任务快照 category', () => {
  it('成就快照带 category', () => {
    const system = new TutorialMissionSystem(
      [], [], () => {}, () => {}, () => {}, undefined,
      [{
        id: 'c1', category: 'collection', title: 'c1', rewardLabel: '',
        reward: { coins: 0, happyStars: 1, badgeId: 'badge-c1' },
        objectives: [{ id: 'o', label: 'o', metric: 'zone:formed:x', target: 1, progress: 'fraction' }],
      }],
      () => {},
    )
    const t = system.getSnapshot().achievements?.tasks[0]
    expect(t?.category).toBe('collection')
  })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run src/domain/missions/TutorialMissionSystem.test.ts`
Expected: FAIL（快照无 category）

- [ ] **Step 3: 实现**

- `MissionReward` 接口加 `badgeId?: string`。
- `DailyTaskSnapshot` 接口加 `category?: TaskCategory`。
- `getSnapshot()` 中「每日」块与「成就」块的 task 映射对象各追加 `category: task.category,`。

- [ ] **Step 4: 运行确认通过**

Run: `npx vitest run src/domain/missions/TutorialMissionSystem.test.ts` → PASS
Run: `npm run typecheck` → 无错误

- [ ] **Step 5: 提交**

```bash
git add src/domain/missions/TutorialMissionSystem.ts src/domain/missions/TutorialMissionSystem.test.ts
git commit -m "feat(tasks): expose task category in snapshot; add badgeId reward field"
```

---

## Task 3: 收集任务生成器 + 成就徽章

**Files:**
- Create: `src/domain/missions/collectionTasks.ts`
- Modify: `src/domain/missions/achievementDefinitions.ts`
- Test: `src/domain/missions/collectionTasks.test.ts`

**Interfaces:**
- Consumes: `MissionDefinition`；`ZonePack`（`{ id: string; name: string; icon?: string }`，来自 `../../themes/types`）
- Produces: `generateCollectionTasks(zonePacks: readonly { id: string; name: string; icon?: string }[]): MissionDefinition[]`；`ACHIEVEMENT_DEFINITIONS` 每条含 `reward.badgeId`

- [ ] **Step 1: 写失败测试**

Create `src/domain/missions/collectionTasks.test.ts`:

```typescript
import { describe, expect, it } from 'vitest'
import { generateCollectionTasks } from './collectionTasks'

const zones = [
  { id: 'art-garden', name: '艺术花园', icon: '🎨' },
  { id: 'seine-riverside', name: '塞纳河畔', icon: '☕' },
]

describe('generateCollectionTasks', () => {
  it('每个主题区一条 collection 任务，绑定 zone:formed 指标，带徽章', () => {
    const tasks = generateCollectionTasks(zones)
    const perZone = tasks.filter((t) => t.id.startsWith('collection:zone:'))
    expect(perZone).toHaveLength(2)
    expect(perZone.every((t) => t.category === 'collection')).toBe(true)
    expect(perZone[0]!.objectives[0]!.metric).toBe('zone:formed:art-garden')
    expect(perZone.every((t) => Boolean(t.reward.badgeId))).toBe(true)
  })

  it('附带一条“集齐全部”大奖任务，目标覆盖所有区', () => {
    const tasks = generateCollectionTasks(zones)
    const grand = tasks.find((t) => t.id === 'collection:all')
    expect(grand).toBeTruthy()
    expect(grand!.objectives.map((o) => o.metric).sort()).toEqual(
      ['zone:formed:art-garden', 'zone:formed:seine-riverside'],
    )
  })

  it('无主题区返回空数组', () => {
    expect(generateCollectionTasks([])).toEqual([])
  })
})
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run src/domain/missions/collectionTasks.test.ts`
Expected: FAIL（模块不存在）

- [ ] **Step 3: 实现**

Create `src/domain/missions/collectionTasks.ts`:

```typescript
import type { MissionDefinition } from './TutorialMissionSystem'

interface ZoneLike {
  id: string
  name: string
  icon?: string
}

export function generateCollectionTasks(zonePacks: readonly ZoneLike[]): MissionDefinition[] {
  if (zonePacks.length === 0) return []

  const perZone: MissionDefinition[] = zonePacks.map((zone) => ({
    id: `collection:zone:${zone.id}`,
    category: 'collection' as const,
    title: `建成${zone.icon ?? ''}${zone.name}`,
    rewardLabel: '⭐×2 · 🎖️',
    reward: { coins: 0, happyStars: 2, badgeId: `zone:${zone.id}` },
    objectives: [
      {
        id: `zone-${zone.id}`,
        label: `建成${zone.name}`,
        metric: `zone:formed:${zone.id}`,
        target: 1,
        progress: 'fraction' as const,
      },
    ],
  }))

  const grand: MissionDefinition = {
    id: 'collection:all',
    category: 'collection',
    title: '集齐本城全部主题区',
    rewardLabel: '⭐×3 · 🎖️',
    reward: { coins: 0, happyStars: 3, badgeId: 'zone:all' },
    objectives: zonePacks.map((zone) => ({
      id: `all-${zone.id}`,
      label: zone.name,
      metric: `zone:formed:${zone.id}`,
      target: 1,
      progress: 'fraction' as const,
    })),
  }

  return [...perZone, grand]
}
```

在 `src/domain/missions/achievementDefinitions.ts` 的生成映射中，为每条成就追加 `badgeId`（值 = 该成就 id），即在返回对象里加：

```typescript
    reward: { coins: 0, happyStars: tier.stars, badgeId: `achv:${group.group}:${tier.target}` },
```

（保持 id 与 badgeId 一致；`reward` 现有字段扩展，不改其余。）

- [ ] **Step 4: 运行确认通过 + 提交**

Run: `npx vitest run src/domain/missions/collectionTasks.test.ts` → PASS
Run: `npx vitest run src/domain/missions/achievementDefinitions.test.ts` → 仍 PASS
Run: `npm run typecheck` → 无错误

```bash
git add src/domain/missions/collectionTasks.ts src/domain/missions/collectionTasks.test.ts src/domain/missions/achievementDefinitions.ts
git commit -m "feat(tasks): add collection task generator; badge ids on achievements"
```

---

## Task 4: Game 接线——合并 one-time 列表、发徽章、发布 badges

**Files:**
- Modify: `src/game/Game.ts`
- Modify: `src/store/gameStore.ts`
- Test: `npm run typecheck` + 全量 `npx vitest run` 无回归

**Interfaces:**
- Consumes: `generateCollectionTasks`（Task 3）；`ACHIEVEMENT_DEFINITIONS`（含 badgeId）；`ProgressionSystem.grantBadge`（Task 1）
- Produces: store `badges: string[]` + `setBadges`

- [ ] **Step 1: store 加 badges**

在 `src/store/gameStore.ts`：状态字段加 `badges: string[]`；默认 `badges: []`；新增 setter `setBadges: (badges: string[]) => void` 类型与实现 `setBadges: (badges) => set({ badges })`。

- [ ] **Step 2: Game 合并 one-time 定义 + 发徽章 + 发布**

在 `Game.ts` import：

```typescript
import { generateCollectionTasks } from '../domain/missions/collectionTasks'
```

构造 `TutorialMissionSystem` 时，把第 7 参从 `ACHIEVEMENT_DEFINITIONS` 改为合并列表：

```typescript
      [...ACHIEVEMENT_DEFINITIONS, ...generateCollectionTasks(theme.content?.zonePacks ?? [])],
```

发奖回调（`onAchievementReward`，第 8 参）内追加发徽章：

```typescript
      (task) => {
        if (task.reward.happyStars) this.progressionSystem.grantHappyStars(task.reward.happyStars)
        if (task.reward.badgeId) this.progressionSystem.grantBadge(task.reward.badgeId)
        this.publishProgression()
        this.setActionMessage(`${task.category === 'collection' ? '收集完成' : '成就达成'}：${task.title}，${task.rewardLabel}`)
        this.syncMissionState()
      },
```

在 `publishProgression()` 内追加发布徽章：

```typescript
    useGameStore.getState().setBadges(progression.badgeIds ?? [])
```

（`progression` 即 `this.progressionSystem.getSnapshot()`；若该方法未取 snapshot，则先取。）

- [ ] **Step 3: 类型检查 + 全量**

Run: `npm run typecheck` → 无错误
Run: `npx vitest run` → 全绿（无回归）

- [ ] **Step 4: 提交**

```bash
git add src/game/Game.ts src/store/gameStore.ts
git commit -m "feat(game): merge collection tasks, grant badges, publish badges"
```

---

## Task 5: 任务板「收集 / 收集册」分区

**Files:**
- Modify: `src/ui/TaskBoard.tsx`
- Modify: `src/styles/global.css`
- Test: 浏览器验证（Task 6）

**Interfaces:**
- Consumes: store `missions.achievements.tasks`（含 category）、`badges`

- [ ] **Step 1: TaskBoard 加两区**

改 `src/ui/TaskBoard.tsx`：`Tab` 类型扩为 `'daily' | 'achievement' | 'collection' | 'badges'`。用 `missions.achievements?.tasks ?? []` 按 `category` 过滤：成就区 = category==='achievement'，收集区 = category==='collection'。徽章区渲染 `useGameStore().badges`。

```tsx
import { useState } from 'react'
import { useGameStore } from '../store/gameStore'

type Tab = 'daily' | 'achievement' | 'collection' | 'badges'

export function TaskBoard({ onClose }: { onClose: () => void }) {
  const { missions, badges } = useGameStore()
  const [tab, setTab] = useState<Tab>('daily')
  const oneTime = missions.achievements?.tasks ?? []
  const items =
    tab === 'daily'
      ? missions.daily?.tasks ?? []
      : tab === 'achievement'
        ? oneTime.filter((t) => t.category === 'achievement')
        : tab === 'collection'
          ? oneTime.filter((t) => t.category === 'collection')
          : []

  const TABS: { key: Tab; label: string }[] = [
    { key: 'daily', label: '📅 每日' },
    { key: 'achievement', label: '🏆 成就' },
    { key: 'collection', label: '🧩 收集' },
    { key: 'badges', label: '🎖️ 收集册' },
  ]

  return (
    <div className="task-board" role="dialog" aria-label="任务板">
      <div className="task-board-head">
        <strong>📋 任务</strong>
        <button type="button" className="task-board-close" onClick={onClose} aria-label="关闭任务板">
          ✕
        </button>
      </div>
      <div className="task-board-tabs">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            className={tab === t.key ? 'task-tab active' : 'task-tab'}
            aria-pressed={tab === t.key}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'badges' ? (
        badges.length === 0 ? (
          <p className="task-board-empty">还没有收集到徽章</p>
        ) : (
          <div className="badge-wall">
            {badges.map((id) => (
              <span key={id} className="badge-chip" title={id}>
                🎖️
              </span>
            ))}
          </div>
        )
      ) : items.length === 0 ? (
        <p className="task-board-empty">
          {tab === 'daily' ? '今日任务准备中…' : tab === 'collection' ? '本城暂无可收集的主题区' : '暂无成就'}
        </p>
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
.badge-wall {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 4px 0;
}

.badge-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: rgb(255 255 255 / 10%);
  font-size: 1.1rem;
}
```

- [ ] **Step 3: 类型 + 测试 + 构建**

Run: `npm run typecheck` → 无错误
Run: `npx vitest run` → 全绿
Run: `npm run build` → 成功

- [ ] **Step 4: 提交**

```bash
git add src/ui/TaskBoard.tsx src/styles/global.css
git commit -m "feat(ui): add collection and badge-book tabs to task board"
```

---

## Task 6: e2e——收集/收集册区渲染

**Files:**
- Create: `e2e/collection-badges.spec.ts`

- [ ] **Step 1: 写 e2e**

Create `e2e/collection-badges.spec.ts`:

```typescript
import { expect, test } from '@playwright/test'

// 打开任务板，切到「收集」「收集册」区，验证渲染（空态亦可，无报错）。
test('collection and badge-book tabs render in the task board', async ({ page }) => {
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

  await board.getByRole('button', { name: '🧩 收集' }).click()
  await expect(board.getByText(/主题区|建成/).first()).toBeVisible()

  await board.getByRole('button', { name: '🎖️ 收集册' }).click()
  await expect(board.getByText(/徽章/).first()).toBeVisible()

  expect(errors, `errors: ${JSON.stringify(errors)}`).toEqual([])
})
```

> 注：悉尼当前无 zonePacks → 收集区显示空态文案「本城暂无可收集的主题区」（匹配 `/主题区/`）；收集册空态「还没有收集到徽章」（匹配 `/徽章/`）。断言用空态文案即可通过；若后续悉尼加入 zonePacks，`/建成/` 亦匹配。

- [ ] **Step 2: 运行 e2e**

Run: `npx playwright test collection-badges`
Expected: PASS（1 passed）

- [ ] **Step 3: 提交**

```bash
git add e2e/collection-badges.spec.ts
git commit -m "test(e2e): verify collection and badge-book tabs render"
```

---

## Self-Review

- **Spec 覆盖**（spec §3.4 主题区收集 + §5 徽章/收集册）：Task 1 徽章基建（ProgressionSystem 单一持有）；Task 2 快照 category（UI 区分成就/收集）+ reward.badgeId；Task 3 收集任务生成（按 zonePacks，含集齐大奖）+ 成就徽章；Task 4 合并 one-time 列表复用成就机制、发徽章、发布 badges；Task 5/6 UI + e2e。装饰解锁奖励（§3.4 提及）本期不做，留后续。
- **占位符扫描**：无 TBD；每步含可照抄代码与命令。
- **类型一致性**：`badgeId`（reward）/`badgeIds`（progression 快照 + store）/`grantBadge`/`generateCollectionTasks`/`category`（任务快照）在定义与消费处一致；收集任务与成就合并进同一列表由 `completeReadyAchievements`（Phase 2）统一处理，无新增完成机制。
- **兼容性**：全部新增字段可选 + 安全默认；无 zonePacks 主题收集区空态；旧存档无 badgeIds/category 安全恢复。
- **复用**：收集=成就机制复用（回应 Phase 2 审查的三处重复中「achievement/collection 本质同构」——两者合一，不再新增第 4 套）。
