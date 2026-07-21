import type { FacilityDefinition, FacilityInstance } from '../facilities/Facility'
import { getFacilityOccupiedCells } from '../facilities/Facility'
import type { DecorationDefinition, DecorationInstance } from '../decorations/Decoration'
import { getDecorationOccupiedCells } from '../decorations/Decoration'
import type { GridCoordinate } from './MapGrid'
import { MapGrid } from './MapGrid'

export type OccupantKind = 'facility' | 'decoration' | 'road' | 'reserved'

export interface CellOccupant {
  entityId: string
  kind: OccupantKind
}

export type PlacementFailureReason = 'out-of-bounds' | 'not-buildable' | 'occupied'

export type PlacementResult =
  | { valid: true }
  | {
      valid: false
      reason: PlacementFailureReason
      coordinate: GridCoordinate
      occupant?: CellOccupant
    }

export interface PlacementCheckOptions {
  ignoreEntityId?: string
}

export class PlacementError extends Error {
  constructor(readonly result: Exclude<PlacementResult, { valid: true }>) {
    super(`无法占用网格 (${result.coordinate.x}, ${result.coordinate.y}): ${result.reason}`)
    this.name = 'PlacementError'
  }
}

function coordinateKey(coordinate: GridCoordinate): string {
  return `${coordinate.x}:${coordinate.y}`
}

function uniqueCoordinates(coordinates: readonly GridCoordinate[]): GridCoordinate[] {
  const unique = new Map<string, GridCoordinate>()
  coordinates.forEach((coordinate) => unique.set(coordinateKey(coordinate), coordinate))
  return [...unique.values()]
}

export class MapOccupancy {
  private readonly occupants = new Map<string, CellOccupant>()
  private readonly entityCells = new Map<string, Set<string>>()

  constructor(private readonly grid: MapGrid) {}

  checkPlacement(
    coordinates: readonly GridCoordinate[],
    options: PlacementCheckOptions = {},
  ): PlacementResult {
    for (const coordinate of uniqueCoordinates(coordinates)) {
      if (!this.grid.isInBounds(coordinate)) {
        return { valid: false, reason: 'out-of-bounds', coordinate }
      }

      if (!this.grid.isBuildable(coordinate)) {
        return { valid: false, reason: 'not-buildable', coordinate }
      }

      const occupant = this.occupants.get(coordinateKey(coordinate))
      if (occupant && occupant.entityId !== options.ignoreEntityId) {
        return { valid: false, reason: 'occupied', coordinate, occupant: { ...occupant } }
      }
    }

    return { valid: true }
  }

  occupy(entityId: string, coordinates: readonly GridCoordinate[], kind: OccupantKind): void {
    if (!entityId.trim()) throw new Error('占用实体必须包含 id')
    if (this.entityCells.has(entityId)) throw new Error(`实体已占用地图: ${entityId}`)

    const cells = uniqueCoordinates(coordinates)
    if (cells.length === 0) throw new Error('实体至少需要占用一个网格')

    const result = this.checkPlacement(cells)
    if (!result.valid) throw new PlacementError(result)

    const keys = new Set<string>()
    cells.forEach((coordinate) => {
      const key = coordinateKey(coordinate)
      this.occupants.set(key, { entityId, kind })
      keys.add(key)
    })
    this.entityCells.set(entityId, keys)
  }

  occupyFacility(instance: FacilityInstance, definition: FacilityDefinition): void {
    if (instance.definitionId !== definition.id) {
      throw new Error(`设施实例 ${instance.id} 与定义 ${definition.id} 不匹配`)
    }

    this.occupy(instance.id, getFacilityOccupiedCells(instance, definition), 'facility')
  }

  occupyDecoration(instance: DecorationInstance, definition: DecorationDefinition): void {
    if (instance.definitionId !== definition.id)
      throw new Error(`装饰实例 ${instance.id} 与定义 ${definition.id} 不匹配`)
    this.occupy(instance.id, getDecorationOccupiedCells(instance, definition), 'decoration')
  }

  release(entityId: string): boolean {
    const keys = this.entityCells.get(entityId)
    if (!keys) return false

    keys.forEach((key) => this.occupants.delete(key))
    this.entityCells.delete(entityId)
    return true
  }

  getOccupant(coordinate: GridCoordinate): CellOccupant | null {
    const occupant = this.occupants.get(coordinateKey(coordinate))
    return occupant ? { ...occupant } : null
  }

  getOccupiedCellCount(): number {
    return this.occupants.size
  }
}
