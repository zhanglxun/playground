import type { FacilityRotation } from '../facilities/Facility'
import type { GridCoordinate } from '../world/MapGrid'
import type { PlacementFailureReason } from '../world/MapOccupancy'
import { MapOccupancy } from '../world/MapOccupancy'
import {
  getDecorationOccupiedCells,
  type DecorationDefinition,
  type DecorationInstance,
} from './Decoration'

export type DecorationBuildFailure =
  PlacementFailureReason | 'insufficient-funds' | 'decoration-not-found' | 'definition-not-found'
export type DecorationBuildResult<T> =
  { success: true; value: T } | { success: false; reason: DecorationBuildFailure }

export class DecorationBuildSystem {
  private readonly instances = new Map<string, DecorationInstance>()
  private readonly undoIds: string[] = []
  private nextId = 1
  constructor(
    private readonly occupancy: MapOccupancy,
    private readonly definitions: Readonly<Record<string, DecorationDefinition>>,
    private readonly wallet: {
      canAfford(cost: number): boolean
      spend(cost: number): boolean
      grantCoins(amount: number): void
    },
  ) {}

  place(
    definitionId: string,
    anchor: GridCoordinate,
    rotation: FacilityRotation,
  ): DecorationBuildResult<DecorationInstance> {
    const definition = this.definitions[definitionId]
    if (!definition) return { success: false, reason: 'definition-not-found' }
    if (!this.wallet.canAfford(definition.buildCost))
      return { success: false, reason: 'insufficient-funds' }
    const instance: DecorationInstance = {
      id: `decoration-${this.nextId++}`,
      definitionId,
      gridPosition: { ...anchor },
      rotation,
    }
    const placement = this.occupancy.checkPlacement(
      getDecorationOccupiedCells(instance, definition),
    )
    if (!placement.valid) return { success: false, reason: placement.reason }
    if (!this.wallet.spend(definition.buildCost))
      return { success: false, reason: 'insufficient-funds' }
    this.occupancy.occupyDecoration(instance, definition)
    this.instances.set(instance.id, instance)
    this.undoIds.push(instance.id)
    return { success: true, value: structuredClone(instance) }
  }

  demolish(id: string): DecorationBuildResult<{ refund: number }> {
    const instance = this.instances.get(id)
    if (!instance) return { success: false, reason: 'decoration-not-found' }
    const definition = this.definitions[instance.definitionId]
    if (!definition) return { success: false, reason: 'definition-not-found' }
    const refund = Math.floor(definition.buildCost * definition.refundRate)
    this.occupancy.release(id)
    this.instances.delete(id)
    this.undoIds.length = 0
    this.wallet.grantCoins(refund)
    return { success: true, value: { refund } }
  }

  undoLastBuild(): DecorationBuildResult<{ decorationId: string; refund: number }> {
    const id = this.undoIds.pop()
    if (!id) return { success: false, reason: 'decoration-not-found' }
    const instance = this.instances.get(id)
    const definition = instance && this.definitions[instance.definitionId]
    if (!instance || !definition)
      return { success: false, reason: instance ? 'definition-not-found' : 'decoration-not-found' }
    this.occupancy.release(id)
    this.instances.delete(id)
    this.wallet.grantCoins(definition.buildCost)
    return { success: true, value: { decorationId: id, refund: definition.buildCost } }
  }

  getSnapshot(): DecorationInstance[] {
    return [...this.instances.values()].map((value) => structuredClone(value))
  }
  restore(instances: readonly DecorationInstance[]): void {
    for (const id of this.instances.keys()) this.occupancy.release(id)
    this.instances.clear()
    this.undoIds.length = 0
    let highest = 0
    for (const source of instances) {
      const definition = this.definitions[source.definitionId]
      if (!definition) continue
      const instance = structuredClone(source)
      this.occupancy.occupyDecoration(instance, definition)
      this.instances.set(instance.id, instance)
      const match = /^decoration-(\d+)$/.exec(instance.id)
      if (match) highest = Math.max(highest, Number(match[1]))
    }
    this.nextId = highest + 1
  }
}
