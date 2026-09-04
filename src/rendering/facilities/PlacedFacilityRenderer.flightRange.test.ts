import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../data/facilities'
import type { FacilityInstance } from '../../domain/facilities/Facility'
import { MapGrid } from '../../domain/world/MapGrid'
import { PlacedFacilityRenderer } from './PlacedFacilityRenderer'

/**
 * The map-edge clamp behind M13 §11's world tours.
 *
 * `flightRange` on a definition is a wish, not a promise: a sightseeing ride
 * built in the middle of the park should tour the park, but the same ride
 * built against the boundary must not fly out past where the scenery stops.
 * The renderer resolves the wish per instance, so the assertions below are on
 * the animation each *placed* machine ends up with.
 */
// Deliberately roomy (240 x 240 world units): on a small map even a
// centre-placed ride gets clamped, which would make the "full range" case
// below assert nothing.
const grid = new MapGrid({
  width: 120,
  height: 120,
  cellSize: 2,
  originWorldX: -120,
  originWorldZ: -120,
  buildableRadius: 110,
})

const instance = (gridPosition: { x: number; y: number }): FacilityInstance => ({
  id: `heli-${gridPosition.x}-${gridPosition.y}`,
  definitionId: 'glacier-helicopter',
  gridPosition,
  rotation: 0,
  status: 'idle',
  level: 1,
  durability: 1,
  queueVisitorIds: [],
  ridingVisitorIds: [],
  totalRevenue: 0,
})

describe('flight range resolution', () => {
  it('gives a ride in the middle of the map its full declared range', () => {
    const scene = new THREE.Scene()
    const renderer = new PlacedFacilityRenderer(scene, grid, FACILITY_DEFINITIONS, 0)
    renderer.sync([instance({ x: 60, y: 60 })])

    expect(scene.getObjectByName('Facility heli-60-60')!.userData.flightRange).toBeCloseTo(
      FACILITY_DEFINITIONS['glacier-helicopter']!.flightRange ?? 0,
      5,
    )
    renderer.dispose()
  })

  it('shrinks the loop only once even the scenery apron runs out', () => {
    const scene = new THREE.Scene()
    const renderer = new PlacedFacilityRenderer(scene, grid, FACILITY_DEFINITIONS, 0)
    renderer.sync([instance({ x: 2, y: 2 })])

    const near = scene.getObjectByName('Facility heli-2-2')!.userData.flightRange as number
    expect(near).toBeGreaterThan(0)
    expect(near).toBeLessThan(FACILITY_DEFINITIONS['glacier-helicopter']!.flightRange ?? 0)
    renderer.dispose()
  })

  it('still tours in the far corner, out over the scenery beyond the grid', () => {
    // The grid is the buildable area, not the edge of the drawn world. A ride
    // built against the boundary is allowed out over the apron every theme
    // renders past it — otherwise the coastal placements, which are the ones
    // worth flying over, would be the ones punished hardest.
    const scene = new THREE.Scene()
    const renderer = new PlacedFacilityRenderer(scene, grid, FACILITY_DEFINITIONS, 0)
    renderer.sync([instance({ x: 0, y: 0 })])
    const corner = scene.getObjectByName('Facility heli-0-0')!.userData.flightRange as number
    expect(corner).toBeGreaterThan(0)
    expect(corner).toBeLessThan(FACILITY_DEFINITIONS['glacier-helicopter']!.flightRange ?? 0)
    renderer.dispose()
  })

  it('leaves facilities that declare no range alone', () => {
    const scene = new THREE.Scene()
    const renderer = new PlacedFacilityRenderer(scene, grid, FACILITY_DEFINITIONS, 0)
    renderer.sync([
      {
        ...instance({ x: 60, y: 60 }),
        id: 'carousel-1',
        definitionId: 'carousel',
      },
    ])
    expect(scene.getObjectByName('Facility carousel-1')!.userData.flightRange).toBe(0)
    renderer.dispose()
  })
})
