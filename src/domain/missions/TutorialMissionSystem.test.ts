import { describe, expect, it, vi } from 'vitest'

import type { FacilityInstance } from '../facilities/Facility'
import {
  SYDNEY_INITIAL_UNLOCKED_FACILITY_IDS,
  SYDNEY_MISSIONS,
} from '../../themes/sydney/sydneyMissions'
import type { MissionDefinition } from './TutorialMissionSystem'
import { MISSION_METRICS, TutorialMissionSystem } from './TutorialMissionSystem'

const createSydneyMissions = (
  onReward: ConstructorParameters<typeof TutorialMissionSystem>[2],
): TutorialMissionSystem =>
  new TutorialMissionSystem(SYDNEY_MISSIONS, SYDNEY_INITIAL_UNLOCKED_FACILITY_IDS, onReward)

const carousel = (connected: boolean): FacilityInstance => ({
  id: 'carousel-1',
  definitionId: 'carousel',
  gridPosition: { x: 1, y: 1 },
  rotation: 0,
  status: connected ? 'idle' : 'closed',
  level: 1,
  durability: 100,
  queueVisitorIds: [],
  ridingVisitorIds: [],
  totalRevenue: 0,
  ...(connected ? { entranceNodeId: 'road:2:5' } : {}),
})

describe('TutorialMissionSystem', () => {
  it('completes missions sequentially and grants each reward only once', () => {
    const reward = vi.fn()
    const missions = createSydneyMissions(reward)
    missions.updateFacilities([carousel(true)])
    missions.recordFacilityUses('carousel', 5)
    expect(reward).not.toHaveBeenCalled()
    missions.recordCameraMoved()
    missions.recordCameraZoomed()
    missions.recordCameraReset()
    expect(reward).toHaveBeenCalledTimes(3)
    expect(missions.getSnapshot()).toMatchObject({
      currentMission: { id: 'tutorial-4' },
      completedMissionIds: ['tutorial-1', 'tutorial-2', 'tutorial-3'],
      happyStars: 1,
      unlockedFacilityIds: ['carousel', 'bench', 'ice-cream-shop', 'toilet'],
    })
    missions.recordCameraReset()
    missions.recordFacilityUses('carousel', 2)
    expect(reward).toHaveBeenCalledTimes(3)
  })

  it('completes public-service missions and unlocks trash bins', () => {
    const reward = vi.fn()
    const missions = createSydneyMissions(reward)
    missions.updateFacilities([
      carousel(true),
      { ...carousel(true), id: 'bench-1', definitionId: 'bench' },
      { ...carousel(true), id: 'bench-2', definitionId: 'bench' },
      { ...carousel(true), id: 'shop-1', definitionId: 'ice-cream-shop' },
      { ...carousel(true), id: 'bin-1', definitionId: 'trash-bin' },
      { ...carousel(true), id: 'bin-2', definitionId: 'trash-bin' },
    ])
    missions.recordFacilityUses('carousel', 5)
    missions.recordCameraMoved()
    missions.recordCameraZoomed()
    missions.recordCameraReset()
    missions.recordFacilityUses('bench', 3)
    missions.recordFacilityUses('ice-cream-shop', 5)
    missions.updateCleanliness(80)
    expect(missions.getSnapshot()).toMatchObject({
      currentMission: { id: 'tutorial-7' },
      completedMissionIds: [
        'tutorial-1',
        'tutorial-2',
        'tutorial-3',
        'tutorial-4',
        'tutorial-5',
        'tutorial-6',
      ],
      happyStars: 4,
      unlockedFacilityIds: expect.arrayContaining(['ferris-wheel']),
    })
    expect(missions.isFacilityUnlocked('trash-bin')).toBe(true)
    expect(reward).toHaveBeenCalledTimes(6)
  })

  it('completes M3 large-ride, event and free-build missions', () => {
    const missions = createSydneyMissions(() => undefined)
    const facilities = [
      carousel(true),
      { ...carousel(true), id: 'bench-1', definitionId: 'bench' },
      { ...carousel(true), id: 'bench-2', definitionId: 'bench' },
      { ...carousel(true), id: 'shop-1', definitionId: 'ice-cream-shop' },
      { ...carousel(true), id: 'bin-1', definitionId: 'trash-bin' },
      { ...carousel(true), id: 'bin-2', definitionId: 'trash-bin' },
      { ...carousel(true), id: 'wheel-1', definitionId: 'ferris-wheel' },
      { ...carousel(true), id: 'coaster-1', definitionId: 'roller-coaster' },
    ]
    missions.updateFacilities(facilities)
    missions.recordCameraMoved()
    missions.recordCameraZoomed()
    missions.recordCameraReset()
    missions.recordFacilityUses('carousel', 5)
    missions.recordFacilityUses('bench', 3)
    missions.recordFacilityUses('ice-cream-shop', 5)
    missions.updateCleanliness(80)
    missions.recordFacilityUses('ferris-wheel', 12)
    missions.recordFacilityUses('roller-coaster', 8)
    missions.recordParkEvent()
    missions.recordRepairCompleted()
    missions.updateParkLevel(3)

    expect(missions.getSnapshot()).toMatchObject({
      currentMission: null,
      freeBuildUnlocked: true,
      happyStars: 9,
    })
    expect(missions.isFacilityUnlocked('roller-coaster')).toBe(true)
  })

  it('reports objective progress and keeps the bench locked initially', () => {
    const missions = createSydneyMissions(() => undefined)
    missions.recordCameraMoved()
    expect(missions.getSnapshot().currentMission).toMatchObject({
      id: 'tutorial-1',
      objectives: [{ completed: true }, { completed: false }, { completed: false }],
    })
    expect(missions.isFacilityUnlocked('bench')).toBe(false)
  })

  it('restores completed tutorial progress without replaying rewards', () => {
    const first = createSydneyMissions(() => undefined)
    first.recordCameraMoved()
    first.recordCameraZoomed()
    first.recordCameraReset()
    const reward = vi.fn()
    const restored = createSydneyMissions(reward)
    restored.restore(first.getSnapshot())
    expect(restored.getSnapshot().currentMission?.id).toBe('tutorial-2')
    expect(restored.getSnapshot().completedMissionIds).toEqual(['tutorial-1'])
    expect(reward).not.toHaveBeenCalled()
  })

  it('根据已完成任务补齐旧存档缺失的设施解锁', () => {
    const missions = createSydneyMissions(() => undefined)
    const legacy = createSydneyMissions(() => undefined).getSnapshot()
    missions.restore({
      ...legacy,
      completedMissionIds: [
        'tutorial-1',
        'tutorial-2',
        'tutorial-3',
        'tutorial-4',
        'tutorial-5',
        'tutorial-6',
      ],
      unlockedFacilityIds: ['carousel', 'bench', 'ice-cream-shop', 'toilet', 'trash-bin'],
      metrics: undefined,
    })

    expect(missions.isFacilityUnlocked('ferris-wheel')).toBe(true)
    expect(missions.getSnapshot().currentMission?.id).toBe('tutorial-7')
  })

  it('通过语义指标跟踪任意主题设施，无需修改任务系统', () => {
    const reward = vi.fn()
    const missions = new TutorialMissionSystem(
      [
        {
          id: 'guangzhou-landmark-ride',
          title: '乘坐广州塔观光舱',
          rewardLabel: '奖励：1 颗星',
          reward: { coins: 0, happyStars: 1 },
          objectives: [
            {
              id: 'build-gondola',
              label: '建造观光舱',
              metric: MISSION_METRICS.facilityBuilt('canton-tower-gondola'),
              target: 1,
            },
            {
              id: 'ride-gondola',
              label: '服务 3 位游客',
              metric: MISSION_METRICS.facilityUsed('canton-tower-gondola'),
              target: 3,
            },
          ],
        },
      ],
      ['canton-tower-gondola'],
      reward,
    )

    missions.updateFacilities([
      { ...carousel(true), id: 'gondola-1', definitionId: 'canton-tower-gondola' },
    ])
    missions.recordFacilityUses('canton-tower-gondola', 3)

    expect(missions.getSnapshot()).toMatchObject({
      currentMission: null,
      completedMissionIds: ['guangzhou-landmark-ride'],
      happyStars: 1,
    })
    expect(reward).toHaveBeenCalledTimes(1)
  })
})

