import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { M3_FACILITY_DEFINITIONS } from '../../data/m3Facilities'
import type { FacilityInstance } from '../../domain/facilities/Facility'
import { MapGrid } from '../../domain/world/MapGrid'
import { PlacedFacilityRenderer } from './PlacedFacilityRenderer'

/**
 * Regression guard for the "ride earns money but never moves" bug.
 *
 * `sync()` only runs on build/demolish/move, but a facility's status cycles
 * (idle → boarding → safety-check → running → …) many times between those
 * events, with FacilitySystem mutating the instance in place. When the
 * renderer only learned the status at `sync()` time, every animated ride sat
 * frozen on its pad while the HUD said 运行中 and revenue accrued — found on
 * M11's hot air balloon, but it affected all of them.
 */
describe('PlacedFacilityRenderer runtime state', () => {
  const definitions = { ...FACILITY_DEFINITIONS, ...M3_FACILITY_DEFINITIONS }

  const createFacility = (
    id: string,
    definitionId: string,
    status: FacilityInstance['status'],
  ): FacilityInstance => ({
    id,
    definitionId,
    gridPosition: { x: 10, y: 10 },
    rotation: 0,
    status,
    entranceNodeId: 'road:1',
    level: 1,
    durability: 100,
    queueVisitorIds: [],
    ridingVisitorIds: [],
    totalRevenue: 0,
  })

  const createSceneAndRenderer = () => {
    const scene = new THREE.Scene()
    const grid = new MapGrid({
      width: 30,
      height: 30,
      cellSize: 2,
      originWorldX: -30,
      originWorldZ: -30,
      buildableRadius: 28,
    })
    return { scene, renderer: new PlacedFacilityRenderer(scene, grid, definitions, 0) }
  }

  /** Rides whose animation moves the rig through space. */
  const flyingRides = [
    ['hot-air-balloon', 'Hot Air Balloon Rig'],
    ['paragliding', 'Paragliding Glider'],
  ] as const

  it.each(flyingRides)(
    'flies %s once the domain layer flips it to running, with no further sync()',
    (definitionId, animatedRootName) => {
      const { scene, renderer } = createSceneAndRenderer()
      // ParkBuildSystem hands out the same mutable instances it stores, and
      // FacilitySystem writes `facility.status` straight onto them.
      const facility = createFacility('ride-1', definitionId, 'idle')
      renderer.sync([facility])
      const animated = scene.getObjectByName('Facility ride-1')!.getObjectByName(animatedRootName)!
      const parked = animated.position.clone()

      for (let frame = 0; frame < 10; frame += 1) renderer.update(0.1)
      expect(animated.position.distanceTo(parked)).toBeCloseTo(0, 5)

      // Boarding finished and the ride started — a status mutation with no
      // build event, exactly like a real ride cycle between builds.
      facility.status = 'running'
      renderer.refreshRuntimeState([facility])

      let moved = 0
      for (let frame = 0; frame < 120; frame += 1) {
        renderer.update(0.1)
        moved = Math.max(moved, animated.position.distanceTo(parked))
      }
      expect(moved).toBeGreaterThan(1)

      renderer.dispose()
    },
  )

  it('spins the carousel on the same status-only change', () => {
    const { scene, renderer } = createSceneAndRenderer()
    const facility = createFacility('carousel-1', 'carousel', 'idle')
    renderer.sync([facility])
    const group = scene.getObjectByName('Facility carousel-1')!

    for (let frame = 0; frame < 10; frame += 1) renderer.update(0.1)

    facility.status = 'running'
    renderer.refreshRuntimeState([facility])
    for (let frame = 0; frame < 20; frame += 1) renderer.update(0.1)

    const spun = group.children.some((child) => Math.abs(child.rotation.y) > 0.01)
    expect(spun).toBe(true)

    renderer.dispose()
  })

  it('flies the balloon home when the ride leaves the running state, then holds it', () => {
    // Not "stops animating": that was the bug. `running` is the ride's economic
    // status, true for only part of a much longer status loop, so freezing the
    // flight clock with it stranded the balloon in mid-air. It finishes the
    // flight it is on, lands on its pad, and stays there until visitors return.
    const { scene, renderer } = createSceneAndRenderer()
    const facility = createFacility('balloon-2', 'hot-air-balloon', 'running')
    renderer.sync([facility])
    const rig = scene.getObjectByName('Facility balloon-2')!.getObjectByName('Hot Air Balloon Rig')!

    for (let frame = 0; frame < 300; frame += 1) renderer.update(0.1)
    expect(rig.position.y).toBeGreaterThan(2)

    facility.status = 'unloading'
    renderer.refreshRuntimeState([facility])
    const strandedAt = rig.position.clone()
    renderer.update(1)
    expect(rig.position.distanceTo(strandedAt)).toBeGreaterThan(0)

    // Long enough to complete any lap it could have been part-way through.
    for (let frame = 0; frame < 3000; frame += 1) renderer.update(0.1)
    const landedAt = rig.position.clone()
    expect(landedAt.x).toBeCloseTo(0, 5)
    expect(landedAt.z).toBeCloseTo(0, 5)

    for (let frame = 0; frame < 40; frame += 1) renderer.update(0.1)
    expect(rig.position.distanceTo(landedAt)).toBeCloseTo(0, 6)

    renderer.dispose()
  })

  it('refreshes the entrance connection colour without rebuilding the facility', () => {
    const { scene, renderer } = createSceneAndRenderer()
    const facility = createFacility('balloon-3', 'hot-air-balloon', 'idle')
    renderer.sync([facility])
    const group = scene.getObjectByName('Facility balloon-3')!
    const marker = group.getObjectByName('Facility Entrance')!.children[0] as THREE.Mesh
    const material = marker.material as THREE.MeshStandardMaterial
    expect(material.color.getHex()).toBe(0x43cc72)

    facility.entranceNodeId = undefined
    renderer.refreshRuntimeState([facility])
    expect(material.color.getHex()).toBe(0xf05a52)
    // Same object: a refresh must never thrash GPU resources the way a
    // rebuild would every time a road changed.
    expect(scene.getObjectByName('Facility balloon-3')).toBe(group)

    renderer.dispose()
  })

  it('ignores facilities that have not been rendered yet', () => {
    const { renderer } = createSceneAndRenderer()
    expect(() =>
      renderer.refreshRuntimeState([createFacility('never-synced', 'hot-air-balloon', 'running')]),
    ).not.toThrow()
    renderer.dispose()
  })
})
