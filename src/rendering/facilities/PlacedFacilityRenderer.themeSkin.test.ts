import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { MapGrid } from '../../domain/world/MapGrid'
import { PlacedFacilityRenderer } from './PlacedFacilityRenderer'

describe('PlacedFacilityRenderer theme skins', () => {
  it('rebuilds a facility with recognizable Paris skin details', () => {
    const scene = new THREE.Scene()
    const grid = new MapGrid({
      width: 20,
      height: 20,
      cellSize: 2,
      originWorldX: -20,
      originWorldZ: -20,
      buildableRadius: 18,
    })
    const renderer = new PlacedFacilityRenderer(scene, grid, FACILITY_DEFINITIONS, 0)
    const carousel = {
      id: 'carousel-1',
      definitionId: 'carousel',
      gridPosition: { x: 7, y: 7 },
      rotation: 0 as const,
      status: 'running' as const,
      entranceNodeId: undefined,
      movable: true,
      demolishable: true,
      level: 1,
      durability: 100,
      queueVisitorIds: [],
      ridingVisitorIds: [],
      totalRevenue: 0,
    }

    renderer.sync([carousel])
    expect(scene.getObjectByName('Facility carousel-1')?.userData.facilitySkinId).toBeUndefined()

    renderer.sync([carousel], { 'carousel-1': 'art-carousel' })
    const skinned = scene.getObjectByName('Facility carousel-1')
    expect(skinned?.userData.facilitySkinId).toBe('art-carousel')
    expect(skinned?.children.length).toBeGreaterThan(4)

    renderer.dispose()
  })
})
