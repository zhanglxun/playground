import type { FacilityDefinition, FacilityInstance, FacilityRotation } from '../facilities/Facility'
import {
  createFacilityInstance,
  getFacilityEntranceCoordinate,
  getFacilityOccupiedCells,
} from '../facilities/Facility'
import type { GridCoordinate } from '../world/MapGrid'
import type { PlacementFailureReason, SkippedRestoreEntry } from '../world/MapOccupancy'
import { MapOccupancy } from '../world/MapOccupancy'
import { RoadNetwork } from '../world/RoadNetwork'

export type BuildFailureReason =
  PlacementFailureReason | 'insufficient-funds' | 'facility-not-found' | 'definition-not-found'

export type BuildOperationResult<T> =
  { success: true; value: T } | { success: false; reason: BuildFailureReason }

export interface ParkBuildSnapshot {
  coins: number
  facilities: FacilityInstance[]
  canUndo: boolean
}

export interface ParkBuildSystemOptions {
  initialCoins?: number
  idFactory?: () => string
}

function cloneFacility(instance: FacilityInstance): FacilityInstance {
  return {
    ...instance,
    gridPosition: { ...instance.gridPosition },
    queueVisitorIds: [...instance.queueVisitorIds],
    ridingVisitorIds: [...instance.ridingVisitorIds],
  }
}

export class ParkBuildSystem {
  private readonly facilities = new Map<string, FacilityInstance>()
  private readonly undoBuildIds: string[] = []
  private readonly idFactory: () => string
  private nextId = 1
  private coins: number
  private freeBuildEnabled = false

  constructor(
    private readonly occupancy: MapOccupancy,
    private readonly definitions: Readonly<Record<string, FacilityDefinition>>,
    options: ParkBuildSystemOptions = {},
  ) {
    this.coins = options.initialCoins ?? 500
    this.idFactory = options.idFactory ?? (() => `facility-${this.nextId++}`)
  }

  place(
    definitionId: string,
    anchor: GridCoordinate,
    rotation: FacilityRotation,
  ): BuildOperationResult<FacilityInstance> {
    const definition = this.definitions[definitionId]
    if (!definition) return { success: false, reason: 'definition-not-found' }
    if (!this.freeBuildEnabled && this.coins < definition.buildCost) {
      return { success: false, reason: 'insufficient-funds' }
    }

    let instanceId = this.idFactory()
    let attempts = 0
    while (this.facilities.has(instanceId)) {
      if (attempts++ >= 10_000) throw new Error('无法生成唯一设施 id')
      instanceId = this.idFactory()
    }
    const instance = createFacilityInstance(instanceId, definition, anchor, rotation)
    const cells = getFacilityOccupiedCells(instance, definition)
    const placement = this.occupancy.checkPlacement(cells)
    if (!placement.valid) return { success: false, reason: placement.reason }

    this.occupancy.occupyFacility(instance, definition)
    this.facilities.set(instance.id, instance)
    if (!this.freeBuildEnabled) this.coins -= definition.buildCost
    this.undoBuildIds.push(instance.id)
    return { success: true, value: cloneFacility(instance) }
  }

  move(
    facilityId: string,
    anchor: GridCoordinate,
    rotation: FacilityRotation,
  ): BuildOperationResult<FacilityInstance> {
    const current = this.facilities.get(facilityId)
    if (!current) return { success: false, reason: 'facility-not-found' }

    const definition = this.definitions[current.definitionId]
    if (!definition) return { success: false, reason: 'definition-not-found' }

    const moved: FacilityInstance = {
      ...cloneFacility(current),
      gridPosition: { ...anchor },
      rotation,
    }
    const cells = getFacilityOccupiedCells(moved, definition)
    const placement = this.occupancy.checkPlacement(cells, { ignoreEntityId: facilityId })
    if (!placement.valid) return { success: false, reason: placement.reason }

    this.occupancy.release(facilityId)
    this.occupancy.occupyFacility(moved, definition)
    this.facilities.set(facilityId, moved)
    this.undoBuildIds.length = 0
    return { success: true, value: cloneFacility(moved) }
  }

  demolish(facilityId: string): BuildOperationResult<{ refund: number }> {
    const instance = this.facilities.get(facilityId)
    if (!instance) return { success: false, reason: 'facility-not-found' }

    const definition = this.definitions[instance.definitionId]
    if (!definition) return { success: false, reason: 'definition-not-found' }

    const refund = this.freeBuildEnabled
      ? 0
      : Math.floor(definition.buildCost * definition.refundRate)
    this.occupancy.release(facilityId)
    this.facilities.delete(facilityId)
    this.coins += refund
    this.undoBuildIds.length = 0
    return { success: true, value: { refund } }
  }

  undoLastBuild(): BuildOperationResult<{ facilityId: string; refund: number }> {
    const facilityId = this.undoBuildIds.pop()
    if (!facilityId) return { success: false, reason: 'facility-not-found' }

    const instance = this.facilities.get(facilityId)
    if (!instance) return { success: false, reason: 'facility-not-found' }
    const definition = this.definitions[instance.definitionId]
    if (!definition) return { success: false, reason: 'definition-not-found' }

    this.occupancy.release(facilityId)
    this.facilities.delete(facilityId)
    const refund = this.freeBuildEnabled ? 0 : definition.buildCost
    this.coins += refund
    return {
      success: true,
      value: { facilityId, refund },
    }
  }

  setParadeReverse(facilityId: string, reverse: boolean): void {
    const facility = this.facilities.get(facilityId)
    if (facility?.definitionId === 'carnival-parade-base') facility.paradeReverse = reverse
  }

  getFacility(facilityId: string): FacilityInstance | null {
    const instance = this.facilities.get(facilityId)
    return instance ? cloneFacility(instance) : null
  }