describe('完成判定的顺序语义', () => {
  const def = (
    id: string,
    metric: string,
    target: number,
    category: MissionDefinition['category'],
  ) =>
    ({
      id,
      category,
      title: id,
      rewardLabel: '',
      reward: { coins: 0, happyStars: 1 },
      objectives: [{ id: `${id}-o`, label: id, metric, target, progress: 'fraction' }],
    }) as MissionDefinition

  it('教程按顺序：前一条没达标时，后一条即使目标已满足也不完成', () => {
    const rewarded: string[] = []
    const system = new TutorialMissionSystem(
      [def('t1', 'm:a', 5, 'tutorial'), def('t2', 'm:b', 1, 'tutorial')],
      [],
      (m) => rewarded.push(m.id),
    )
    system.recordMetric('m:b', 1)
    expect(rewarded).toEqual([])
    system.recordMetric('m:a', 5)
    // 一次判定内连续完成：t1 完成后 t2 已满足，随即完成
    expect(rewarded).toEqual(['t1', 't2'])
  })

  it('每日任务并行：前一条没达标时，后一条达标即完成', () => {
    const rewarded: string[] = []
    const system = new TutorialMissionSystem(
      [],
      [],
      () => {},
      (t) => rewarded.push(t.id),
    )
    system.startNewDay(1, [def('d1', 'daily:a', 5, 'daily'), def('d2', 'daily:b', 1, 'daily')])
    system.recordMetric('daily:b', 1)
    expect(rewarded).toEqual(['d2'])
  })

  it('成就并行：前一条没达标时，后一条达标即完成', () => {
    const rewarded: string[] = []
    const system = new TutorialMissionSystem(
      [],
      [],
      () => {},
      () => {},
      () => {},
      undefined,
      [def('a1', 'achv:a', 5, 'achievement'), def('a2', 'achv:b', 1, 'achievement')],
      (t) => rewarded.push(t.id),
    )
    system.recordMetric('achv:b', 1)
    expect(rewarded).toEqual(['a2'])
  })

  it('教程奖励改动的指标会让同一轮判定里的下一条立刻达标', () => {
    // 奖励发放会写 park:happy-stars；抽取判定逻辑时若先算出"待完成列表"再统一发奖，会漏掉这一条。
    const rewarded: string[] = []
    const system = new TutorialMissionSystem(
      [def('t1', 'm:a', 1, 'tutorial'), def('t2', MISSION_METRICS.happyStars, 1, 'tutorial')],
      [],
      (m) => rewarded.push(m.id),
    )
    system.recordMetric('m:a', 1)
    expect(rewarded).toEqual(['t1', 't2'])
  })
})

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
    const system = new TutorialMissionSystem(
      [],
      [],
      () => {},
      (t) => rewarded.push(t.id),
    )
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
    const system = new TutorialMissionSystem(
      [],
      [],
      () => {},
      (t) => rewarded.push(t.id),
    )
    system.startNewDay(1, [dailyDef('d1', 'daily:rides', 5)])
    system.recordMetric('daily:rides', 5)
    expect(rewarded).toEqual(['d1'])
    expect(system.getSnapshot().daily?.completedIds).toEqual(['d1'])
    system.recordMetric('daily:rides', 3)
    expect(rewarded).toEqual(['d1']) // 不重复发
  })

  it('全部完成触发 onDailyAllClear 一次', () => {
    let allClear = 0
    const system = new TutorialMissionSystem(
      [],
      [],
      () => {},
      () => {},
      () => {
        allClear += 1
      },
    )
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
    const system = new TutorialMissionSystem(
      [],
      [],
      () => {},
      () => {},
      () => {
        allClear += 1
      },
    )
    system.startNewDay(1, [dailyDef('d1', 'daily:rides', 2)])
    system.recordMetric('daily:rides', 2)
    expect(allClear).toBe(1)
    system.startNewDay(2, [dailyDef('d1', 'daily:rides', 2)])
    expect(system.getSnapshot().daily?.completedIds).toEqual([])
    expect(system.getSnapshot().daily?.allClearRewarded).toBe(false)
  })

  it('每日快照可存档并恢复', () => {
    const system = new TutorialMissionSystem(
      [],
      [],
      () => {},
      () => {},
    )
    system.startNewDay(4, [dailyDef('d1', 'daily:rides', 5)])
    system.recordMetric('daily:rides', 5)
    const snap = system.getSnapshot()
    const restored = new TutorialMissionSystem(
      [],
      [],
      () => {},
      () => {},
    )
    restored.restore(snap)
    expect(restored.getSnapshot().daily?.dayIndex).toBe(4)
    expect(restored.getSnapshot().daily?.completedIds).toEqual(['d1'])
  })

  it('旧快照无 daily 字段可安全恢复', () => {
    const system = new TutorialMissionSystem(
      [],
      [],
      () => {},
      () => {},
    )
    const legacy = system.getSnapshot()
    delete (legacy as { daily?: unknown }).daily
    const restored = new TutorialMissionSystem(
      [],
      [],
      () => {},
      () => {},
    )
    expect(() => restored.restore(legacy)).not.toThrow()
    expect(restored.getSnapshot().daily?.dayIndex).toBe(-1)
  })
})

