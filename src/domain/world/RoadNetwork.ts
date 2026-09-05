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

  /**
   * 从一个**不在路网上**的格子出发，找一条通往最近道路的短路径。
   *
   * 用途：玩家把游客脚下的路拆了。`RoadPathfinder.findPath` 要求起点在路上，否则直接
   * 返回 `start-not-on-road`——所以这些游客不管路网后来怎么修都寻不到路，除非玩家正好
   * 把他脚下那一格补回来。他们需要先自己走回路网。
   *
   * **搜索刻意穿过任意界内格子，不看地形也不看占用**：游客是站在一块曾经是路的地方，
   * 走几步回到旁边的路上，这几步允许穿过草地或建筑边角；把它限制成"只走可建造地面"
   * 反而会在被建筑围住时找不到出路，又变回卡死。距离上限挡住了滥用——超过就说明
   * 附近整片路都没了，那是调用方该放弃的情形。
   *
   * 返回的路径**含起点**，末尾是那格道路，可直接喂给行走逻辑；附近没有路则返回 null。
   */
  findPathToNearestRoad(from: GridCoordinate, maxSteps = 8): GridCoordinate[] | null {
    if (this.hasRoad(from)) return [{ ...from }]
    const cameFrom = new Map<string, GridCoordinate | null>()
    let frontier: GridCoordinate[] = [from]
    cameFrom.set(keyOf(from), null)

    for (let step = 0; step < maxSteps && frontier.length > 0; step += 1) {
      const next: GridCoordinate[] = []
      for (const current of frontier) {
        for (const candidate of [
          { x: current.x + 1, y: current.y },
          { x: current.x - 1, y: current.y },
          { x: current.x, y: current.y + 1 },
          { x: current.x, y: current.y - 1 },
        ]) {
          const key = keyOf(candidate)
          if (cameFrom.has(key) || !this.grid.isInBounds(candidate)) continue
          cameFrom.set(key, current)
          // BFS 逐层展开，所以第一个碰到的道路格就是最近的。
          if (this.hasRoad(candidate)) {
            const path: GridCoordinate[] = []
            let node: GridCoordinate | null | undefined = candidate
            while (node) {
              path.unshift({ ...node })
              node = cameFrom.get(keyOf(node))
            }
            return path
          }
          next.push(candidate)
        }
      }
      frontier = next
    }
    return null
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
