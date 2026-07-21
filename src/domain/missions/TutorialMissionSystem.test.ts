import { describe, expect, it, vi } from 'vitest'

import type { FacilityInstance } from '../facilities/Facility'
import {
  SYDNEY_INITIAL_UNLOCKED_FACILITY_IDS,
  SYDNEY_MISSIONS,
} from '../../themes/sydney/sydneyMissions'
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
