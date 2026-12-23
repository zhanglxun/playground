import type { FacilityDefinition, FacilityInstance } from '../../domain/facilities/Facility'
import type { GridCoordinate } from '../../domain/world/MapGrid'
import type { VisitorInstance, VisitorType } from '../../domain/visitors/Visitor'
import { VisitorPool } from '../../domain/visitors/VisitorPool'
import { RoadPathfinder } from '../pathfinding/RoadPathfinder'

export interface VisitorSystemOptions {
  entrance: GridCoordinate
  targetVisitorCount?: number
  spawnIntervalSeconds?: number
  walkingCellsPerSecond?: number
  nameFactory?: (sequence: number) => string
  definitions?: Readonly<Record<string, FacilityDefinition>>
  getFacilityCharmBonus?: (facility: FacilityInstance, entrance: GridCoordinate) => number
}

const DEFAULT_NAMES = ['米娅', '奥利弗', '艾拉', '诺亚', '露比', '利奥', '莉莉', '杰克']

/**
 * 被困且附近找不到任何道路时，多久后放弃离场。
 *
 * 取 20 秒（游戏内时间）：足够玩家把拆错的路接回来，又不至于让整片路被拆时游客
 * 无限堆积——他们占着 `targetVisitorCount` 上限，新游客会进不来。
 */
const STRANDED_GIVE_UP_SECONDS = 20

/**
 * 排队人数达到运力的这个倍数后，新游客不再把它当候选目标——避免热门设施排队
 * 无限堆高，而旁边空闲的同类设施没人去。已经在路上的游客不受影响，只影响
 * 「选下一个去哪」这一步，见 `findBestFacility`。
 */
const MAX_QUEUE_CAPACITY_MULTIPLIER = 3

/**
 * 排队人数每达到一倍运力，对该设施打分扣多少分；`scoreFacility` 里按比例线性
 * 扣，封顶到 `MAX_QUEUE_CAPACITY_MULTIPLIER` 倍——超过硬性排除线的设施已经
 * 被上面那条规则挡掉了，这里的封顶只是让公式本身自洽。
 */
const QUEUE_PENALTY_PER_CAPACITY = 10

export class VisitorSystem {
  private readonly entrance: GridCoordinate
  private readonly targetVisitorCount: number
  private readonly spawnIntervalSeconds: number
  private readonly walkingCellsPerSecond: number
  private readonly nameFactory: (sequence: number) => string
  private readonly definitions: Readonly<Record<string, FacilityDefinition>>
  private readonly getFacilityCharmBonus: (
    facility: FacilityInstance,
    entrance: GridCoordinate,
  ) => number
  private spawnAccumulator = 0
  private nextSequence = 1
  private targetVisitorBonus = 0
  private walkingSpeedMultiplier = 1
  private taste: ((definition: FacilityDefinition, type: VisitorType) => number) | null = null
  /** 每个被困游客已经等了多久。见 `updateStranded`——刻意不进存档。 */
  private readonly strandedSeconds = new Map<string, number>()

  constructor(
    private readonly pool: VisitorPool,
    private readonly pathfinder: RoadPathfinder,
    private readonly getFacilities: () => readonly FacilityInstance[],
    options: VisitorSystemOptions,
  ) {
    this.entrance = { ...options.entrance }
    this.targetVisitorCount = options.targetVisitorCount ?? 20
    this.spawnIntervalSeconds = options.spawnIntervalSeconds ?? 1.5
    this.walkingCellsPerSecond = options.walkingCellsPerSecond ?? 1.6
    this.nameFactory =
      options.nameFactory ?? ((sequence) => DEFAULT_NAMES[(sequence - 1) % DEFAULT_NAMES.length]!)
    this.definitions = options.definitions ?? {}
    this.getFacilityCharmBonus = options.getFacilityCharmBonus ?? (() => 0)
    if (
      this.targetVisitorCount < 0 ||
      this.spawnIntervalSeconds <= 0 ||
      this.walkingCellsPerSecond <= 0
    ) {
      throw new RangeError('游客系统数量、生成间隔和移动速度配置无效')
    }
  }

