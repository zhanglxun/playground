import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { createDefaultMapGrid } from '../world/createDefaultMapGrid'
import { MapOccupancy } from '../world/MapOccupancy'
import { RoadNetwork } from '../world/RoadNetwork'
import { ParkBuildSystem } from './ParkBuildSystem'

function createSystem(initialCoins = 500) {
  const occupancy = new MapOccupancy(createDefaultMapGrid())
  let nextId = 1
  const system = new ParkBuildSystem(occupancy, FACILITY_DEFINITIONS, {
    initialCoins,
    idFactory: () => `test-facility-${nextId++}`,
  })
  return { occupancy, system, grid: createDefaultMapGrid() }
}

describe('ParkBuildSystem', () => {
  it('places a facility, occupies its cells and deducts coins', () => {
    const { occupancy, system } = createSystem()

    const result = system.place('carousel', { x: 23, y: 23 }, 0)

    expect(result.success).toBe(true)
    expect(system.getSnapshot()).toMatchObject({ coins: 400, canUndo: true })
    expect(system.getSnapshot().facilities).toHaveLength(1)
    expect(occupancy.getOccupiedCellCount()).toBe(16)
  })

  it('supports continuous valid builds', () => {
    const { system } = createSystem()

    expect(system.place('bench', { x: 20, y: 20 }, 0).success).toBe(true)
    expect(system.place('bench', { x: 24, y: 20 }, 90).success).toBe(true)

    expect(system.getSnapshot().coins).toBe(460)
    expect(system.getSnapshot().facilities).toHaveLength(2)
  })

  it('does not change coins or occupancy for failed placement', () => {
    const { occupancy, system } = createSystem()
    expect(system.place('carousel', { x: 23, y: 23 }, 0).success).toBe(true)

    const overlap = system.place('bench', { x: 24, y: 24 }, 0)

    expect(overlap).toEqual({ success: false, reason: 'occupied' })
    expect(system.getSnapshot().coins).toBe(400)
    expect(occupancy.getOccupiedCellCount()).toBe(16)
  })

  it('prevents purchases when coins are insufficient', () => {
    const { occupancy, system } = createSystem(50)

    expect(system.place('carousel', { x: 23, y: 23 }, 0)).toEqual({
      success: false,
      reason: 'insufficient-funds',
    })
    expect(system.getSnapshot().coins).toBe(50)
    expect(occupancy.getOccupiedCellCount()).toBe(0)
  })

  it('undoes the most recent build with a full refund', () => {
    const { occupancy, system } = createSystem()
    const placed = system.place('carousel', { x: 23, y: 23 }, 0)
    if (!placed.success) throw new Error('测试设施放置失败')

    expect(system.undoLastBuild()).toEqual({
      success: true,
      value: { facilityId: placed.value.id, refund: 100 },
    })
    expect(system.getSnapshot()).toEqual({ coins: 500, facilities: [], canUndo: false })
    expect(occupancy.getOccupiedCellCount()).toBe(0)
  })

  it('moves and rotates a facility without changing coins', () => {
    const { occupancy, system } = createSystem()
    const placed = system.place('bench', { x: 20, y: 20 }, 0)
    if (!placed.success) throw new Error('测试设施放置失败')

    const moved = system.move(placed.value.id, { x: 26, y: 27 }, 90)

    expect(moved.success).toBe(true)
    expect(system.getSnapshot().coins).toBe(480)
    expect(system.getFacility(placed.value.id)).toMatchObject({
      gridPosition: { x: 26, y: 27 },
      rotation: 90,
    })
    expect(occupancy.getOccupant({ x: 20, y: 20 })).toBeNull()
    expect(occupancy.getOccupant({ x: 26, y: 28 })?.entityId).toBe(placed.value.id)
  })

  it('keeps the original placement when a move is invalid', () => {
    const { occupancy, system } = createSystem()
    const placed = system.place('carousel', { x: 23, y: 23 }, 0)
    if (!placed.success) throw new Error('测试设施放置失败')

    expect(system.move(placed.value.id, { x: 0, y: 23 }, 90)).toEqual({
      success: false,
      reason: 'not-buildable',
    })
    expect(system.getFacility(placed.value.id)?.gridPosition).toEqual({ x: 23, y: 23 })
    expect(occupancy.getOccupiedCellCount()).toBe(16)
  })

  it('demolishes with the configured partial refund', () => {
    const { occupancy, system } = createSystem()
    const placed = system.place('carousel', { x: 23, y: 23 }, 0)
    if (!placed.success) throw new Error('测试设施放置失败')

    expect(system.demolish(placed.value.id)).toEqual({
      success: true,
      value: { refund: 80 },
    })
    expect(system.getSnapshot()).toEqual({ coins: 480, facilities: [], canUndo: false })
    expect(occupancy.getOccupiedCellCount()).toBe(0)
  })

  it('continues generated facility ids after restoring a save', () => {
    const firstOccupancy = new MapOccupancy(createDefaultMapGrid())
    const first = {
      system: new ParkBuildSystem(firstOccupancy, FACILITY_DEFINITIONS),
    }
    const placed = first.system.place('bench', { x: 20, y: 20 }, 0)
    if (!placed.success) throw new Error('测试设施放置失败')
    const restoredOccupancy = new MapOccupancy(createDefaultMapGrid())
    const restored = {
      system: new ParkBuildSystem(restoredOccupancy, FACILITY_DEFINITIONS),
    }
    restored.system.restore(first.system.getSnapshot())

    const next = restored.system.place('bench', { x: 26, y: 26 }, 0)

    expect(next).toMatchObject({ success: true, value: { id: 'facility-2' } })
  })

  it('opens only facilities whose rotated entrance cell has a road', () => {
    const grid = createDefaultMapGrid()
    const occupancy = new MapOccupancy(grid)
    const system = new ParkBuildSystem(occupancy, FACILITY_DEFINITIONS, {
      idFactory: () => 'carousel-1',
    })
    const roads = new RoadNetwork(grid, occupancy)
    const placed = system.place('carousel', { x: 23, y: 23 }, 90)
    if (!placed.success) throw new Error('测试设施放置失败')

    system.refreshRoadConnections(roads)
    expect(system.getFacility('carousel-1')).toMatchObject({ status: 'closed' })
    roads.addPath([{ x: 22, y: 24 }])
    expect(system.refreshRoadConnections(roads)).toBe(true)
    expect(system.getFacility('carousel-1')).toMatchObject({
      status: 'idle',
      entranceNodeId: 'road:22:24',
    })
  })
})
