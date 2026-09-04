import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../data/facilities'
import { M3_FACILITY_DEFINITIONS } from '../data/m3Facilities'
import { ParkBuildSystem } from '../domain/build/ParkBuildSystem'
import { VisitorPool } from '../domain/visitors/VisitorPool'
import { MapGrid } from '../domain/world/MapGrid'
import { MapOccupancy } from '../domain/world/MapOccupancy'
import { RoadNetwork } from '../domain/world/RoadNetwork'
import { PlacedFacilityRenderer } from '../rendering/facilities/PlacedFacilityRenderer'
import { FacilitySystem } from '../systems/facilities/FacilitySystem'

/**
 * End-to-end guard for the M11 "earns money but never moves" bug.
 *
 * Everything below the renderer worked: visitors queued, FacilitySystem drove
 * the ride to `running`, revenue landed, the HUD said 运行中. But the renderer
 * only learned a facility's status inside `sync()`, which the game calls on
 * build/demolish/move — never during a ride cycle — so the balloon sat parked
 * on its pad forever. Unit tests on either side of that seam both passed; only
 * running the domain loop and the renderer together catches it, which is what
 * this test does.
 */
describe('ride animation driven by the live facility loop', () => {
  it('flies the hot air balloon once visitors actually board it', () => {
    const grid = new MapGrid({
      width: 48,
      height: 48,
      cellSize: 2,
      originWorldX: -48,
      originWorldZ: -48,
      buildableRadius: 44,
    })
    const occupancy = new MapOccupancy(grid)
    const definitions = { ...FACILITY_DEFINITIONS, ...M3_FACILITY_DEFINITIONS }
    const builds = new ParkBuildSystem(occupancy, definitions, {
      idFactory: () => 'balloon-1',
      initialCoins: 5000,
    })
    builds.place('hot-air-balloon', { x: 20, y: 20 }, 0)

    const roads = new RoadNetwork(grid, occupancy)
    roads.addPath([{ x: 21, y: 24 }])
    builds.refreshRoadConnections(roads)

    const pool = new VisitorPool({ initialSize: 4, maxSize: 4 })
    for (let index = 1; index <= 4; index += 1) {
      const visitor = pool.acquire({
        id: `visitor-${index}`,
        name: `游客${index}`,
        entrance: { x: 21, y: 24 },
        enteredAtGameSeconds: 0,
      })!
      visitor.state = 'queueing'
      visitor.target = {
        kind: 'facility',
        entityId: 'balloon-1',
        coordinate: { x: 21, y: 24 },
      }
    }

    const facilitySystem = new FacilitySystem(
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
      { boardingSeconds: 0.1, safetyCheckSeconds: 0.1 },
    )

    const scene = new THREE.Scene()
    const renderer = new PlacedFacilityRenderer(scene, grid, definitions, 0)
    renderer.sync(builds.getSnapshot().facilities)
    const rig = scene.getObjectByName('Facility balloon-1')!.getObjectByName('Hot Air Balloon Rig')!
    const parked = rig.position.clone()

    // Mirrors Game.fixedUpdate's order: advance the sim, push the resulting
    // runtime state at the renderer, then let the renderer animate. Crucially
    // it never calls sync() again — no building happens mid-flight.
    let sawRunning = false
    let peakTravel = 0
    for (let frame = 0; frame < 400; frame += 1) {
      facilitySystem.update(0.1)
      const snapshot = builds.getSnapshot()
      renderer.refreshRuntimeState(snapshot.facilities)
      renderer.update(0.1)
      if (snapshot.facilities[0]!.status === 'running') sawRunning = true
      peakTravel = Math.max(peakTravel, rig.position.distanceTo(parked))
    }

    expect(sawRunning).toBe(true)
    // The old behaviour parked it at exactly 0 for the entire run.
    expect(peakTravel).toBeGreaterThan(1)

    renderer.dispose()
  })

  it('stays parked forever if the loop never pushes runtime state at the renderer', () => {
    // The control case, and the reason Game.fixedUpdate must keep calling
    // `refreshRuntimeState`: the identical simulation with that one call
    // removed reproduces the original bug exactly — the ride runs and earns,
    // the balloon never leaves the pad. Delete the call in
    // `Game.syncFacilityRuntimeState` and the test above turns into this one.
    const grid = new MapGrid({
      width: 48,
      height: 48,
      cellSize: 2,
      originWorldX: -48,
      originWorldZ: -48,
      buildableRadius: 44,
    })
    const occupancy = new MapOccupancy(grid)
    const definitions = { ...FACILITY_DEFINITIONS, ...M3_FACILITY_DEFINITIONS }
    const builds = new ParkBuildSystem(occupancy, definitions, {
      idFactory: () => 'balloon-2',
      initialCoins: 5000,
    })
    builds.place('hot-air-balloon', { x: 20, y: 20 }, 0)
    const roads = new RoadNetwork(grid, occupancy)
    roads.addPath([{ x: 21, y: 24 }])
    builds.refreshRoadConnections(roads)

    const scene = new THREE.Scene()
    const renderer = new PlacedFacilityRenderer(scene, grid, definitions, 0)
    renderer.sync(builds.getSnapshot().facilities)
    const rig = scene.getObjectByName('Facility balloon-2')!.getObjectByName('Hot Air Balloon Rig')!
    const parked = rig.position.clone()

    // Status flips in the domain layer, exactly as FacilitySystem would...
    builds.setFacilityStatus('balloon-2', 'running')
    // ...but nothing tells the renderer, so nothing moves.
    for (let frame = 0; frame < 400; frame += 1) renderer.update(0.1)

    expect(rig.position.distanceTo(parked)).toBeCloseTo(0, 5)

    renderer.dispose()
  })

  it('spins the helicopter rotors from the same live runtime state, not just in the gallery', () => {
    // `spinningParts` (M13 batch A0) is driven by the same `running` flag as
    // the flight path, through the same `refreshRuntimeState` seam. It needs
    // its own end-to-end case because the model gallery has an independent
    // run/stop switch of its own: rotors that turn beautifully in the gallery
    // prove nothing about whether the game ever tells them to.
    const grid = new MapGrid({
      width: 48,
      height: 48,
      cellSize: 2,
      originWorldX: -48,
      originWorldZ: -48,
      buildableRadius: 44,
    })
    const occupancy = new MapOccupancy(grid)
    const definitions = { ...FACILITY_DEFINITIONS, ...M3_FACILITY_DEFINITIONS }
    const builds = new ParkBuildSystem(occupancy, definitions, {
      idFactory: () => 'heli-1',
      initialCoins: 5000,
    })
    builds.place('glacier-helicopter', { x: 20, y: 20 }, 0)
    const roads = new RoadNetwork(grid, occupancy)
    roads.addPath([{ x: 21, y: 24 }])
    builds.refreshRoadConnections(roads)

    const pool = new VisitorPool({ initialSize: 4, maxSize: 4 })
    for (let index = 1; index <= 4; index += 1) {
      const visitor = pool.acquire({
        id: `heli-visitor-${index}`,
        name: `游客${index}`,
        entrance: { x: 21, y: 24 },
        enteredAtGameSeconds: 0,
      })!
      visitor.state = 'queueing'
      visitor.target = {
        kind: 'facility',
        entityId: 'heli-1',
        coordinate: { x: 21, y: 24 },
      }
    }

    const facilitySystem = new FacilitySystem(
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
      { boardingSeconds: 0.1, safetyCheckSeconds: 0.1 },
    )

    const scene = new THREE.Scene()
    const renderer = new PlacedFacilityRenderer(scene, grid, definitions, 0)
    renderer.sync(builds.getSnapshot().facilities)
    const airframe = scene
      .getObjectByName('Facility heli-1')!
      .getObjectByName('Glacier Helicopter Airframe')!
    const mainRotor = airframe.getObjectByName('Main Rotor')!
    const tailRotor = airframe.getObjectByName('Tail Rotor')!
    const parked = airframe.position.clone()

    let peakTravel = 0
    for (let frame = 0; frame < 400; frame += 1) {
      facilitySystem.update(0.1)
      renderer.refreshRuntimeState(builds.getSnapshot().facilities)
      renderer.update(0.1)
      peakTravel = Math.max(peakTravel, airframe.position.distanceTo(parked))
    }

    expect(peakTravel).toBeGreaterThan(1)
    // Each rotor turns about its own declared axis, and only that one.
    expect(Math.abs(mainRotor.rotation.y)).toBeGreaterThan(1)
    expect(mainRotor.rotation.x).toBe(0)
    expect(Math.abs(tailRotor.rotation.x)).toBeGreaterThan(1)
    expect(tailRotor.rotation.y).toBe(0)

    renderer.dispose()
  })
})
