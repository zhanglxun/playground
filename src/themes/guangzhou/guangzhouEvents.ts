import type { ParkEventDefinition, ParkEventType } from '../../domain/events/ParkEvent'

export const GUANGZHOU_EVENT_DEFINITIONS = {
  'rain-shower': {
    id: 'rain-shower',
    name: '珠江骤雨',
    kind: 'timed',
    activeLabel: '游客步行减速',
    effects: { walkingSpeedMultiplier: 0.7 },
    durationSeconds: 45,
    cooldownSeconds: 120,
    weight: 4,
  },
  'visitor-surge': {
    id: 'visitor-surge',
    name: '花城游客潮',
    kind: 'timed',
    activeLabel: '入园上限 +10',
    effects: { visitorTargetBonus: 10 },
    durationSeconds: 60,
    cooldownSeconds: 150,
    weight: 3,
  },
  'facility-breakdown': {
    id: 'facility-breakdown',
    name: '设施故障',
    kind: 'facility-breakdown',
    activeLabel: '正在维修',
    effects: {},
    durationSeconds: 0,
    cooldownSeconds: 180,
    weight: 2,
  },
} as const satisfies Record<ParkEventType, ParkEventDefinition>
