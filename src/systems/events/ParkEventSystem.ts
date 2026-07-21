import type { FacilityMaintenanceSystem } from '../../domain/events/FacilityMaintenance'
import {
  createParkEventState,
  type ActiveParkEvent,
  type ParkEventDefinition,
  type ParkEventState,
  type ParkEventType,
} from '../../domain/events/ParkEvent'

export interface ParkEventSystemPort {
  getBreakdownCandidateIds: () => readonly string[]
  onEventStarted?: (event: Readonly<ActiveParkEvent>) => void
  onEventEnded?: (event: Readonly<ActiveParkEvent>) => void
}

export interface ParkEventSystemOptions {
  initialDelaySeconds?: number
  minIntervalSeconds?: number
  maxIntervalSeconds?: number
  repairDurationSeconds?: number
  maxHistoryEntries?: number
}

export class ParkEventSystem {
  private state: ParkEventState
  private readonly minIntervalSeconds: number
  private readonly maxIntervalSeconds: number
  private readonly repairDurationSeconds: number
  private readonly maxHistoryEntries: number

  constructor(
    private readonly definitions: Readonly<Record<ParkEventType, ParkEventDefinition>>,
    private readonly maintenance: FacilityMaintenanceSystem,
    private readonly port: ParkEventSystemPort,
    private readonly random: () => number = Math.random,
    options: ParkEventSystemOptions = {},
  ) {
    this.minIntervalSeconds = options.minIntervalSeconds ?? 90
    this.maxIntervalSeconds = options.maxIntervalSeconds ?? 150
    this.repairDurationSeconds = options.repairDurationSeconds ?? 30
    this.maxHistoryEntries = options.maxHistoryEntries ?? 30
    validateRange(this.minIntervalSeconds, this.maxIntervalSeconds)
    this.state = createParkEventState(options.initialDelaySeconds ?? this.nextInterval())
  }

  update(deltaSeconds: number): void {
    validateTime(deltaSeconds)
    if (deltaSeconds === 0) return
    this.state.elapsedSeconds += deltaSeconds
    this.tickCooldowns(deltaSeconds)
    this.tickActiveEvents(deltaSeconds)
    this.state.nextEventInSeconds -= deltaSeconds
    if (this.state.nextEventInSeconds <= 0) {
      this.tryStartEvent()
      this.state.nextEventInSeconds = this.nextInterval()
    }
  }

  getSnapshot(): ParkEventState {
    return structuredClone(this.state)
  }

  restore(state: ParkEventState): void {
    validateTime(state.elapsedSeconds)
    validateTime(state.nextEventInSeconds)
    if (!Number.isInteger(state.nextEventSequence) || state.nextEventSequence < 1) {
      throw new RangeError('事件序号无效')
    }
    this.state = structuredClone(state)
  }

  private tickCooldowns(deltaSeconds: number): void {
    for (const type of Object.keys(this.state.cooldowns) as ParkEventType[]) {
      this.state.cooldowns[type] = Math.max(0, (this.state.cooldowns[type] ?? 0) - deltaSeconds)
    }
  }

  private tickActiveEvents(deltaSeconds: number): void {
    const remaining: ActiveParkEvent[] = []
    for (const event of this.state.activeEvents) {
      event.remainingSeconds = Math.max(0, event.remainingSeconds - deltaSeconds)
      if (event.remainingSeconds > 0) remaining.push(event)
      else {
        this.state.history.push({
          id: event.id,
          type: event.type,
          facilityId: event.facilityId,
          startedAtSeconds: event.startedAtSeconds,
          endedAtSeconds: this.state.elapsedSeconds,
        })
        this.port.onEventEnded?.({ ...event })
      }
    }
    this.state.activeEvents = remaining
    if (this.state.history.length > this.maxHistoryEntries) {
      this.state.history.splice(0, this.state.history.length - this.maxHistoryEntries)
    }
  }

  private tryStartEvent(): boolean {
    const activeTypes = new Set(this.state.activeEvents.map(({ type }) => type))
    const eligible = Object.values(this.definitions).filter(
      ({ id, weight }) =>
        weight > 0 && !activeTypes.has(id) && (this.state.cooldowns[id] ?? 0) <= 0,
    )
    while (eligible.length > 0) {
      const definition = chooseWeighted(eligible, this.random)
      if (definition.kind !== 'facility-breakdown') return this.startTimedEvent(definition)
      const candidates = this.port
        .getBreakdownCandidateIds()
        .filter((id) => !this.maintenance.getFault(id))
      if (candidates.length > 0) {
        const index = Math.min(
          candidates.length - 1,
          Math.floor(normalizeRandom(this.random()) * candidates.length),
        )
        const facilityId = candidates[index]
        if (facilityId && this.maintenance.breakFacility(facilityId, this.repairDurationSeconds)) {
          this.recordInstantEvent(definition, facilityId)
          return true
        }
      }
      eligible.splice(eligible.indexOf(definition), 1)
    }
    return false
  }

  private startTimedEvent(definition: ParkEventDefinition): boolean {
    if (definition.durationSeconds <= 0) return false
    const event = this.createEvent(definition)
    this.state.activeEvents.push(event)
    this.state.cooldowns[definition.id] = definition.cooldownSeconds
    this.port.onEventStarted?.({ ...event })
    return true
  }

  private recordInstantEvent(definition: ParkEventDefinition, facilityId: string): void {
    const event = this.createEvent(definition, facilityId)
    this.state.cooldowns[definition.id] = definition.cooldownSeconds
    this.port.onEventStarted?.({ ...event })
    this.port.onEventEnded?.({ ...event })
    this.state.history.push({
      id: event.id,
      type: event.type,
      facilityId,
      startedAtSeconds: this.state.elapsedSeconds,
      endedAtSeconds: this.state.elapsedSeconds,
    })
  }

  private createEvent(definition: ParkEventDefinition, facilityId?: string): ActiveParkEvent {
    return {
      id: `event-${this.state.nextEventSequence++}`,
      type: definition.id,
      startedAtSeconds: this.state.elapsedSeconds,
      remainingSeconds: definition.durationSeconds,
      facilityId,
    }
  }

  private nextInterval(): number {
    return (
      this.minIntervalSeconds +
      normalizeRandom(this.random()) * (this.maxIntervalSeconds - this.minIntervalSeconds)
    )
  }
}

function chooseWeighted(
  definitions: ParkEventDefinition[],
  random: () => number,
): ParkEventDefinition {
  const total = definitions.reduce((sum, { weight }) => sum + weight, 0)
  let cursor = normalizeRandom(random()) * total
  for (const definition of definitions) {
    cursor -= definition.weight
    if (cursor < 0) return definition
  }
  const fallback = definitions[definitions.length - 1]
  if (!fallback) throw new Error('没有可选择的公园事件')
  return fallback
}

function normalizeRandom(value: number): number {
  if (!Number.isFinite(value)) throw new RangeError('随机源必须返回有限数')
  return Math.max(0, Math.min(0.9999999999999999, value))
}

function validateTime(value: number): void {
  if (!Number.isFinite(value) || value < 0) throw new RangeError('事件时间步必须是非负有限数')
}

function validateRange(min: number, max: number): void {
  validateTime(min)
  validateTime(max)
  if (max < min) throw new RangeError('事件间隔上限不能小于下限')
}
