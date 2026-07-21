import { describe, expect, it, vi } from 'vitest'

import { FACILITY_DEFINITIONS } from '../data/facilities'
import { ParkBuildSystem } from '../domain/build/ParkBuildSystem'
import { TutorialMissionSystem } from '../domain/missions/TutorialMissionSystem'
import { VisitorPool } from '../domain/visitors/VisitorPool'
import { MapGrid } from '../domain/world/MapGrid'
import { MapOccupancy } from '../domain/world/MapOccupancy'
import { createOrthogonalRoadPath, RoadNetwork } from '../domain/world/RoadNetwork'
import { FacilitySystem } from '../systems/facilities/FacilitySystem'
import { RoadPathfinder } from '../systems/pathfinding/RoadPathfinder'
import { VisitorSystem } from '../systems/visitors/VisitorSystem'
import {
  SYDNEY_INITIAL_UNLOCKED_FACILITY_IDS,
  SYDNEY_MISSIONS,
} from '../themes/sydney/sydneyMissions'

describe('first park operating loop', () => {
  it('builds, connects, routes five visitors, earns revenue, and grants each tutorial reward once', () => {
    const grid = new MapGrid({
      width: 14,
      height: 14,
      cellSize: 1,
      originWorldX: -7,
      originWorldZ: -7,
      buildableRadius: 20,
    })
    const occupancy = new MapOccupancy(grid)
    const definitions = {
      ...FACILITY_DEFINITIONS,
      carousel: {
        ...FACILITY_DEFINITIONS.carousel,
        capacity: 5,
        cycleDurationSeconds: 0.1,
      },
    }
    const builds = new ParkBuildSystem(occupancy, definitions, {
      initialCoins: 500,
      idFactory: () => 'carousel-1',
    })
    const roads = new RoadNetwork(grid, occupancy)
    const reward = vi.fn((mission: { reward: { coins: number } }) => {
      builds.grantCoins(mission.reward.coins)
    })
    const missions = new TutorialMissionSystem(
      SYDNEY_MISSIONS,
      SYDNEY_INITIAL_UNLOCKED_FACILITY_IDS,
      reward,
    )

    missions.recordCameraMoved()
    missions.recordCameraZoomed()
    missions.recordCameraReset()
    expect(builds.getSnapshot().coins).toBe(550)

    const placement = builds.place('carousel', { x: 5, y: 4 }, 0)
    expect(placement.success).toBe(true)
    missions.updateFacilities(builds.getSnapshot().facilities)
    expect(missions.getSnapshot().currentMission?.id).toBe('tutorial-2')

    const entrance = { x: 6, y: 8 }
    const parkGate = { x: 1, y: 8 }
    const roadPlacement = roads.addPath(createOrthogonalRoadPath(parkGate, entrance))
    expect(roadPlacement).toMatchObject({ success: true, cost: 12 })
    if (!roadPlacement.success) throw new Error('expected road placement to succeed')
    expect(builds.spend(roadPlacement.cost)).toBe(true)
    expect(builds.refreshRoadConnections(roads)).toBe(true)
    missions.updateFacilities(builds.getSnapshot().facilities)
    expect(builds.getFacility('carousel-1')).toMatchObject({
      status: 'idle',
      entranceNodeId: 'road:6:8',
    })
    expect(new RoadPathfinder(roads).findPath(parkGate, entrance)).toMatchObject({
      success: true,
      path: createOrthogonalRoadPath(parkGate, entrance),
    })
    expect(builds.getSnapshot().coins).toBe(538)

    const pool = new VisitorPool({ initialSize: 5, maxSize: 5 })
    const visitors = new VisitorSystem(
      pool,
      new RoadPathfinder(roads),
      () => builds.getSnapshot().facilities,
      {
        entrance: parkGate,
        targetVisitorCount: 5,
        spawnIntervalSeconds: 100,
        walkingCellsPerSecond: 10,
      },
    )
    for (let index = 0; index < 5; index += 1) {
      expect(visitors.spawnNow(index)).not.toBeNull()
    }
    visitors.update(1, 1)
    expect(pool.getActiveVisitors().every(({ state }) => state === 'queueing')).toBe(true)

    const revenue = vi.fn()
    const facilities = new FacilitySystem(builds, definitions, visitors, {
      boardingSeconds: 0.1,
      safetyCheckSeconds: 0.1,
      unloadingSeconds: 0.1,
      cleaningSeconds: 0.1,
      onRevenue: revenue,
      onRideCompleted: (_facilityId, count) => missions.recordFacilityUses('carousel', count),
    })
    facilities.update(0)
    facilities.update(0.1)
    facilities.update(0.1)
    facilities.update(0.1)
    facilities.update(0.1)

    expect(revenue).toHaveBeenCalledOnce()
    expect(revenue).toHaveBeenCalledWith('carousel-1', 40, 5)
    expect(builds.getFacility('carousel-1')).toMatchObject({ totalRevenue: 40, status: 'cleaning' })
    // 500 + 50 (task 1) - 100 (carousel) - 12 (roads)
    // + 100 (task 2) + 40 (tickets) + 50 (task 3).
    expect(builds.getSnapshot().coins).toBe(628)
    expect(pool.getActiveVisitors().every(({ budget }) => budget === 72)).toBe(true)
    expect(missions.getSnapshot()).toMatchObject({
      currentMission: { id: 'tutorial-4' },
      completedMissionIds: ['tutorial-1', 'tutorial-2', 'tutorial-3'],
      completedCarouselRides: 5,
      happyStars: 1,
      unlockedFacilityIds: ['carousel', 'bench', 'ice-cream-shop', 'toilet'],
    })
    expect(reward).toHaveBeenCalledTimes(3)

    missions.updateFacilities(builds.getSnapshot().facilities)
    missions.recordFacilityUses('carousel', 0)
    expect(reward).toHaveBeenCalledTimes(3)
    expect(builds.getSnapshot().coins).toBe(628)
  })
})
