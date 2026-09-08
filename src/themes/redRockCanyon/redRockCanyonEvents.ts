import type { ParkEventDefinition, ParkEventType } from '../../domain/events/ParkEvent'

export const RED_ROCK_CANYON_EVENT_DEFINITIONS = {
  // 沙漠的雨来得急去得快，而且真正让人走不动的是随之而来的暴洪警报。
  'rain-shower': {
    id: 'rain-shower',
    name: '峡谷暴洪警报',
    kind: 'timed',
    activeLabel: '游客步行减速',
    effects: { walkingSpeedMultiplier: 0.68 },
    durationSeconds: 40,
    cooldownSeconds: 150,
    weight: 3,
  },
  'visitor-surge': {
    id: 'visitor-surge',
    name: '日落观景高峰',
    kind: 'timed',
    activeLabel: '入园上限 +10',
    effects: { visitorTargetBonus: 10 },
    durationSeconds: 60,
    cooldownSeconds: 150,
    weight: 4,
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
