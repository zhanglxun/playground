import type { GridCoordinate } from '../../domain/world/MapGrid'
import { RoadNetwork } from '../../domain/world/RoadNetwork'

export type PathFailureReason = 'start-not-on-road' | 'end-not-on-road' | 'unreachable'

export type PathfindingResult =
  | { success: true; path: GridCoordinate[]; fromCache: boolean }
  | { success: false; reason: PathFailureReason; fromCache: boolean }

interface OpenNode {
  coordinate: GridCoordinate
  fScore: number
  hScore: number
}

const keyOf = (coordinate: GridCoordinate): string => `${coordinate.x}:${coordinate.y}`
const clonePath = (path: readonly GridCoordinate[]): GridCoordinate[] =>
  path.map((coordinate) => ({ ...coordinate }))
const manhattan = (a: GridCoordinate, b: GridCoordinate): number =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

class MinHeap {
  private readonly items: OpenNode[] = []

  get size(): number {
    return this.items.length
  }

  push(node: OpenNode): void {
    this.items.push(node)
    let index = this.items.length - 1
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2)
      if (!this.isBefore(this.items[index]!, this.items[parent]!)) break
      ;[this.items[index], this.items[parent]] = [this.items[parent]!, this.items[index]!]
      index = parent
    }
  }

  pop(): OpenNode | undefined {
    const first = this.items[0]
    const last = this.items.pop()
    if (!first || !last || this.items.length === 0) return first
    this.items[0] = last
    let index = 0
    while (true) {
      const left = index * 2 + 1
      const right = left + 1
      let smallest = index
      if (left < this.items.length && this.isBefore(this.items[left]!, this.items[smallest]!))
        smallest = left
      if (right < this.items.length && this.isBefore(this.items[right]!, this.items[smallest]!))
        smallest = right
      if (smallest === index) break
      ;[this.items[index], this.items[smallest]] = [this.items[smallest]!, this.items[index]!]
      index = smallest
    }
    return first
  }

  private isBefore(a: OpenNode, b: OpenNode): boolean {
    return a.fScore < b.fScore || (a.fScore === b.fScore && a.hScore < b.hScore)
  }
}

export class RoadPathfinder {
  private readonly cache = new Map<string, GridCoordinate[] | null>()
  private cachedRoadVersion = -1

  constructor(private readonly roads: RoadNetwork) {}

  findPath(start: GridCoordinate, end: GridCoordinate): PathfindingResult {
    this.invalidateForRoadChanges()
    if (!this.roads.hasRoad(start))
      return { success: false, reason: 'start-not-on-road', fromCache: false }
    if (!this.roads.hasRoad(end))
      return { success: false, reason: 'end-not-on-road', fromCache: false }

    const cacheKey = `${keyOf(start)}>${keyOf(end)}`
    if (this.cache.has(cacheKey)) {
      const cached = this.cache.get(cacheKey)
      return cached
        ? { success: true, path: clonePath(cached), fromCache: true }
        : { success: false, reason: 'unreachable', fromCache: true }
    }

    const path = this.runAStar(start, end)
    this.cache.set(cacheKey, path ? clonePath(path) : null)
    if (!path) return { success: false, reason: 'unreachable', fromCache: false }
    return { success: true, path, fromCache: false }
  }

  hasRoad(coordinate: GridCoordinate): boolean {
    return this.roads.hasRoad(coordinate)
  }

  /** 路径上这一步是不是坐渡轮；是的话返回船程秒数。 */
  ferrySeconds(a: GridCoordinate, b: GridCoordinate): number | undefined {
    return this.roads.ferryBetween(a, b)?.seconds
  }

  /** 见 `RoadNetwork.findPathToNearestRoad`：把脱离路网的游客送回路上。 */
  findPathToNearestRoad(from: GridCoordinate, maxSteps?: number): GridCoordinate[] | null {
    return this.roads.findPathToNearestRoad(from, maxSteps)
  }

  clearCache(): void {
    this.cache.clear()
    this.cachedRoadVersion = this.roads.getVersion()
  }

  getCacheSize(): number {
    return this.cache.size
  }

  getRoadVersion(): number {
    return this.roads.getVersion()
  }

  private invalidateForRoadChanges(): void {
    const version = this.roads.getVersion()
    if (version === this.cachedRoadVersion) return
    this.cache.clear()
    this.cachedRoadVersion = version
  }

  private runAStar(start: GridCoordinate, end: GridCoordinate): GridCoordinate[] | null {
    const startKey = keyOf(start)
    const endKey = keyOf(end)
    const open = new MinHeap()
    const cameFrom = new Map<string, string>()
    const coordinates = new Map<string, GridCoordinate>([[startKey, { ...start }]])
    const gScore = new Map<string, number>([[startKey, 0]])
    const closed = new Set<string>()
    const startH = manhattan(start, end)
    open.push({ coordinate: { ...start }, fScore: startH, hScore: startH })

    while (open.size > 0) {
      const current = open.pop()!
      const currentKey = keyOf(current.coordinate)
      if (closed.has(currentKey)) continue
      if (currentKey === endKey) return this.reconstructPath(endKey, cameFrom, coordinates)
      closed.add(currentKey)

      for (const neighbor of this.roads.getNeighbors(current.coordinate)) {
        const neighborKey = keyOf(neighbor)
        if (closed.has(neighborKey)) continue
        const tentativeG =
          (gScore.get(currentKey) ?? Number.POSITIVE_INFINITY) +
          this.roads.stepCost(current.coordinate, neighbor)
        if (tentativeG >= (gScore.get(neighborKey) ?? Number.POSITIVE_INFINITY)) continue
        cameFrom.set(neighborKey, currentKey)
        coordinates.set(neighborKey, { ...neighbor })
        gScore.set(neighborKey, tentativeG)
        const hScore = manhattan(neighbor, end)
        open.push({ coordinate: neighbor, fScore: tentativeG + hScore, hScore })
      }
    }
    return null
  }

  private reconstructPath(
    endKey: string,
    cameFrom: ReadonlyMap<string, string>,
    coordinates: ReadonlyMap<string, GridCoordinate>,
  ): GridCoordinate[] {
    const reversed: GridCoordinate[] = []
    let currentKey: string | undefined = endKey
    while (currentKey) {
      const coordinate = coordinates.get(currentKey)
      if (!coordinate) break
      reversed.push({ ...coordinate })
      currentKey = cameFrom.get(currentKey)
    }
    return reversed.reverse()
  }
}