  update(deltaSeconds: number, elapsedGameSeconds: number): void {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0)
      throw new RangeError('游客更新时间步无效')
    this.spawnAccumulator += deltaSeconds
    if (this.spawnAccumulator >= this.spawnIntervalSeconds) {
      this.spawnAccumulator %= this.spawnIntervalSeconds
      this.trySpawn(elapsedGameSeconds)
    }

    const toRelease: string[] = []
    for (const visitor of this.pool.getActiveVisitors()) {
      this.updateVisitor(visitor, deltaSeconds)
      if (visitor.state === 'exited') toRelease.push(visitor.id)
    }
    toRelease.forEach((visitorId) => {
      // 计时器随游客一起走，否则这张表会随会话无限增长。
      this.strandedSeconds.delete(visitorId)
      this.pool.release(visitorId)
    })
  }

  spawnNow(elapsedGameSeconds: number): VisitorInstance | null {
    return this.trySpawn(elapsedGameSeconds)
  }

  setEventModifiers(targetVisitorBonus: number, walkingSpeedMultiplier: number): void {
    this.targetVisitorBonus = Math.max(0, Math.floor(targetVisitorBonus))
    this.walkingSpeedMultiplier = Math.min(Math.max(walkingSpeedMultiplier, 0.25), 2)
  }

  /** 这阵子的客人更偏爱什么（主题航线）：给设施打分时的加减分，`null` 恢复。 */
  setTaste(taste: ((definition: FacilityDefinition, type: VisitorType) => number) | null): void {
    this.taste = taste
  }

  beginRide(visitorId: string, definition?: FacilityDefinition): boolean {
    const visitor = this.pool.getActive(visitorId)
    if (!visitor || visitor.state !== 'queueing') return false
    visitor.state =
      definition?.type === 'bench'
        ? 'resting'
        : definition?.type === 'ice-cream-shop'
          ? 'shopping'
          : definition?.category === 'shop'
            ? 'shopping'
            : definition?.category === 'public-facility'
              ? 'using-facility'
              : 'riding'
    return true
  }

  finishRide(visitorId: string): boolean {
    const visitor = this.pool.getActive(visitorId)
    if (!visitor || visitor.state !== 'riding' || visitor.target?.kind !== 'facility') return false
    if (visitor.target.entityId && !visitor.visitedFacilityIds.includes(visitor.target.entityId)) {
      visitor.visitedFacilityIds.push(visitor.target.entityId)
    }
    visitor.happiness = Math.min(visitor.happiness + 15, 100)
    visitor.energy = Math.max(visitor.energy - 8, 0)
    visitor.target = null
    visitor.currentPath = []
    visitor.pathIndex = 0
    visitor.pathProgress = 0
    visitor.state = 'choosing-target'
    return true
  }

  /**
   * 把游客从设施上放下来、重新找去处，不收钱也不加开心值（运行被打断、付不起票）。
   */
  releaseRide(visitorId: string): boolean {
    const visitor = this.pool.getActive(visitorId)
    if (!visitor || !['riding', 'resting', 'shopping', 'using-facility'].includes(visitor.state))
      return false
    visitor.target = null
    visitor.currentPath = []
    visitor.pathIndex = 0
    visitor.pathProgress = 0
    visitor.state = 'choosing-target'
    return true
  }

  chargeAndFinishRide(
    visitorId: string,
    ticketPrice: number,
    definition?: FacilityDefinition,
  ): boolean {
    const visitor = this.pool.getActive(visitorId)
    const validState = ['riding', 'resting', 'shopping', 'using-facility'].includes(
      visitor?.state ?? '',
    )
    if (!visitor || !validState || ticketPrice < 0 || visitor.budget < ticketPrice) {
      return false
    }
    visitor.budget -= ticketPrice
    if (!definition || definition.category === 'ride') return this.finishRide(visitorId)
    if (visitor.target?.entityId && !visitor.visitedFacilityIds.includes(visitor.target.entityId)) {
      visitor.visitedFacilityIds.push(visitor.target.entityId)
    }
    if (definition.type === 'bench') {
      visitor.energy = Math.min(visitor.energy + 30, 100)
      visitor.happiness = Math.min(visitor.happiness + 3, 100)
    } else if (['ice-cream-shop', 'popcorn-cart', 'candy-kiosk'].includes(definition.type)) {
      visitor.hunger = Math.max(visitor.hunger - 40, 0)
      visitor.happiness = Math.min(visitor.happiness + 5, 100)
    } else {
      visitor.happiness = Math.min(visitor.happiness + 2, 100)
    }
    visitor.target = null
    visitor.currentPath = []
    visitor.pathIndex = 0
    visitor.pathProgress = 0
    visitor.state = 'choosing-target'
    return true
  }

  getActiveVisitors(): readonly VisitorInstance[] {
    return this.pool.getActiveVisitors()
  }

  requestLeave(visitorId: string): boolean {
    const visitor = this.pool.getActive(visitorId)
    if (!visitor) return false
    return this.planPath(
      visitor,
      this.entrance,
      { kind: 'exit', coordinate: this.entrance },
      'leaving',
    )
  }

  private trySpawn(elapsedGameSeconds: number): VisitorInstance | null {
    if (this.pool.getStats().active >= this.targetVisitorCount + this.targetVisitorBonus)
      return null
    const reachable = this.findBestFacility(this.entrance, 80)
    if (!reachable) return null
    while (this.pool.getActive(`visitor-${this.nextSequence}`)) this.nextSequence += 1
    const sequence = this.nextSequence++
    const visitorTypes = ['child', 'family', 'adventure', 'sightseeing'] as const
    return this.pool.acquire({
      id: `visitor-${sequence}`,
      name: this.nameFactory(sequence),
      entrance: this.entrance,
      enteredAtGameSeconds: elapsedGameSeconds,
      budget: 80,
      type: visitorTypes[(sequence - 1) % visitorTypes.length],
    })
  }

  private updateVisitor(visitor: VisitorInstance, deltaSeconds: number): void {
    if (visitor.state === 'entering') visitor.state = 'choosing-target'
    if (visitor.state === 'choosing-target') this.chooseTarget(visitor)

    if (visitor.state === 'walking' || visitor.state === 'leaving') {
      if (visitor.pathRoadVersion !== this.pathfinder.getRoadVersion()) {
        const target = visitor.target
        if (!target || !this.planPath(visitor, target.coordinate, target, visitor.state)) {
          visitor.target = null
          visitor.state = 'choosing-target'
        }
      }
      if (
        visitor.target?.kind === 'facility' &&
        !this.isFacilityAvailable(visitor.target.entityId)
      ) {
        visitor.target = null
        visitor.currentPath = []
        visitor.state = 'choosing-target'
        this.chooseTarget(visitor)
      }
      this.advanceWalking(visitor, deltaSeconds)
    } else if (visitor.state === 'wandering') {
      this.updateStranded(visitor, deltaSeconds)
    } else if (
      visitor.state === 'queueing' &&
      !this.isFacilityAvailable(visitor.target?.entityId)
    ) {
      visitor.target = null
      visitor.state = 'choosing-target'
    }

    visitor.hunger = Math.min(visitor.hunger + deltaSeconds * 0.08, 100)
    if (visitor.state === 'walking' || visitor.state === 'leaving') {
      visitor.energy = Math.max(visitor.energy - deltaSeconds * 0.12, 0)
    }
  }

  /**
   * 走不了的游客怎么自救。
   *
   * **`wandering` 以前是个死状态**：`planPath` 失败时会写入它（比如玩家拆掉了游客脚下
   * 的路），但 `updateVisitor` 里没有任何分支再读它——游客就此永久定住，连道路接回来
   * 都不会恢复，因为换版重规划只在 `walking`/`leaving` 分支里跑。UI 上显示"闲逛"，
   * 实际是卡死。
   *
   * 更麻烦的是第二层：`RoadPathfinder.findPath` 要求**起点在路上**。站在被拆格子上的
   * 游客即使能重试也永远是 `start-not-on-road`，除非玩家正好补回他脚下那一格。所以
   * 光加重试不够，得先把人送回路网。
   *
   * 三步，按代价从低到高：已经在路上就直接重新决策；不在路上就走回最近的一格路；
   * 附近整片路都没了才放弃离场。
   */
  private updateStranded(visitor: VisitorInstance, deltaSeconds: number): void {
    // 正在走回路网的途中。`advanceWalking` 在 target 为 null 时抵达即转
    // `choosing-target`，所以走完自然就回到正常决策，不需要额外的收尾。
    if (visitor.currentPath.length > 0) {
      this.advanceWalking(visitor, deltaSeconds)
      return
    }

    if (this.pathfinder.hasRoad(visitor.currentGridPosition)) {
      this.strandedSeconds.delete(visitor.id)
      visitor.state = 'choosing-target'
      return
    }

    const rescue = this.pathfinder.findPathToNearestRoad(visitor.currentGridPosition)
    if (rescue && rescue.length > 1) {
      this.strandedSeconds.delete(visitor.id)
      visitor.target = null
      visitor.currentPath = rescue
      visitor.pathIndex = 0
      visitor.pathProgress = 0
      return
    }

    // 附近确实没有路可回（玩家把整片路都拆了）。计时离场，否则这些游客会一直累积在
    // 场上，既占着数量上限让新游客进不来，也永远不会消失。
    //
    // 计时器**刻意不进存档**：它是"当前这次被困了多久"，重新加载后从零开始重数是对的，
    // 而且给 `VisitorInstance` 加字段要动存档格式。
    const stranded = (this.strandedSeconds.get(visitor.id) ?? 0) + deltaSeconds
    if (stranded >= STRANDED_GIVE_UP_SECONDS) {
      this.strandedSeconds.delete(visitor.id)
      visitor.state = 'exited'
      return
    }
    this.strandedSeconds.set(visitor.id, stranded)
  }

  private chooseTarget(visitor: VisitorInstance): void {
    const choice = this.findBestFacility(
      visitor.currentGridPosition,
      visitor.budget,
      visitor.visitedFacilityIds,
      visitor,
    )
    if (!choice) {
      this.requestLeave(visitor.id)
      return
    }
    this.planPath(
      visitor,
      choice.entrance,
      { kind: 'facility', entityId: choice.facility.id, coordinate: choice.entrance },
      'walking',
    )
  }

  private findBestFacility(
    start: GridCoordinate,
    budget: number,
    excludedFacilityIds: readonly string[] = [],
    visitor?: VisitorInstance,
  ): { facility: FacilityInstance; entrance: GridCoordinate; pathLength: number } | null {
    let best: { facility: FacilityInstance; entrance: GridCoordinate; pathLength: number } | null =
      null
    for (const facility of this.getFacilities()) {
      if (excludedFacilityIds.includes(facility.id)) continue
      if (facility.status !== 'idle' || !facility.entranceNodeId) continue
      const definition = this.definitions[facility.definitionId]
      if (definition?.capacity === 0 || (definition && budget < definition.ticketPrice)) continue
      if (
        definition &&
        facility.queueVisitorIds.length >= definition.capacity * MAX_QUEUE_CAPACITY_MULTIPLIER
      )
        continue
      const entrance = this.parseRoadNode(facility.entranceNodeId)
      if (!entrance) continue
      const route = this.pathfinder.findPath(start, entrance)
      if (!route.success) continue
      if (budget < 0) continue
      const candidate = { facility, entrance, pathLength: route.path.length }
      const score =
        this.scoreFacility(
          definition,
          route.path.length,
          visitor,
          facility.queueVisitorIds.length,
        ) + Math.min(Math.max(this.getFacilityCharmBonus(facility, entrance), 0), 12)
      const bestScore = best
        ? this.scoreFacility(
            this.definitions[best.facility.definitionId],
            best.pathLength,
            visitor,
            best.facility.queueVisitorIds.length,
          ) + Math.min(Math.max(this.getFacilityCharmBonus(best.facility, best.entrance), 0), 12)
        : Number.NEGATIVE_INFINITY
      if (
        !best ||
        score > bestScore ||
        (score === bestScore && candidate.pathLength < best.pathLength)
      )
        best = candidate
    }
    return best
  }

  private planPath(
    visitor: VisitorInstance,
    destination: GridCoordinate,
    target: NonNullable<VisitorInstance['target']>,
    state: 'walking' | 'leaving',
  ): boolean {
    const result = this.pathfinder.findPath(visitor.currentGridPosition, destination)
    if (!result.success) {
      visitor.state = 'wandering'
      visitor.target = null
      visitor.currentPath = []
      return false
    }
    visitor.target = { ...target, coordinate: { ...target.coordinate } }
    visitor.currentPath = result.path
    visitor.pathIndex = 0
    visitor.pathProgress = 0
    visitor.state = state
    visitor.pathRoadVersion = this.pathfinder.getRoadVersion()
    return true
  }

  private advanceWalking(visitor: VisitorInstance, deltaSeconds: number): void {
    if (visitor.currentPath.length === 0) return
    // `pathProgress` 是这一步走了几成（0～1）。普通一步按步速；坐渡轮的那一步按船程秒数，
    // 不吃步速加成。剩余时间逐步往后结转，一帧里跨过几步也算得对。
    let remaining = deltaSeconds
    while (remaining > 0 && visitor.pathIndex < visitor.currentPath.length - 1) {
      const ferry = this.pathfinder.ferrySeconds(
        visitor.currentPath[visitor.pathIndex]!,
        visitor.currentPath[visitor.pathIndex + 1]!,
      )
      const stepSeconds = ferry ?? 1 / (this.walkingCellsPerSecond * this.walkingSpeedMultiplier)
      const needed = (1 - visitor.pathProgress) * stepSeconds
      if (remaining < needed) {
        visitor.pathProgress += remaining / stepSeconds
        return
      }
      remaining -= needed
      visitor.pathProgress = 0
      visitor.pathIndex += 1
      visitor.currentGridPosition = { ...visitor.currentPath[visitor.pathIndex]! }
    }
    if (visitor.pathIndex < visitor.currentPath.length - 1) return
    visitor.pathProgress = 0
    visitor.currentPath = []
    visitor.pathIndex = 0
    if (visitor.target?.kind === 'exit') visitor.state = 'exited'
    else if (visitor.target?.kind === 'facility') visitor.state = 'queueing'
    else visitor.state = 'choosing-target'
  }

  private isFacilityAvailable(facilityId: string | undefined): boolean {
    return Boolean(
      facilityId &&
      this.getFacilities().some(
        (facility) =>
          facility.id === facilityId &&
          !['closed', 'broken', 'repairing'].includes(facility.status),
      ),
    )
  }

  private parseRoadNode(nodeId: string): GridCoordinate | null {
    const match = /^road:(-?\d+):(-?\d+)$/.exec(nodeId)
    return match ? { x: Number(match[1]), y: Number(match[2]) } : null
  }

  private scoreFacility(
    definition: FacilityDefinition | undefined,
    pathLength: number,
    visitor?: VisitorInstance,
    queueLength = 0,
  ): number {
    if (!definition) return -pathLength
    const distanceScore = Math.max(30 - pathLength, 0)
    const needScore =
      definition.category === 'shop'
        ? (visitor?.hunger ?? 15) * 0.7
        : definition.type === 'bench'
          ? (100 - (visitor?.energy ?? 90)) * 0.7
          : definition.category === 'ride'
            ? (100 - (visitor?.happiness ?? 75)) * 0.7
            : 8
    const preferenceScore =
      visitor?.type === 'child' && definition.type === 'carousel'
        ? 25
        : visitor?.type === 'family' &&
            ['bench', 'ice-cream-shop', 'toilet'].includes(definition.type)
          ? 22
          : visitor?.type === 'adventure' && definition.category === 'ride'
            ? 18
            : visitor?.type === 'sightseeing' && definition.scenery > 5
              ? 18
              : 8
    // 排队越接近/超过运力，扣分越多，让游客更愿意分流到没那么挤的同类设施；
    // 真正挤爆的（≥ MAX_QUEUE_CAPACITY_MULTIPLIER 倍）在 findBestFacility 里已经
    // 被硬性排除，这里只处理还没到硬线、但已经开始排队的中间状态。
    const occupancyPenalty =
      definition.capacity > 0
        ? Math.min(queueLength / definition.capacity, MAX_QUEUE_CAPACITY_MULTIPLIER) *
          QUEUE_PENALTY_PER_CAPACITY
        : 0
    const tasteScore = visitor && this.taste ? this.taste(definition, visitor.type) : 0
    return needScore + preferenceScore + tasteScore + distanceScore * 0.5 - occupancyPenalty
  }
}
