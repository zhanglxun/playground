import { describe, expect, it, vi } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { ParkBuildSystem } from '../../domain/build/ParkBuildSystem'
import { VisitorPool } from '../../domain/visitors/VisitorPool'
import { createDefaultMapGrid } from '../../domain/world/createDefaultMapGrid'
import { MapOccupancy } from '../../domain/world/MapOccupancy'
import { RoadNetwork } from '../../domain/world/RoadNetwork'
import { FacilitySystem } from './FacilitySystem'

function setup() {
  const grid = createDefaultMapGrid()
  const occupancy = new MapOccupancy(grid)
  const definitions = {
    ...FACILITY_DEFINITIONS,
    carousel: { ...FACILITY_DEFINITIONS.carousel, capacity: 2, cycleDurationSeconds: 1 },
  }
  const builds = new ParkBuildSystem(occupancy, definitions, { idFactory: () => 'carousel-1' })
  builds.place('carousel', { x: 23, y: 23 }, 0)
  const roads = new RoadNetwork(grid, occupancy)
  roads.addPath([{ x: 24, y: 27 }])
  builds.refreshRoadConnections(roads)
  const pool = new VisitorPool({ initialSize: 3, maxSize: 3 })
  for (let index = 1; index <= 3; index += 1) {
    const visitor = pool.acquire({
      id: `visitor-${index}`,
      name: `游客${index}`,
      entrance: { x: 24, y: 27 },
      enteredAtGameSeconds: 0,
    })!
    visitor.state = 'queueing'
    visitor.target = { kind: 'facility', entityId: 'carousel-1', coordinate: { x: 24, y: 27 } }
  }
  const onRevenue = vi.fn()
  const onRideCompleted = vi.fn()
  const system = new FacilitySystem(
    builds,
    definitions,
    {
      getActiveVisitors: () => pool.getActiveVisitors(),
      beginRide: (id) => {
        const visitor = pool.getActive(id)
        if (!visitor || visitor.state !== 'queueing') return false
        visitor.state = 'riding'
        return true
      },
      chargeAndFinishRide: (id, price) => {
        const visitor = pool.getActive(id)
        if (!visitor || visitor.state !== 'riding' || visitor.budget < price) return false
        visitor.budget -= price
        visitor.state = 'choosing-target'
        return true
      },
    },
    {
      boardingSeconds: 0.1,
      safetyCheckSeconds: 0.1,
      unloadingSeconds: 0.1,
      cleaningSeconds: 0.1,
      onRevenue,
      onRideCompleted,
    },
  )
  return { builds, onRevenue, onRideCompleted, pool, system }
}

describe('FacilitySystem', () => {
  it('runs a capacity-limited carousel cycle and pays only after completed rides', () => {
    const { builds, onRevenue, onRideCompleted, pool, system } = setup()
    system.update(0)
    expect(builds.getFacility('carousel-1')).toMatchObject({
      status: 'boarding',
      queueVisitorIds: ['visitor-1', 'visitor-2', 'visitor-3'],
    })
    expect(builds.getSnapshot().coins).toBe(400)
    system.update(0.1)
    expect(builds.getFacility('carousel-1')).toMatchObject({
      status: 'safety-check',
      ridingVisitorIds: ['visitor-1', 'visitor-2'],
      queueVisitorIds: ['visitor-3'],
    })
    system.update(0.1)
    system.update(1)
    expect(builds.getSnapshot().coins).toBe(400)
    system.update(0.1)
    expect(builds.getFacility('carousel-1')).toMatchObject({
      status: 'cleaning',
      totalRevenue: 16,
      ridingVisitorIds: [],
    })
    expect(builds.getSnapshot().coins).toBe(416)
    expect(pool.getActive('visitor-1')?.budget).toBe(72)
    expect(onRevenue).toHaveBeenCalledWith('carousel-1', 16, 2)
    expect(onRideCompleted).toHaveBeenCalledWith('carousel-1', 2)
  })

  it('does not duplicate queue entries across fixed updates', () => {
    const { builds, system } = setup()
    system.update(0)
    system.update(0.05)
    expect(builds.getFacility('carousel-1')?.queueVisitorIds).toEqual([
      'visitor-1',
      'visitor-2',
      'visitor-3',
    ])
  })
})
