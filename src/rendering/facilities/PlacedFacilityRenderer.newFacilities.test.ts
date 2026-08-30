import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { M3_FACILITY_DEFINITIONS } from '../../data/m3Facilities'
import type { FacilityInstance } from '../../domain/facilities/Facility'
import { MapGrid } from '../../domain/world/MapGrid'
import { PlacedFacilityRenderer } from './PlacedFacilityRenderer'

/**
 * M11: 仙人掌绿洲驿站 / 热气球 / 滑翔伞。 See
 * docs/planning/milestones/M11-热气球滑翔伞与仙人掌驿站.md §3.
 */
describe('PlacedFacilityRenderer M11 new facilities', () => {
  const definitions = { ...FACILITY_DEFINITIONS, ...M3_FACILITY_DEFINITIONS }

  const createFacility = (
    id: string,
    definitionId: FacilityInstance['definitionId'],
    status: FacilityInstance['status'] = 'running',
  ): FacilityInstance => ({
    id,
    definitionId,
    gridPosition: { x: 10, y: 10 },
    rotation: 0,
    status,
    entranceNodeId: undefined,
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

  it('renders the oasis rest stop as a static public facility with a shade canopy and cactus cluster', () => {
    const { scene, renderer } = createSceneAndRenderer()
    renderer.sync([createFacility('oasis-1', 'oasis-rest-stop')])

    const facility = scene.getObjectByName('Facility oasis-1')
    expect(facility).toBeDefined()
    expect(
      facility?.getObjectByName('Oasis Rest Stop Shade Canopy')?.children.length,
    ).toBeGreaterThan(0)
    expect(
      facility?.getObjectByName('Oasis Rest Stop Cactus Cluster')?.children.length,
    ).toBeGreaterThan(0)
    // Static amenity: no follow target, matching bench/toilet/trash-bin.
    expect(renderer.getFollowWorldPosition('oasis-1')).toBeNull()

    renderer.dispose()
  })

  it('rises and descends the hot air balloon rig while running, and dims the burner when idle', () => {
    const { scene, renderer } = createSceneAndRenderer()
    renderer.sync([createFacility('balloon-1', 'hot-air-balloon', 'running')])

    const facility = scene.getObjectByName('Facility balloon-1')
    const rig = facility?.getObjectByName('Hot Air Balloon Rig')
    expect(rig).toBeDefined()
    expect(
      facility?.getObjectByName('Hot Air Balloon Queue Railing')?.children.length,
    ).toBeGreaterThan(0)

    const restingY = rig!.position.y
    renderer.update(2)
    expect(rig!.position.y).not.toBeCloseTo(restingY, 5)

    const followed = renderer.getFollowWorldPosition('balloon-1')
    expect(followed).not.toBeNull()

    renderer.sync([createFacility('balloon-1', 'hot-air-balloon', 'idle')])
    renderer.update(1)
    // Idle: the animated root stops driving new position updates and the
    // running-gated burner light dims (checked via material access below).
    const burnerMaterial = (() => {
      let material: THREE.MeshStandardMaterial | undefined
      rig!.traverse((child) => {
        if (
          child instanceof THREE.Mesh &&
          (child.material as THREE.MeshStandardMaterial).emissive
        ) {
          const candidate = child.material as THREE.MeshStandardMaterial
          if (candidate.color.getHex() === 0xffb347) material = candidate
        }
      })
      return material
    })()
    expect(burnerMaterial?.emissiveIntensity).toBeLessThan(1.6)

    renderer.dispose()
  })

  it('loops the paraglider around its flight path while running, above a static launch platform', () => {
    const { scene, renderer } = createSceneAndRenderer()
    renderer.sync([createFacility('glide-1', 'paragliding', 'running')])

    const facility = scene.getObjectByName('Facility glide-1')
    const glider = facility?.getObjectByName('Paragliding Glider')
    expect(glider).toBeDefined()
    expect(facility?.getObjectByName('Paragliding Launch Deck')?.children.length).toBeGreaterThan(0)

    const startPosition = glider!.position.clone()
    renderer.update(3)
    expect(glider!.position.distanceTo(startPosition)).toBeGreaterThan(0)
    // Flies well above the ground, not skimming the launch platform.
    expect(glider!.position.y).toBeGreaterThan(3)

    renderer.dispose()
  })
})
