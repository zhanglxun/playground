import { describe, expect, it } from 'vitest'
import type { FacilityInstance } from '../facilities/Facility'
import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { VisitorPool } from '../visitors/VisitorPool'
import { RoadPathfinder } from '../../systems/pathfinding/RoadPathfinder'
import { VisitorSystem } from '../../systems/visitors/VisitorSystem'
import { MapGrid } from './MapGrid'
import { MapOccupancy } from './MapOccupancy'
import { FERRY_CELLS_PER_SECOND, RoadNetwork } from './RoadNetwork'

/**
 * 两块「岛」：左边 x 1～3 一段路，右边 x 16～18 一段路，中间 x 5～14 什么都没有（海）。
 * 码头格 (4, 4) 和 (15, 4) 之间是一条 10 秒的渡轮航线。
 */
function islands() {
  const grid = new MapGrid({
    width: 20,
    height: 10,
    cellSize: 1,
    originWorldX: -10,
    originWorldZ: -5,
    buildableRadius: 40,
  })
  const roads = new RoadNetwork(grid, new MapOccupancy(grid))
  roads.addPath([1, 2, 3].map((x) => ({ x, y: 4 })))
  roads.addPath([16, 17, 18].map((x) => ({ x, y: 4 })))
  roads.setFerryLinks([{ id: 'ferry', from: { x: 4, y: 4 }, to: { x: 15, y: 4 }, seconds: 10 }])
  return { grid, roads }
}

describe('渡轮航线', () => {
  it('treats both piers as road that never enters the save, and links them', () => {
    const { roads } = islands()
    expect(roads.hasRoad({ x: 4, y: 4 })).toBe(true)
    expect(roads.isPier({ x: 15, y: 4 })).toBe(true)
    expect(roads.getSnapshot().cells).toHaveLength(6)
    expect(roads.getNeighbors({ x: 4, y: 4 })).toEqual(
      expect.arrayContaining([
        { x: 3, y: 4 },
        { x: 15, y: 4 },
      ]),
    )
    expect(roads.stepCost({ x: 15, y: 4 }, { x: 4, y: 4 })).toBe(10 * FERRY_CELLS_PER_SECOND)
    expect(roads.stepCost({ x: 3, y: 4 }, { x: 4, y: 4 })).toBe(1)
    // 拆路拆不掉码头；读档把路全换掉，码头还在。
    roads.removePath([{ x: 4, y: 4 }])
    roads.restore([])
    expect(roads.hasRoad({ x: 4, y: 4 })).toBe(true)
  })

  it('finds a path across the water only by ferry', () => {
    const { roads } = islands()
    const pathfinder = new RoadPathfinder(roads)
    const result = pathfinder.findPath({ x: 1, y: 4 }, { x: 18, y: 4 })
    expect(result.success).toBe(true)
    const path = result.success ? result.path : []
    expect(path).toEqual([
      ...[1, 2, 3, 4].map((x) => ({ x, y: 4 })),
      ...[15, 16, 17, 18].map((x) => ({ x, y: 4 })),
    ])
    expect(pathfinder.ferrySeconds({ x: 4, y: 4 }, { x: 15, y: 4 })).toBe(10)

    roads.setFerryLinks([])
    expect(pathfinder.findPath({ x: 1, y: 4 }, { x: 3, y: 4 }).success).toBe(true)
    expect(roads.hasRoad({ x: 4, y: 4 })).toBe(false)
  })

  it('keeps a visitor on board for the whole crossing, then walks on', () => {
    const { roads } = islands()
    const ride: FacilityInstance = {
      id: 'carousel-1',
      definitionId: 'carousel',
      gridPosition: { x: 18, y: 5 },
      rotation: 0,
      status: 'idle',
      level: 1,
      durability: 100,
      queueVisitorIds: [],
      ridingVisitorIds: [],
      totalRevenue: 0,
      entranceNodeId: 'road:18:4',
    }
    const system = new VisitorSystem(
      new VisitorPool({ initialSize: 1, maxSize: 2 }),
      new RoadPathfinder(roads),
      () => [ride],
      {
        entrance: { x: 1, y: 4 },
        targetVisitorCount: 1,
        spawnIntervalSeconds: 100,
        walkingCellsPerSecond: 2,
        definitions: FACILITY_DEFINITIONS,
      },
    )
    const visitor = system.spawnNow(0)!
    system.update(0, 0)
    expect(visitor.state).toBe('walking')
    let t = 0
    const advance = (seconds: number) => {
      for (const end = t + seconds; t < end - 1e-9; t += 0.1) system.update(0.1, t + 0.1)
    }
    // 走 3 格到码头：1.5 秒。
    advance(1.6)
    expect(visitor.currentGridPosition).toEqual({ x: 4, y: 4 })
    // 船程 10 秒：中途一直在船上（下一步是对岸码头）。
    advance(9)
    expect(visitor.currentGridPosition).toEqual({ x: 4, y: 4 })
    expect(visitor.currentPath[visitor.pathIndex + 1]).toEqual({ x: 15, y: 4 })
    expect(visitor.pathProgress).toBeGreaterThan(0.85)
    // 下船再走 3 格，到设施门口排队。
    advance(3)
    expect(visitor.state).toBe('queueing')
  })
})
