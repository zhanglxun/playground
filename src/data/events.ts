import type { ParkEventDefinition, ParkEventType } from '../domain/events/ParkEvent'

export const PARK_EVENT_DEFINITIONS = {
  'rain-shower': {
    id: 'rain-shower',
    name: '海港阵雨',
    durationSeconds: 45,
    cooldownSeconds: 120,
    weight: 4,
  },
  'visitor-surge': {
    id: 'visitor-surge',
    name: '游客高峰',
    durationSeconds: 60,
    cooldownSeconds: 150,
    weight: 3,
  },
  'facility-breakdown': {
    id: 'facility-breakdown',
    name: '设施故障',
    durationSeconds: 0,
    cooldownSeconds: 180,
    weight: 2,
  },
} as const satisfies Record<ParkEventType, ParkEventDefinition>
