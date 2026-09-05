import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../data/facilities'
import type { FacilityInstance } from '../../domain/facilities/Facility'
import { VisitorPool } from '../../domain/visitors/VisitorPool'
import { MapGrid } from '../../domain/world/MapGrid'
import { MapOccupancy } from '../../domain/world/MapOccupancy'
import { RoadNetwork } from '../../domain/world/RoadNetwork'
import { RoadPathfinder } from '../pathfinding/RoadPathfinder'
import { VisitorSystem } from './VisitorSystem'

/**
 * 拆路之后游客卡死的回归 —— 玩家报「把道路拆了会遗留下没有路可走的小人，把路接上他
 * 也不会继续行动」。
 *
 * 两个缺陷叠加造成的：
 *
 * 1. `planPath` 失败会把游客置为 `wandering`，而 `updateVisitor` 里**没有任何分支读这
 *    个状态**——写入一次、永不读取，是个死状态。连重试都不会发生，所以路接回来也没用
 *    （换版重规划只在 `walking`/`leaving` 分支里跑）。
 * 2. 就算重试，`RoadPathfinder.findPath` 要求**起点在路上**。站在被拆格子上的游客永远
 *    是 `start-not-on-road`，除非玩家正好补回他脚下那一格。
 *
 * 所以修复必须同时给 `wandering` 加上行为，并且让脱离路网的游客先走回路上。
 */
function facility(overrides: Partial<FacilityInstance> = {}): FacilityInstance {
  return {
    id: 'carousel-1',
    definitionId: 'carousel',
    gridPosition: { x: 8, y: 4 },
    rotation: 0,
    status: 'idle',
    level: 1,
    durability: 100,
    queueVisitorIds: [],
    ridingVisitorIds: [],
    totalRevenue: 0,
    entranceNodeId: 'road:8:4',
    ...overrides,
  }
}

/** 一条 (1,4)→(8,4) 的直路，入口在左端，设施在右端。 */
function setup() {
  const grid = new MapGrid({
    width: 12,
    height: 12,
    cellSize: 1,
    originWorldX: -6,
    originWorldZ: -6,
    buildableRadius: 30,
  })
  const roads = new RoadNetwork(grid, new MapOccupancy(grid))
  const mainRoad = Array.from({ length: 8 }, (_, index) => ({ x: index + 1, y: 4 }))
  roads.addPath(mainRoad)
  const facilities = [facility()]
  const pool = new VisitorPool({ initialSize: 4, maxSize: 8 })
  const system = new VisitorSystem(pool, new RoadPathfinder(roads), () => facilities, {
    entrance: { x: 1, y: 4 },
    targetVisitorCount: 1,
    spawnIntervalSeconds: 1,
    walkingCellsPerSecond: 1,
    definitions: FACILITY_DEFINITIONS,
  })
  return { roads, pool, system, grid }
}

/**
 * 推进到游客进入被困状态。
 *
 * **需要两帧**，不是一帧：换版重规划失败先把他打回 `choosing-target`，下一帧
 * `chooseTarget` 找不到设施、`requestLeave` 也铺不出路，才落到 `wandering`。
 */
function pumpUntilStranded(system: VisitorSystem, atSeconds: number): void {
  for (let step = 0; step < 4; step += 1) system.update(0.5, atSeconds + step * 0.5)
}

/** 让一个游客上路并走到路中段。 */
function spawnWalker(system: VisitorSystem) {
  const visitor = system.spawnNow(0)!
  system.update(0.1, 0.1)
  for (let step = 0; step < 30 && visitor.currentGridPosition.x < 4; step += 1) {
    system.update(0.5, 0.5 * step)
  }
  return visitor
}

describe('拆路之后被困的游客', () => {
  it('脚下的路被拆掉后，会自己走回最近的一格路并恢复行动', () => {
    const { roads, system } = setup()
    const visitor = spawnWalker(system)
    const stuckAt = { ...visitor.currentGridPosition }

    // 只拆游客脚下那一格：这正是 findPath 返回 start-not-on-road 的情形，修复前他会
    // 永远定在这里。旁边还有路，所以自救只要一步。
    roads.removePath([stuckAt])
    expect(roads.hasRoad(stuckAt)).toBe(false)

    for (let step = 0; step < 24; step += 1) system.update(0.5, 10 + step * 0.5)

    expect(roads.hasRoad(visitor.currentGridPosition)).toBe(true)
    expect(visitor.state).not.toBe('wandering')
  })

  it('整段路拆光再接回来，游客会恢复 —— 玩家报的「接上路也不动」', () => {
    const { roads, system } = setup()
    const visitor = spawnWalker(system)
    const wholeRoad = Array.from({ length: 8 }, (_, index) => ({ x: index + 1, y: 4 }))

    // 拆光整条路，附近确实无路可回，游客只能停在原地等。
    roads.removePath(wholeRoad)
    pumpUntilStranded(system, 10)
    expect(visitor.state).toBe('wandering')

    // 空转几秒仍然被困（但还没到放弃离场的 20 秒）。
    for (let step = 0; step < 6; step += 1) system.update(0.5, 12 + step * 0.5)
    expect(visitor.state).toBe('wandering')

    // 玩家把路接回来 —— 修复前这一步没有任何作用。
    roads.addPath(wholeRoad)
    for (let step = 0; step < 24; step += 1) system.update(0.5, 16 + step * 0.5)

    expect(visitor.state).not.toBe('wandering')
    expect(roads.hasRoad(visitor.currentGridPosition)).toBe(true)
  })

  it('路一直没接回来时会超时离场，而不是无限堆积占着人数上限', () => {
    const { roads, system, pool } = setup()
    const visitor = spawnWalker(system)
    const visitorId = visitor.id

    roads.removePath(Array.from({ length: 8 }, (_, index) => ({ x: index + 1, y: 4 })))
    pumpUntilStranded(system, 10)
    expect(visitor.state).toBe('wandering')

    // 超时之前还在场上，玩家仍有机会把路接回来。
    for (let step = 0; step < 10; step += 1) system.update(1, 12 + step)
    expect(pool.getActive(visitorId)).toBeTruthy()

    // 超过 20 秒之后离场并被回收。
    for (let step = 0; step < 15; step += 1) system.update(1, 25 + step)
    expect(pool.getActive(visitorId)).toBeFalsy()
  })
})

describe('RoadNetwork.findPathToNearestRoad', () => {
  it('已经在路上时返回只含自己的路径', () => {
    const { roads } = setup()
    expect(roads.findPathToNearestRoad({ x: 3, y: 4 })).toEqual([{ x: 3, y: 4 }])
  })

  it('返回含起点、末尾是道路的连续路径', () => {
    const { roads } = setup()
    const path = roads.findPathToNearestRoad({ x: 3, y: 6 })
    expect(path?.[0]).toEqual({ x: 3, y: 6 })
    expect(roads.hasRoad(path!.at(-1)!)).toBe(true)
    // 从 (3,6) 到 y=4 那条路是两步。
    expect(path).toHaveLength(3)
  })

  it('超出距离上限就放弃，不会把整张图扫一遍', () => {
    const { roads } = setup()
    expect(roads.findPathToNearestRoad({ x: 3, y: 6 }, 1)).toBeNull()
  })
})
