import type { FacilityDefinition, FacilityInstance } from '../facilities/Facility'
import { getFacilityOccupiedCells } from '../facilities/Facility'
import { resolveWaterfrontRoute } from '../facilities/Waterfront'
import type { DecorationDefinition, DecorationInstance } from '../decorations/Decoration'
import { getDecorationOccupiedCells } from '../decorations/Decoration'
import type { GridCoordinate } from './MapGrid'
import { MapGrid } from './MapGrid'

export type OccupantKind = 'facility' | 'decoration' | 'road' | 'reserved'

export interface CellOccupant {
  entityId: string
  kind: OccupantKind
}

/**
 * `needs-waterfront`：水上设施占地本身合法，但从这里伸不出一条通往开阔水面的码头
 * （见 `Waterfront.ts`）。
 */
export type PlacementFailureReason =
  'out-of-bounds' | 'not-buildable' | 'occupied' | 'needs-waterfront'

/**
 * 一个在 `restore()` 时放不回地图的实体。
 *
 * **为什么恢复要能跳过，而不是抛错**：设施与装饰的存档只记 `gridPosition` 和
 * `rotation`，**占哪些格是加载时用当前定义的 footprint 现算的**。所以任何一次
 * 地形调整、footprint 变更、旋转语义变化，都可能让一个早先合法的实体变得放不下。
 *
 * 原先 `restore()` 对「定义缺失」是 `continue` 跳过，对「放不下」却直接抛
 * `PlacementError`。这个不对称没有道理，后果却很重：**一个实体出问题，整个存档就
 * 打不开了**，玩家连乐园都进不去（`Game.start()` → `loadGame()` 抛错 →
 * App 显示「场景暂时无法启动」）。
 *
 * 现在两种情况都跳过并记录下来，由调用方决定怎么告诉玩家。损失一个设施远好过
 * 损失整个档案。
 */
export interface SkippedRestoreEntry {
  entityId: string
  definitionId: string
  kind: 'facility' | 'decoration' | 'road'
  reason: PlacementFailureReason | 'definition-missing' | 'duplicate-id'
  /** 具体是哪一格挡住了；`definition-missing` 与 `duplicate-id` 没有这一项。 */
  coordinate?: GridCoordinate
}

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

  /**
   * 设施的完整放置判定：占地格 + 设施自身的附加约束（目前只有水上设施的临海要求）。
   *
   * 建造、移动、预览和读档都走这里，而不是各自调 `checkPlacement` 再补判断——漏掉任何
   * 一处，就会出现"预览是绿的、放下去却失败"或"读档时一台水上飞机落在内陆"。
   */
  checkFacilityPlacement(
    instance: Pick<FacilityInstance, 'gridPosition' | 'rotation'>,
    definition: FacilityDefinition,
    options: PlacementCheckOptions = {},
  ): PlacementResult {
    const result = this.checkPlacement(getFacilityOccupiedCells(instance, definition), options)
    if (!result.valid || !definition.waterfront) return result
    if (resolveWaterfrontRoute(this.grid, instance, definition)) return result
    return { valid: false, reason: 'needs-waterfront', coordinate: { ...instance.gridPosition } }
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
