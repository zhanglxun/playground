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
      releaseRide: (id) => {
        const visitor = pool.getActive(id)
        if (!visitor || visitor.state !== 'riding') return false
        visitor.state = 'choosing-target'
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

  /**
   * 2026-09-28 实机：潟湖水上摩托面板一直显示「游客上车中」、队列 9 / 乘坐 3，状态在上车和
   * 空闲之间来回闪。原因是上一批乘客没被放下来：运行途中出了故障（或入口断路被判关闭），
   * 这一轮跳过了卸客，修好 / 接回路后 `ridingVisitorIds` 还挂着那三位，`beginRideBatch`
   * 于是永远返回空批次。
   */
  it.each(['broken', 'closed'] as const)(
    'recovers the stranded riders when a ride is interrupted by %s',
    (interruption) => {
      const { builds, pool, system } = setup()
      system.update(0)
      system.update(0.1)
      system.update(0.1)
      expect(builds.getFacility('carousel-1')).toMatchObject({ status: 'running' })
      builds.setFacilityStatus('carousel-1', interruption)
      system.update(0.5)
      builds.setFacilityStatus('carousel-1', 'idle')
      for (let step = 0; step < 20; step += 1) system.update(0.1)
      const facility = builds.getFacility('carousel-1')!
      // 被打断的那两位放下来重新找去处，排在后面的第三位接着坐上去。
      expect(facility.ridingVisitorIds).not.toContain('visitor-1')
      expect(pool.getActive('visitor-1')!.state).not.toBe('riding')
      expect(builds.getSnapshot().facilities[0]!.totalRevenue).toBeGreaterThan(0)
    },
  )

  it('releases a rider who cannot afford the ticket instead of leaving them riding forever', () => {
    const { builds, pool, system } = setup()
    pool.getActive('visitor-1')!.budget = 0
    for (let step = 0; step < 30; step += 1) system.update(0.1)
    expect(pool.getActive('visitor-1')!.state).not.toBe('riding')
    expect(builds.getFacility('carousel-1')!.ridingVisitorIds).not.toContain('visitor-1')
  })
})
