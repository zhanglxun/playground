import type { FacilityDefinition, FacilityInstance, FacilityRotation } from '../facilities/Facility'
import { createFacilityInstance, getFacilityOccupiedCells } from '../facilities/Facility'
import type { GridCoordinate } from '../world/MapGrid'
import type { PlacementFailureReason } from '../world/MapOccupancy'
import { MapOccupancy } from '../world/MapOccupancy'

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
    if (this.coins < definition.buildCost) {
      return { success: false, reason: 'insufficient-funds' }
    }

    const instance = createFacilityInstance(this.idFactory(), definition, anchor, rotation)
    const cells = getFacilityOccupiedCells(instance, definition)
    const placement = this.occupancy.checkPlacement(cells)
    if (!placement.valid) return { success: false, reason: placement.reason }

    this.occupancy.occupyFacility(instance, definition)
    this.facilities.set(instance.id, instance)
    this.coins -= definition.buildCost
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

    const refund = Math.floor(definition.buildCost * definition.refundRate)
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
    this.coins += definition.buildCost
    return {
      success: true,
      value: { facilityId, refund: definition.buildCost },
    }
  }

  getFacility(facilityId: string): FacilityInstance | null {
    const instance = this.facilities.get(facilityId)
    return instance ? cloneFacility(instance) : null
  }

  getSnapshot(): ParkBuildSnapshot {
    return {
      coins: this.coins,
      facilities: [...this.facilities.values()].map(cloneFacility),
      canUndo: this.undoBuildIds.length > 0,
    }
  }
}
