import { describe, expect, it, vi } from 'vitest'
import { FacilityMaintenanceSystem } from '../../domain/events/FacilityMaintenance'
import type { ParkEventDefinition, ParkEventType } from '../../domain/events/ParkEvent'
import { ParkEventSystem } from './ParkEventSystem'

function definitions(only: ParkEventType): Record<ParkEventType, ParkEventDefinition> {
  return {
    'rain-shower': {
      id: 'rain-shower',
      name: '雨',
      kind: 'timed',
      activeLabel: '减速',
      effects: { walkingSpeedMultiplier: 0.7 },
      durationSeconds: 5,
      cooldownSeconds: 10,
      weight: only === 'rain-shower' ? 1 : 0,
    },
    'visitor-surge': {
      id: 'visitor-surge',
      name: '高峰',
      kind: 'timed',
      activeLabel: '增加游客',
      effects: { visitorTargetBonus: 10 },
      durationSeconds: 8,
      cooldownSeconds: 10,
      weight: only === 'visitor-surge' ? 1 : 0,
    },
    'facility-breakdown': {
      id: 'facility-breakdown',
      name: '故障',
      kind: 'facility-breakdown',
      activeLabel: '维修',
      effects: {},
      durationSeconds: 0,
      cooldownSeconds: 10,
      weight: only === 'facility-breakdown' ? 1 : 0,
    },
  }
}

function maintenance() {
  return new FacilityMaintenanceSystem({
    setFacilityBroken: () => true,
    setFacilityRepairing: () => true,
    setFacilityRepaired: () => true,
  })
}

describe('ParkEventSystem', () => {
  it('阵雨按固定步时间开始、结束且同类型不重复', () => {
    const started = vi.fn()
    const ended = vi.fn()
    const system = new ParkEventSystem(
      definitions('rain-shower'),
      maintenance(),
      { getBreakdownCandidateIds: () => [], onEventStarted: started, onEventEnded: ended },
      () => 0,
      { initialDelaySeconds: 1, minIntervalSeconds: 1, maxIntervalSeconds: 1 },
    )
    system.update(1)
    expect(system.getSnapshot().activeEvents).toHaveLength(1)
    system.update(1)
    expect(system.getSnapshot().activeEvents).toHaveLength(1)
    system.update(4)
    expect(system.getSnapshot().activeEvents).toHaveLength(0)
    expect(system.getSnapshot().history).toHaveLength(1)
    expect(started).toHaveBeenCalledTimes(1)
    expect(ended).toHaveBeenCalledTimes(1)
  })

  it('游客高峰使用注入随机源并可从 JSON 状态恢复', () => {
    const system = new ParkEventSystem(
      definitions('visitor-surge'),
      maintenance(),
      { getBreakdownCandidateIds: () => [] },
      () => 0.25,
      { initialDelaySeconds: 2, minIntervalSeconds: 10, maxIntervalSeconds: 20 },
    )
    system.update(2)
    const saved = JSON.parse(JSON.stringify(system.getSnapshot()))
    const restored = new ParkEventSystem(
      definitions('visitor-surge'),
      maintenance(),
      { getBreakdownCandidateIds: () => [] },
      () => 0.25,
      { initialDelaySeconds: 99, minIntervalSeconds: 10, maxIntervalSeconds: 20 },
    )
    restored.restore(saved)
    expect(restored.getSnapshot()).toEqual(system.getSnapshot())
    expect(saved.nextEventInSeconds).toBe(12.5)
  })

  it('设施故障选取确定且需显式开始维修', () => {
    const repairs = maintenance()
    const system = new ParkEventSystem(
      definitions('facility-breakdown'),
      repairs,
      { getBreakdownCandidateIds: () => ['ride-a', 'ride-b'] },
      () => 0.75,
      {
        initialDelaySeconds: 1,
        minIntervalSeconds: 100,
        maxIntervalSeconds: 100,
        repairDurationSeconds: 12,
      },
    )
    system.update(1)
    expect(repairs.getFault('ride-b')).toMatchObject({
      status: 'broken',
      repairRemainingSeconds: 12,
    })
    expect(system.getSnapshot().history[0]).toMatchObject({
      type: 'facility-breakdown',
      facilityId: 'ride-b',
    })
    repairs.update(12)
    expect(repairs.getFault('ride-b')?.repairRemainingSeconds).toBe(12)
    repairs.startRepair('ride-b')
    repairs.update(12)
    expect(repairs.getFault('ride-b')).toBeUndefined()
  })

  it('无可故障设施时退化到其他可用事件', () => {
    const all = definitions('rain-shower')
    all['facility-breakdown'].weight = 10
    const system = new ParkEventSystem(
      all,
      maintenance(),
      { getBreakdownCandidateIds: () => [] },
      () => 0.99,
      { initialDelaySeconds: 1, minIntervalSeconds: 10, maxIntervalSeconds: 10 },
    )
    system.update(1)
    expect(system.getSnapshot().activeEvents[0]?.type).toBe('rain-shower')
  })
})
