import { describe, expect, it } from 'vitest'

import { MapGrid } from '../../domain/world/MapGrid'
import { MapOccupancy } from '../../domain/world/MapOccupancy'
import { RoadNetwork } from '../../domain/world/RoadNetwork'
import { RoadPathfinder } from './RoadPathfinder'

function createPathfinder() {
  const grid = new MapGrid({
    width: 10,
    height: 10,
    cellSize: 1,
    originWorldX: -5,
    originWorldZ: -5,
    buildableRadius: 20,
  })
  const roads = new RoadNetwork(grid, new MapOccupancy(grid))
  return { roads, pathfinder: new RoadPathfinder(roads) }
}

describe('RoadPathfinder', () => {
  it('finds a shortest route that only contains road cells', () => {
    const { roads, pathfinder } = createPathfinder()
    roads.addPath([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
      { x: 3, y: 2 },
      { x: 3, y: 3 },
    ])
    expect(pathfinder.findPath({ x: 1, y: 1 }, { x: 3, y: 3 })).toEqual({
      success: true,
      path: [
        { x: 1, y: 1 },
        { x: 2, y: 1 },
        { x: 3, y: 1 },
        { x: 3, y: 2 },
        { x: 3, y: 3 },
      ],
      fromCache: false,
    })
  })

  it('returns explicit failures for invalid endpoints and disconnected roads', () => {
    const { roads, pathfinder } = createPathfinder()
    roads.addPath([
      { x: 1, y: 1 },
      { x: 5, y: 5 },
    ])
    expect(pathfinder.findPath({ x: 0, y: 0 }, { x: 1, y: 1 })).toMatchObject({
      success: false,
      reason: 'start-not-on-road',
    })
    expect(pathfinder.findPath({ x: 1, y: 1 }, { x: 0, y: 0 })).toMatchObject({
      success: false,
      reason: 'end-not-on-road',
    })
    expect(pathfinder.findPath({ x: 1, y: 1 }, { x: 5, y: 5 })).toEqual({
      success: false,
      reason: 'unreachable',
      fromCache: false,
    })
  })

  it('caches successful and unreachable results without exposing mutable paths', () => {
    const { roads, pathfinder } = createPathfinder()
    roads.addPath([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 5, y: 5 },
    ])
    const first = pathfinder.findPath({ x: 1, y: 1 }, { x: 2, y: 1 })
    if (!first.success) throw new Error('测试路径不存在')
    first.path[0]!.x = 99
    expect(pathfinder.findPath({ x: 1, y: 1 }, { x: 2, y: 1 })).toEqual({
      success: true,
      path: [
        { x: 1, y: 1 },
        { x: 2, y: 1 },
      ],
      fromCache: true,
    })
    pathfinder.findPath({ x: 1, y: 1 }, { x: 5, y: 5 })
    expect(pathfinder.findPath({ x: 1, y: 1 }, { x: 5, y: 5 })).toMatchObject({
      success: false,
      fromCache: true,
    })
    expect(pathfinder.getCacheSize()).toBe(2)
  })

  it('invalidates cached misses when a road change creates a new connection', () => {
    const { roads, pathfinder } = createPathfinder()
    roads.addPath([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 4, y: 1 },
    ])
    expect(pathfinder.findPath({ x: 1, y: 1 }, { x: 4, y: 1 })).toMatchObject({ success: false })
    roads.addPath([{ x: 3, y: 1 }])
    expect(pathfinder.findPath({ x: 1, y: 1 }, { x: 4, y: 1 })).toEqual({
      success: true,
      path: [
        { x: 1, y: 1 },
        { x: 2, y: 1 },
        { x: 3, y: 1 },
        { x: 4, y: 1 },
      ],
      fromCache: false,
    })
    expect(pathfinder.getCacheSize()).toBe(1)
  })
})
