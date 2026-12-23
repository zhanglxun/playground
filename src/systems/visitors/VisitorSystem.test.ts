import { describe, expect, it } from 'vitest'

import type { FacilityInstance } from '../../domain/facilities/Facility'
import { VisitorPool } from '../../domain/visitors/VisitorPool'
import { MapGrid } from '../../domain/world/MapGrid'
import { MapOccupancy } from '../../domain/world/MapOccupancy'
import { RoadNetwork } from '../../domain/world/RoadNetwork'
import { RoadPathfinder } from '../pathfinding/RoadPathfinder'
import { VisitorSystem } from './VisitorSystem'
import { FACILITY_DEFINITIONS } from '../../data/facilities'

function facility(overrides: Partial<FacilityInstance> = {}): FacilityInstance {
  return {
    id: 'carousel-1',
    definitionId: 'carousel',
    gridPosition: { x: 5, y: 4 },
    rotation: 0,
    status: 'idle',
    level: 1,
    durability: 100,
    queueVisitorIds: [],
    ridingVisitorIds: [],
    totalRevenue: 0,
    entranceNodeId: 'road:5:4',
    ...overrides,
  }
}

function setup(facilities: FacilityInstance[] = [facility()]) {
  const grid = new MapGrid({
    width: 10,
    height: 10,
    cellSize: 1,
    originWorldX: -5,
    originWorldZ: -5,
    buildableRadius: 20,
  })
  const roads = new RoadNetwork(grid, new MapOccupancy(grid))
  roads.addPath([
    { x: 1, y: 4 },
    { x: 2, y: 4 },
    { x: 3, y: 4 },
    { x: 4, y: 4 },
    { x: 5, y: 4 },
  ])
  const pool = new VisitorPool({ initialSize: 2, maxSize: 5 })
  const system = new VisitorSystem(pool, new RoadPathfinder(roads), () => facilities, {
    entrance: { x: 1, y: 4 },
    targetVisitorCount: 2,
    spawnIntervalSeconds: 1,
    walkingCellsPerSecond: 2,
    definitions: FACILITY_DEFINITIONS,
  })
  return { facilities, pool, system }
}

