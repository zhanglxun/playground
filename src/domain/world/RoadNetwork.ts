import type { GridCoordinate } from './MapGrid'
import { MapGrid } from './MapGrid'
import { MapOccupancy, type PlacementFailureReason } from './MapOccupancy'

export interface RoadCell {
  coordinate: GridCoordinate
  visitorCount: number
}

export type RoadPlacementResult =
  | { success: true; added: RoadCell[]; cost: number }
  | { success: false; reason: PlacementFailureReason; coordinate: GridCoordinate }

const keyOf = (coordinate: GridCoordinate): string => `${coordinate.x}:${coordinate.y}`

export function createOrthogonalRoadPath(
  from: GridCoordinate,
  to: GridCoordinate,
): GridCoordinate[] {
  const path: GridCoordinate[] = [{ ...from }]
  let x = from.x
  let y = from.y
  while (x !== to.x) {
    x += Math.sign(to.x - x)
    path.push({ x, y })
  }
  while (y !== to.y) {
    y += Math.sign(to.y - y)
    path.push({ x, y })
  }
  return path
}

export class RoadNetwork {
  private readonly cells = new Map<string, RoadCell>()
  private version = 0

  constructor(
    private readonly grid: MapGrid,
    private readonly occupancy: MapOccupancy,
    readonly costPerCell = 2,
  ) {}

  validatePath(path: readonly GridCoordinate[]): RoadPlacementResult {
    const added: RoadCell[] = []
    const seen = new Set<string>()
    for (const coordinate of path) {
      const key = keyOf(coordinate)
      if (seen.has(key) || this.cells.has(key)) continue
      seen.add(key)
      const placement = this.occupancy.checkPlacement([coordinate])
      if (!placement.valid) {
        return { success: false, reason: placement.reason, coordinate: { ...coordinate } }
      }
      added.push({ coordinate: { ...coordinate }, visitorCount: 0 })
    }
    return { success: true, added, cost: added.length * this.costPerCell }
  }

  addPath(path: readonly GridCoordinate[]): RoadPlacementResult {
    const result = this.validatePath(path)
    if (!result.success || result.added.length === 0) return result
    result.added.forEach((cell) => {
      const key = keyOf(cell.coordinate)
      this.occupancy.occupy(`road:${key}`, [cell.coordinate], 'road')
      this.cells.set(key, cell)
    })
    this.version += 1
    return { ...result, added: result.added.map((cell) => this.cloneCell(cell)) }
  }

  removePath(
    path: readonly GridCoordinate[],
    protectedCoordinates: readonly GridCoordinate[] = [],
  ): RoadCell[] {
    const protectedKeys = new Set(protectedCoordinates.map(keyOf))
    const removed: RoadCell[] = []
    for (const coordinate of path) {
      const key = keyOf(coordinate)
      const cell = this.cells.get(key)
      if (!cell || protectedKeys.has(key)) continue
      this.occupancy.release(`road:${key}`)
      this.cells.delete(key)
      removed.push(this.cloneCell(cell))
    }
    if (removed.length > 0) this.version += 1
    return removed
  }

  hasRoad(coordinate: GridCoordinate): boolean {
    return this.cells.has(keyOf(coordinate))
  }

  getNeighbors(coordinate: GridCoordinate): GridCoordinate[] {
    return [
      { x: coordinate.x + 1, y: coordinate.y },
      { x: coordinate.x - 1, y: coordinate.y },
      { x: coordinate.x, y: coordinate.y + 1 },
      { x: coordinate.x, y: coordinate.y - 1 },
    ].filter((candidate) => this.grid.isInBounds(candidate) && this.hasRoad(candidate))
  }

  getSnapshot(): { cells: RoadCell[]; version: number } {
    return {
      cells: [...this.cells.values()].map((cell) => this.cloneCell(cell)),
      version: this.version,
    }
  }

  getVersion(): number {
    return this.version
  }

  restore(cells: readonly RoadCell[]): void {
    for (const key of this.cells.keys()) this.occupancy.release(`road:${key}`)
    this.cells.clear()
    for (const cell of cells) {
      const result = this.addPath([cell.coordinate])
      if (!result.success)
        throw new Error(`无法恢复道路 ${keyOf(cell.coordinate)}: ${result.reason}`)
      const restored = this.cells.get(keyOf(cell.coordinate))
      if (restored) restored.visitorCount = Math.max(0, Math.floor(cell.visitorCount))
    }
    this.version += 1
  }

  private cloneCell(cell: RoadCell): RoadCell {
    return { ...cell, coordinate: { ...cell.coordinate } }
  }
}