describe('快乐星累计指标统一', () => {
  it('注入 getter 时 happyStars 指标读外部累计值', () => {
    let total = 0
    const system = new TutorialMissionSystem(
      [],
      [],
      () => {},
      () => {},
      () => {},
      () => total,
    )
    total = 7
    // 通过一个以 happyStars 为目标的每日任务验证指标取值来自 getter
    system.startNewDay(0, [
      {
        id: 'x',
        category: 'daily',
        title: 'x',
        rewardLabel: '',
        reward: { coins: 0, happyStars: 0 },
        objectives: [
          { id: 'o', label: 'o', metric: 'park:happy-stars', target: 5, progress: 'fraction' },
        ],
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
        objectives: [
          { id: 'o', label: 'o', metric: 'park:happy-stars', target: 3, progress: 'fraction' },
        ],
      },
    ])
    // 注意 startNewDay 只清零 daily:* 指标，不动 park:happy-stars
    expect(system.getSnapshot().daily?.completedIds).toEqual(['y'])
  })

  describe('任务快照 category', () => {
    it('成就快照带 category', () => {
      const system = new TutorialMissionSystem(
        [],
        [],
        () => {},
        () => {},
        () => {},
        undefined,
        [
          {
            id: 'c1',
            category: 'collection',
            title: 'c1',
            rewardLabel: '',
            reward: { coins: 0, happyStars: 1, badgeId: 'badge-c1' },
            objectives: [
              { id: 'o', label: 'o', metric: 'zone:formed:x', target: 1, progress: 'fraction' },
            ],
          },
        ],
        () => {},
      )
      const t = system.getSnapshot().achievements?.tasks[0]
      expect(t?.category).toBe('collection')
    })
  })

  describe('成就', () => {
    const achv = (
      id: string,
      metric: string,
      target: number,
      stars: number,
    ): MissionDefinition => ({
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
        [],
        [],
        () => {},
        () => {},
        () => {},
        undefined,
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
        [],
        [],
        () => {},
        () => {},
        () => {},
        undefined,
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
        [],
        [],
        () => {},
        () => {},
        () => {},
        undefined,
        [achv('a1', 'achv:rides', 50, 1)],
        () => {},
      )
      system.recordMetric('achv:rides', 50)
      const snap = system.getSnapshot()
      expect(snap.achievements?.completedIds).toEqual(['a1'])
      const restoredRewarded: string[] = []
      const restored = new TutorialMissionSystem(
        [],
        [],
        () => {},
        () => {},
        () => {},
        undefined,
        [achv('a1', 'achv:rides', 50, 1)],
        (t) => restoredRewarded.push(t.id),
      )
      restored.restore(snap)
      expect(restored.getSnapshot().achievements?.completedIds).toEqual(['a1'])
      // 恢复后不重复发奖：再次记录不触发
      restored.recordMetric('achv:rides', 100)
      expect(restoredRewarded).toEqual([])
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

  describe('skipTutorial', () => {
    it('未达成任何目标时也能一次性发放全部教程奖励并标记完成', () => {
      const rewarded: string[] = []
      const missions = createSydneyMissions((mission) => rewarded.push(mission.id))
      missions.skipTutorial()
      const snapshot = missions.getSnapshot()
      expect(snapshot.currentMission).toBeNull()
      expect(rewarded).toEqual(SYDNEY_MISSIONS.map(({ id }) => id))
      expect(snapshot.freeBuildUnlocked).toBe(true)
      const allUnlockedFacilityIds = new Set(
        (SYDNEY_MISSIONS as readonly MissionDefinition[]).flatMap(
          ({ reward }) => reward.unlockFacilityIds ?? [],
        ),
      )
      for (const id of allUnlockedFacilityIds) {
        expect(missions.isFacilityUnlocked(id)).toBe(true)
      }
    })

    it('已完成部分教程时跳过，不重复发放已拿到的奖励', () => {
      const rewarded: string[] = []
      const missions = createSydneyMissions((mission) => rewarded.push(mission.id))
      missions.recordCameraMoved()
      missions.recordCameraZoomed()
      missions.recordCameraReset()
      expect(rewarded).toEqual(['tutorial-1'])
      missions.skipTutorial()
      expect(rewarded).toEqual(SYDNEY_MISSIONS.map(({ id }) => id))
      expect(missions.getSnapshot().currentMission).toBeNull()
    })

    it('教程已全部完成时再次跳过是无操作', () => {
      const rewarded: string[] = []
      const missions = createSydneyMissions((mission) => rewarded.push(mission.id))
      missions.skipTutorial()
      const rewardedAfterFirstSkip = [...rewarded]
      missions.skipTutorial()
      expect(rewarded).toEqual(rewardedAfterFirstSkip)
    })
  })
})