describe('VisitorSystem', () => {
  it('spawns only when an open facility is reachable from the entrance', () => {
    const closed = facility({ status: 'closed', entranceNodeId: undefined })
    const unavailable = setup([closed])
    unavailable.system.update(1, 1)
    expect(unavailable.pool.getStats().active).toBe(0)

    const available = setup()
    available.system.update(1, 1)
    expect(available.pool.getSnapshot()[0]).toMatchObject({ state: 'walking', name: '米娅' })
  })

  it('skips visitor ids already restored from a save', () => {
    const { pool, system } = setup()
    pool.acquire({
      id: 'visitor-1',
      name: '已恢复游客',
      entrance: { x: 1, y: 4 },
      enteredAtGameSeconds: 0,
    })

    expect(system.spawnNow(1)?.id).toBe('visitor-2')
  })

  it('walks along the A* path and arrives in the logical queue', () => {
    const { pool, system } = setup()
    const visitor = system.spawnNow(0)!
    system.update(0, 0)
    expect(visitor).toMatchObject({
      state: 'walking',
      target: { kind: 'facility', entityId: 'carousel-1' },
    })
    system.update(1, 1)
    expect(visitor.currentGridPosition).toEqual({ x: 3, y: 4 })
    system.update(1, 2)
    expect(visitor).toMatchObject({ state: 'queueing', currentGridPosition: { x: 5, y: 4 } })
    expect(pool.getStats().active).toBeGreaterThan(0)
  })

  it('accepts ride transitions, records the visit and then leaves the park', () => {
    const { pool, system } = setup()
    const visitor = system.spawnNow(0)!
    system.update(2, 2)
    expect(system.beginRide(visitor.id)).toBe(true)
    expect(system.finishRide(visitor.id)).toBe(true)
    expect(visitor.visitedFacilityIds).toEqual(['carousel-1'])
    expect(visitor.happiness).toBe(90)
    system.update(0, 2)
    expect(visitor.state).toBe('leaving')
    system.update(2, 4)
    expect(pool.getActive(visitor.id)).toBeNull()
  })

  it('recovers when a walking target is demolished', () => {
    const target = facility()
    const facilities = [target]
    const { system } = setup(facilities)
    const visitor = system.spawnNow(0)!
    system.update(0, 0)
    facilities.length = 0
    system.update(0.5, 0.5)
    expect(['leaving', 'wandering', 'exited']).toContain(visitor.state)
  })

  it('applies public-service effects for resting and shopping', () => {
    const { pool, system } = setup()
    const visitor = system.spawnNow(0)!
    visitor.state = 'queueing'
    visitor.target = { kind: 'facility', entityId: 'bench-1', coordinate: { x: 1, y: 4 } }
    visitor.energy = 60
    expect(system.beginRide(visitor.id, FACILITY_DEFINITIONS.bench)).toBe(true)
    expect(visitor.state).toBe('resting')
    expect(system.chargeAndFinishRide(visitor.id, 0, FACILITY_DEFINITIONS.bench)).toBe(true)
    expect(visitor.energy).toBe(90)

    visitor.state = 'queueing'
    visitor.target = { kind: 'facility', entityId: 'shop-1', coordinate: { x: 1, y: 4 } }
    visitor.hunger = 70
    expect(system.beginRide(visitor.id, FACILITY_DEFINITIONS['ice-cream-shop'])).toBe(true)
    expect(system.chargeAndFinishRide(visitor.id, 6, FACILITY_DEFINITIONS['ice-cream-shop'])).toBe(
      true,
    )
    expect(visitor).toMatchObject({ hunger: 30, budget: 74, state: 'choosing-target' })
    expect(pool.getStats().active).toBeGreaterThan(0)
  })

  it('still prefers the closer facility when both queues are empty', () => {
    const near = facility({ id: 'near', gridPosition: { x: 3, y: 4 }, entranceNodeId: 'road:3:4' })
    const far = facility({ id: 'far', gridPosition: { x: 5, y: 4 }, entranceNodeId: 'road:5:4' })
    const { system } = setup([near, far])
    const visitor = system.spawnNow(0)!
    system.update(0, 0)
    expect(visitor.target?.entityId).toBe('near')
  })

  it('航线偏好能把客人引向远一点的设施，撤掉后恢复', () => {
    const near = facility({ id: 'near', gridPosition: { x: 3, y: 4 }, entranceNodeId: 'road:3:4' })
    const far = facility({
      id: 'far',
      definitionId: 'ferris-wheel',
      gridPosition: { x: 5, y: 4 },
      entranceNodeId: 'road:5:4',
    })
    const pick = (taste: Parameters<VisitorSystem['setTaste']>[0]) => {
      const { system } = setup([near, far])
      system.setTaste(taste)
      const visitor = system.spawnNow(0)!
      system.update(0, 0)
      return visitor.target?.entityId
    }
    expect(pick((d) => (d.type === 'ferris-wheel' ? 60 : 0))).toBe('far')
    expect(pick((d) => (d.type === 'ferris-wheel' ? -60 : 0))).toBe('near')
  })

  it('prefers a less busy facility over a closer one that already has a long queue', () => {
    const near = facility({
      id: 'near',
      gridPosition: { x: 3, y: 4 },
      entranceNodeId: 'road:3:4',
      // carousel 运力 8：20 人排队远超运力，但还没到硬性排除的 24 人。
      queueVisitorIds: Array.from({ length: 20 }, (_, i) => `queued-${i}`),
    })
    const far = facility({ id: 'far', gridPosition: { x: 5, y: 4 }, entranceNodeId: 'road:5:4' })
    const { system } = setup([near, far])
    const visitor = system.spawnNow(0)!
    system.update(0, 0)
    expect(visitor.target?.entityId).toBe('far')
  })

  it('excludes a facility whose queue has piled up past the hard cap, even if it is reachable', () => {
    const near = facility({
      id: 'near',
      gridPosition: { x: 3, y: 4 },
      entranceNodeId: 'road:3:4',
      // 运力 8 × 3 倍硬性上限 = 24，达到即被彻底排除出候选。
      queueVisitorIds: Array.from({ length: 24 }, (_, i) => `queued-${i}`),
    })
    const far = facility({ id: 'far', gridPosition: { x: 5, y: 4 }, entranceNodeId: 'road:5:4' })
    const { system } = setup([near, far])
    const visitor = system.spawnNow(0)!
    system.update(0, 0)
    expect(visitor.target?.entityId).toBe('far')
  })
})
