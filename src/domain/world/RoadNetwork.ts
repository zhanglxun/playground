import type { GridCoordinate } from './MapGrid'
import { MapGrid } from './MapGrid'
import { MapOccupancy, type PlacementFailureReason, type SkippedRestoreEntry } from './MapOccupancy'
import {
  DEFAULT_ROAD_STYLE_ID,
  isRoadStyleId,
  roadCostPerCell,
  roadRefundPerCell,
  type RoadStyleId,
} from './RoadStyle'

export interface RoadCell {
  coordinate: GridCoordinate
  visitorCount: number
  /**
   * 铺装样式。**可选**：老存档没有这个字段，读回来落到 `DEFAULT_ROAD_STYLE_ID`，
   * 所以加这个字段**不需要 bump `CURRENT_GAME_SAVE_VERSION`**——那会让所有已存在的
   * 云端存档同步失败（见 docs 里那次事故）。写出去时总是带上，读回来时才容错。
   */
  style?: RoadStyleId
}

/**
 * 渡轮航线：两头是「码头格」，主题给定、不进存档、不能拆，永远算作道路。玩家只要把路修到
 * 码头格旁边，游客就能在这里上船，过海到另一头的码头格下船（珊瑚群岛把礁石滩、瞭望岛和
 * 建造岛连起来）。寻路把一条航线当成码头格之间的一条边，见 `stepCost`。
 */
export interface FerryLink {
  id: string
  from: GridCoordinate
  to: GridCoordinate
  /** 坐一趟船花的游戏秒数（不随游客步速加成变化）。 */
  seconds: number
}

/**
 * 寻路时一秒船程折算成几格步行：与游客默认步速（`VisitorSystem` 每秒 1.6 格）一致，
 * 坐船和绕路按真实耗时比较。
 */
export const FERRY_CELLS_PER_SECOND = 1.6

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
  private readonly piers = new Map<string, GridCoordinate>()
  private readonly ferries = new Map<string, { to: GridCoordinate; link: FerryLink }[]>()
  private version = 0

  constructor(
    private readonly grid: MapGrid,
    private readonly occupancy: MapOccupancy,
  ) {}

  /**
   * @param style 要铺的样式。只影响造价和外观——寻路、连通性、游客速度都不看它，
   *   见 `RoadStyle.ts` 顶部的说明。
   */
  validatePath(
    path: readonly GridCoordinate[],
    style: RoadStyleId = DEFAULT_ROAD_STYLE_ID,
  ): RoadPlacementResult {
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
      added.push({ coordinate: { ...coordinate }, visitorCount: 0, style })
    }
    return { success: true, added, cost: added.length * roadCostPerCell(style) }
  }

  addPath(
    path: readonly GridCoordinate[],
    style: RoadStyleId = DEFAULT_ROAD_STYLE_ID,
  ): RoadPlacementResult {
    const result = this.validatePath(path, style)
    if (!result.success || result.added.length === 0) return result
    result.added.forEach((cell) => {
      const key = keyOf(cell.coordinate)
      this.occupancy.occupy(`road:${key}`, [cell.coordinate], 'road')
      this.cells.set(key, cell)
    })
    this.version += 1
    return { ...result, added: result.added.map((cell) => this.cloneCell(cell)) }
  }

  /**
   * 拆除返还总额。按每格自己的样式算——木栈道拆了不该只按步行道返。
   */
  refundFor(cells: readonly RoadCell[]): number {
    return cells.reduce((total, cell) => total + roadRefundPerCell(cell.style), 0)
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
    const key = keyOf(coordinate)
    return this.cells.has(key) || this.piers.has(key)
  }

  /** 换上主题的渡轮航线（整份替换）。码头格不进 `getSnapshot`，存档里没有它们。 */
  setFerryLinks(links: readonly FerryLink[]): void {
    this.piers.clear()
    this.ferries.clear()
    for (const link of links) {
      if (!(link.seconds > 0)) throw new RangeError(`渡轮航线 ${link.id} 的船程必须是正数`)
      for (const [from, to] of [
        [link.from, link.to],
        [link.to, link.from],
      ] as const) {
        const key = keyOf(from)
        this.piers.set(key, { ...from })
        const routes = this.ferries.get(key) ?? []
        routes.push({ to: { ...to }, link })
        this.ferries.set(key, routes)
      }
    }
    this.version += 1
  }

  isPier(coordinate: GridCoordinate): boolean {
    return this.piers.has(keyOf(coordinate))
  }

  /** `a` 到 `b` 是不是坐一趟渡轮（不是相邻两格的一步路）。 */
  ferryBetween(a: GridCoordinate, b: GridCoordinate): FerryLink | undefined {
    return this.ferries.get(keyOf(a))?.find((route) => route.to.x === b.x && route.to.y === b.y)
      ?.link
  }

  /** 寻路的边权：相邻两格 1，渡轮按船程折算成步行格数。 */
  stepCost(a: GridCoordinate, b: GridCoordinate): number {
    const ferry = this.ferryBetween(a, b)
    return ferry ? ferry.seconds * FERRY_CELLS_PER_SECOND : 1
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
    ]
      .filter((candidate) => this.grid.isInBounds(candidate) && this.hasRoad(candidate))
      .concat((this.ferries.get(keyOf(coordinate)) ?? []).map((route) => ({ ...route.to })))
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

  /**
   * 放不回去的道路格**跳过并返回**，不抛错——和设施恢复同一原则。场景地标在编辑器里挪动后
   * 保护格会跟着变，老存档里压在新保护格上的一格路以前会让整个档案打不开。
   */
  restore(cells: readonly RoadCell[]): SkippedRestoreEntry[] {
    for (const key of this.cells.keys()) this.occupancy.release(`road:${key}`)
    this.cells.clear()
    const skipped: SkippedRestoreEntry[] = []
    for (const cell of cells) {
      // 脏数据/老存档：读不出样式就按步行道恢复，绝不因为一个未知字符串就整档载入失败。
      const style = isRoadStyleId(cell.style) ? cell.style : DEFAULT_ROAD_STYLE_ID
      const result = this.addPath([cell.coordinate], style)
      if (!result.success) {
        skipped.push({
          entityId: `road:${keyOf(cell.coordinate)}`,
          definitionId: style,
          kind: 'road',
          reason: result.reason,
          coordinate: { ...cell.coordinate },
        })
        continue
      }
      const restored = this.cells.get(keyOf(cell.coordinate))
      if (restored) restored.visitorCount = Math.max(0, Math.floor(cell.visitorCount))
    }
    this.version += 1
    return skipped
  }

  private cloneCell(cell: RoadCell): RoadCell {
    return { ...cell, coordinate: { ...cell.coordinate } }
  }
}
