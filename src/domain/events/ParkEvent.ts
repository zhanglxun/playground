export type ParkEventType = 'rain-shower' | 'visitor-surge' | 'facility-breakdown'

export interface ParkEventDefinition {
  id: ParkEventType
  name: string
  kind: 'timed' | 'facility-breakdown'
  activeLabel: string
  effects: {
    visitorTargetBonus?: number
    walkingSpeedMultiplier?: number
  }
  durationSeconds: number
  cooldownSeconds: number
  weight: number
}

export interface ActiveParkEvent {
  id: string
  type: ParkEventType
  startedAtSeconds: number
  remainingSeconds: number
  facilityId?: string
}

export interface ParkEventHistoryEntry {
  id: string
  type: ParkEventType
  startedAtSeconds: number
  endedAtSeconds: number
  facilityId?: string
}

export interface ParkEventState {
  elapsedSeconds: number
  nextEventInSeconds: number
  nextEventSequence: number
  activeEvents: ActiveParkEvent[]
  history: ParkEventHistoryEntry[]
  cooldowns: Partial<Record<ParkEventType, number>>
}

export function createParkEventState(nextEventInSeconds: number): ParkEventState {
  if (!Number.isFinite(nextEventInSeconds) || nextEventInSeconds < 0) {
    throw new RangeError('下次事件时间必须是非负有限数')
  }
  return {
    elapsedSeconds: 0,
    nextEventInSeconds,
    nextEventSequence: 1,
    activeEvents: [],
    history: [],
    cooldowns: {},
  }
}
