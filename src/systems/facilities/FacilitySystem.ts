import type { FacilityDefinition, FacilityInstance } from '../../domain/facilities/Facility'
import { ParkBuildSystem } from '../../domain/build/ParkBuildSystem'
import type { VisitorInstance } from '../../domain/visitors/Visitor'

export interface FacilitySystemVisitorPort {
  beginRide: (visitorId: string, definition?: FacilityDefinition) => boolean
  chargeAndFinishRide: (
    visitorId: string,
    ticketPrice: number,
    definition?: FacilityDefinition,
  ) => boolean
  getActiveVisitors: () => readonly VisitorInstance[]
  /**
   * 把一位乘客从设施上放下来、让他重新找去处（不收钱、不加开心值）。用于运行被故障或
   * 断路打断、以及付不起票的乘客——不放下来的话他会永远停在"乘坐中"，还会占着设施。
   * 可选：缺省时退化为 0 元结算。
   */
  releaseRide?: (visitorId: string) => boolean
}

export interface FacilitySystemOptions {
  boardingSeconds?: number
  safetyCheckSeconds?: number
  unloadingSeconds?: number
  cleaningSeconds?: number
  onRevenue?: (facilityId: string, amount: number, visitorCount: number) => void
  onRideCompleted?: (facilityId: string, visitorCount: number) => void
}

export class FacilitySystem {
  private readonly phaseElapsed = new Map<string, number>()
  private readonly boardingSeconds: number
  private readonly safetyCheckSeconds: number
  private readonly unloadingSeconds: number
  private readonly cleaningSeconds: number

  constructor(
    private readonly builds: ParkBuildSystem,
    private readonly definitions: Readonly<Record<string, FacilityDefinition>>,
    private readonly visitors: FacilitySystemVisitorPort,
    private readonly options: FacilitySystemOptions = {},
  ) {
    this.boardingSeconds = options.boardingSeconds ?? 1.5
    this.safetyCheckSeconds = options.safetyCheckSeconds ?? 1
    this.unloadingSeconds = options.unloadingSeconds ?? 1
    this.cleaningSeconds = options.cleaningSeconds ?? 1
  }

  update(deltaSeconds: number): void {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0)
      throw new RangeError('设施更新时间步无效')
    const activeVisitors = this.visitors.getActiveVisitors()
    const activeIds = new Set(activeVisitors.map(({ id }) => id))
    this.builds.pruneFacilityVisitors(activeIds)
    activeVisitors.forEach((visitor) => {
      if (
        visitor.state === 'queueing' &&
        visitor.target?.kind === 'facility' &&
        visitor.target.entityId
      ) {
        this.builds.enqueueVisitor(visitor.target.entityId, visitor.id)
      }
    })

    for (const facility of this.builds.getSnapshot().facilities) {
      this.updateFacility(facility, deltaSeconds)
    }
  }

  private updateFacility(facility: FacilityInstance, deltaSeconds: number): void {
    const definition = this.definitions[facility.definitionId]
    if (
      !definition ||
      facility.status === 'closed' ||
      facility.status === 'broken' ||
      facility.status === 'repairing'
    ) {
      this.phaseElapsed.delete(facility.id)
      return
    }
    // 上一批乘客还挂在设施上、却已不在乘坐流程里：运行途中被故障或断路（关闭）打断，
    // 修好 / 接回路后直接回到了空闲。不放下来的话 `beginRideBatch` 永远返回空批次，设施就在
    // 「上车中 ⇄ 空闲」之间死循环，面板上是"有人排队、一直上车"（2026-09-28 水上摩托实机）。
    if (
      facility.ridingVisitorIds.length > 0 &&
      (facility.status === 'idle' || facility.status === 'boarding')
    ) {
      this.releaseStrandedRiders(facility)
    }
    const elapsed = (this.phaseElapsed.get(facility.id) ?? 0) + deltaSeconds

    switch (facility.status) {
      case 'idle':
        if (facility.queueVisitorIds.length > 0) this.transition(facility.id, 'boarding')
        break
      case 'boarding':
        if (elapsed >= this.boardingSeconds) {
          const batch = this.builds.beginRideBatch(facility.id, definition.capacity)
          batch.forEach((visitorId) => this.visitors.beginRide(visitorId, definition))
          this.transition(facility.id, batch.length > 0 ? 'safety-check' : 'idle')
        } else this.phaseElapsed.set(facility.id, elapsed)
        break
      case 'safety-check':
        if (elapsed >= this.safetyCheckSeconds) this.transition(facility.id, 'running')
        else this.phaseElapsed.set(facility.id, elapsed)
        break
      case 'running':
        if (elapsed >= definition.cycleDurationSeconds) this.transition(facility.id, 'unloading')
        else this.phaseElapsed.set(facility.id, elapsed)
        break
      case 'unloading':
        if (elapsed >= this.unloadingSeconds) this.completeRide(facility, definition)
        else this.phaseElapsed.set(facility.id, elapsed)
        break
      case 'cleaning':
        if (elapsed >= this.cleaningSeconds) this.transition(facility.id, 'idle')
        else this.phaseElapsed.set(facility.id, elapsed)
        break
    }
  }

  private completeRide(facility: FacilityInstance, definition: FacilityDefinition): void {
    const paidVisitorIds = facility.ridingVisitorIds.filter((visitorId) =>
      this.visitors.chargeAndFinishRide(visitorId, definition.ticketPrice, definition),
    )
    // 付不起票的乘客也要放下来，否则他们停在"乘坐中"再也不会离开。
    for (const visitorId of facility.ridingVisitorIds)
      if (!paidVisitorIds.includes(visitorId)) this.release(visitorId)
    const revenue = this.builds.finishRideBatch(facility.id, paidVisitorIds, definition.ticketPrice)
    if (revenue > 0) this.options.onRevenue?.(facility.id, revenue, paidVisitorIds.length)
    if (paidVisitorIds.length > 0)
      this.options.onRideCompleted?.(facility.id, paidVisitorIds.length)
    this.transition(facility.id, 'cleaning')
  }

  private releaseStrandedRiders(facility: FacilityInstance): void {
    for (const visitorId of facility.ridingVisitorIds) this.release(visitorId)
    this.builds.finishRideBatch(facility.id, [], 0)
    facility.ridingVisitorIds = []
  }

  private release(visitorId: string): void {
    if (this.visitors.releaseRide) this.visitors.releaseRide(visitorId)
    else this.visitors.chargeAndFinishRide(visitorId, 0)
  }

  private transition(facilityId: string, status: FacilityInstance['status']): void {
    this.builds.setFacilityStatus(facilityId, status)
    this.phaseElapsed.set(facilityId, 0)
  }
}
