import { describe, expect, it } from 'vitest'

import { MapGrid } from './MapGrid'
import { MapOccupancy } from './MapOccupancy'
import { createOrthogonalRoadPath, RoadNetwork } from './RoadNetwork'

function createNetwork() {
  const grid = new MapGrid({
    width: 8,
    height: 8,
    cellSize: 2,
    originWorldX: -8,
    originWorldZ: -8,
    buildableRadius: 20,
  })
  const occupancy = new MapOccupancy(grid)
  return { occupancy, roads: new RoadNetwork(grid, occupancy) }
}

describe('RoadNetwork', () => {
  it('creates a continuous orthogonal path', () => {
    expect(createOrthogonalRoadPath({ x: 1, y: 1 }, { x: 3, y: 3 })).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
      { x: 3, y: 2 },
      { x: 3, y: 3 },
    ])
  })

  it('adds road cells atomically and exposes graph neighbors', () => {
    const { occupancy, roads } = createNetwork()
    const result = roads.addPath(createOrthogonalRoadPath({ x: 1, y: 1 }, { x: 3, y: 1 }))
    expect(result).toMatchObject({ success: true, cost: 6 })
    expect(roads.getNeighbors({ x: 2, y: 1 })).toEqual([
      { x: 3, y: 1 },
      { x: 1, y: 1 },
    ])
    expect(roads.getSnapshot()).toMatchObject({ version: 1 })
    expect(occupancy.getOccupant({ x: 2, y: 1 })?.kind).toBe('road')
  })

  it('does not charge existing cells and rejects a path crossing an occupant', () => {
    const { occupancy, roads } = createNetwork()
    roads.addPath([{ x: 1, y: 1 }])
    expect(
      roads.validatePath([
        { x: 1, y: 1 },
        { x: 1, y: 2 },
      ]),
    ).toMatchObject({
      success: true,
      cost: 2,
    })
    occupancy.occupy('facility-1', [{ x: 2, y: 2 }], 'facility')
    expect(
      roads.addPath([
        { x: 1, y: 2 },
        { x: 2, y: 2 },
      ]),
    ).toEqual({
      success: false,
      reason: 'occupied',
      coordinate: { x: 2, y: 2 },
    })
    expect(roads.hasRoad({ x: 1, y: 2 })).toBe(false)
  })

  it('removes roads, releases occupancy and preserves protected cells', () => {
    const { occupancy, roads } = createNetwork()
    roads.addPath([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
    ])
    const version = roads.getVersion()
    expect(
      roads.removePath(
        [
          { x: 1, y: 1 },
          { x: 2, y: 1 },
        ],
        [{ x: 1, y: 1 }],
      ),
    ).toEqual([{ coordinate: { x: 2, y: 1 }, visitorCount: 0 }])
    expect(roads.hasRoad({ x: 1, y: 1 })).toBe(true)
    expect(occupancy.getOccupant({ x: 2, y: 1 })).toBeNull()
    expect(roads.getVersion()).toBe(version + 1)
  })
})