  canAfford(cost: number): boolean {
    return Number.isFinite(cost) && cost >= 0 && (this.freeBuildEnabled || this.coins >= cost)
  }

  spend(cost: number): boolean {
    if (!this.canAfford(cost)) return false
    if (!this.freeBuildEnabled) this.coins -= cost
    this.undoBuildIds.length = 0
    return true
  }

  setFreeBuildEnabled(enabled: boolean): void {
    this.freeBuildEnabled = enabled
  }

  grantCoins(amount: number): void {
    if (!Number.isFinite(amount) || amount < 0) throw new RangeError('金币奖励必须是非负有限数')
    this.coins += amount
  }

  enqueueVisitor(facilityId: string, visitorId: string): boolean {
    const facility = this.facilities.get(facilityId)
    if (!facility || facility.status === 'closed') return false
    if (
      facility.queueVisitorIds.includes(visitorId) ||
      facility.ridingVisitorIds.includes(visitorId)
    )
      return false
    facility.queueVisitorIds.push(visitorId)
    return true
  }

  pruneFacilityVisitors(activeVisitorIds: ReadonlySet<string>): void {
    for (const facility of this.facilities.values()) {
      facility.queueVisitorIds = facility.queueVisitorIds.filter((id) => activeVisitorIds.has(id))
      facility.ridingVisitorIds = facility.ridingVisitorIds.filter((id) => activeVisitorIds.has(id))
    }
  }

  setFacilityStatus(facilityId: string, status: FacilityInstance['status']): boolean {
    const facility = this.facilities.get(facilityId)
    if (!facility) return false
    facility.status = status
    return true
  }

  beginRideBatch(facilityId: string, capacity: number): string[] {
    const facility = this.facilities.get(facilityId)
    if (!facility || capacity <= 0 || facility.ridingVisitorIds.length > 0) return []
    const batch = facility.queueVisitorIds.splice(0, capacity)
    facility.ridingVisitorIds = batch
    return [...batch]
  }

  finishRideBatch(
    facilityId: string,
    paidVisitorIds: readonly string[],
    ticketPrice: number,
  ): number {
    const facility = this.facilities.get(facilityId)
    if (!facility) return 0
    const riders = new Set(facility.ridingVisitorIds)
    const paidCount = new Set(paidVisitorIds.filter((id) => riders.has(id))).size
    const revenue = paidCount * ticketPrice
    facility.ridingVisitorIds = []
    facility.totalRevenue += revenue
    this.coins += revenue
    return revenue
  }

  refreshRoadConnections(roads: RoadNetwork): boolean {
    let changed = false
    for (const [facilityId, facility] of this.facilities) {
      const definition = this.definitions[facility.definitionId]
      if (!definition) continue
      const entrance = getFacilityEntranceCoordinate(facility, definition)
      const connected = roads.hasRoad(entrance)
      const entranceNodeId = connected ? `road:${entrance.x}:${entrance.y}` : undefined
      const status = connected
        ? facility.status === 'closed'
          ? 'idle'
          : facility.status
        : 'closed'
      if (facility.entranceNodeId === entranceNodeId && facility.status === status) continue
      this.facilities.set(facilityId, { ...facility, entranceNodeId, status })
      changed = true
    }
    return changed
  }

  getSnapshot(): ParkBuildSnapshot {
    return {
      coins: this.coins,
      facilities: [...this.facilities.values()].map(cloneFacility),
      canUndo: this.undoBuildIds.length > 0,
    }
  }

  /**
   * 把存档里的设施放回地图。**返回放不回去的那些**，调用方负责告诉玩家。
   *
   * 见 `SkippedRestoreEntry` 上的说明：这里刻意不抛错。存档只记锚点与旋转，占格是
   * 加载时按当前 footprint 现算的，所以「早先能放、现在放不下」是正常会发生的事，
   * 不该让整个档案打不开。
   */
  restore(snapshot: Pick<ParkBuildSnapshot, 'coins' | 'facilities'>): SkippedRestoreEntry[] {
    for (const facilityId of this.facilities.keys()) this.occupancy.release(facilityId)
    this.facilities.clear()
    this.undoBuildIds.length = 0
    this.coins = snapshot.coins
    const skipped: SkippedRestoreEntry[] = []
    let highestGeneratedId = 0
    for (const source of snapshot.facilities) {
      const definition = this.definitions[source.definitionId]
      if (!definition) {
        skipped.push({
          entityId: source.id,
          definitionId: source.definitionId,
          kind: 'facility',
          reason: 'definition-missing',
        })
        continue
      }
      const facility = cloneFacility(source)
      // 重复 id 会让 `occupancy.occupy()` 抛「实体已占用地图」，同样能废掉整个存档。
      if (this.facilities.has(facility.id)) {
        skipped.push({
          entityId: facility.id,
          definitionId: facility.definitionId,
          kind: 'facility',
          reason: 'duplicate-id',
        })
        continue
      }
      // 先查后占：`occupyFacility` 内部检查失败会抛，这里要的是跳过而不是中断。
      const placement = this.occupancy.checkPlacement(
        getFacilityOccupiedCells(facility, definition),
      )
      if (!placement.valid) {
        skipped.push({
          entityId: facility.id,
          definitionId: facility.definitionId,
          kind: 'facility',
          reason: placement.reason,
          coordinate: placement.coordinate,
        })
        continue
      }
      this.occupancy.occupyFacility(facility, definition)
      this.facilities.set(facility.id, facility)
      const generatedId = /^facility-(\d+)$/.exec(facility.id)
      if (generatedId) highestGeneratedId = Math.max(highestGeneratedId, Number(generatedId[1]))
    }
    this.nextId = highestGeneratedId + 1
    return skipped
  }
}
