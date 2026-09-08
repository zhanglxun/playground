import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../data/facilities'
import type { FacilityInstance } from '../../domain/facilities/Facility'
import { MapGrid } from '../../domain/world/MapGrid'
import { GLACIER_AURORA_FACILITY_SKINS } from '../../themes/glacierAurora/glacierAuroraDecorations'
import { PlacedFacilityRenderer } from './PlacedFacilityRenderer'

describe('PlacedFacilityRenderer theme skins', () => {
  const createFacility = (
    id: string,
    definitionId: FacilityInstance['definitionId'],
  ): FacilityInstance => ({
    id,
    definitionId,
    gridPosition: { x: 7, y: 7 },
    rotation: 0,
    status: 'running',
    entranceNodeId: undefined,
    level: 1,
    durability: 100,
    queueVisitorIds: [],
    ridingVisitorIds: [],
    totalRevenue: 0,
  })

  it('renders data-driven Glacier Aurora skin treatments instead of name-only overrides', () => {
    const scene = new THREE.Scene()
    const grid = new MapGrid({
      width: 30,
      height: 30,
      cellSize: 2,
      originWorldX: -30,
      originWorldZ: -30,
      buildableRadius: 28,
    })
    const renderer = new PlacedFacilityRenderer(
      scene,
      grid,
      FACILITY_DEFINITIONS,
      0,
      GLACIER_AURORA_FACILITY_SKINS,
    )
    const facilities = [
      createFacility('glacier-carousel', 'carousel'),
      createFacility('glacier-kiosk', 'ice-cream-shop'),
      createFacility('glacier-heli', 'glacier-helicopter'),
    ]
    renderer.sync(facilities, {
      'glacier-carousel': 'glacier-ice-carousel',
      'glacier-kiosk': 'arctic-cream-kiosk',
      'glacier-heli': 'arctic-helicopter',
    })

    for (const [id, color] of [
      ['glacier-carousel', 0x5c99c6],
      ['glacier-kiosk', 0x4c829c],
      ['glacier-heli', 0x396d89],
    ] as const) {
      const facility = scene.getObjectByName(`Facility ${id}`)
      const colors: number[] = []
      facility?.traverse((object) => {
        if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshStandardMaterial)
          colors.push(object.material.color.getHex())
      })
      expect(facility?.userData.facilitySkinId).toBeDefined()
      expect(colors).toContain(color)
    }
    renderer.dispose()
  })

  it('gives everyday facilities readable secondary structures without replacing entrance state', () => {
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
    const facilities = [
      createFacility('bench-visual', 'bench'),
      createFacility('shop-visual', 'ice-cream-shop'),
      createFacility('toilet-visual', 'toilet'),
      createFacility('bin-visual', 'trash-bin'),
    ]

    renderer.sync(facilities)

    const expectedFeatures = [
      ['bench-visual', 'Bench slats and armrests', 10],
      ['shop-visual', 'Ice cream counter and awning', 4],
      ['shop-visual', 'Ice cream cone rooftop', 5],
      ['toilet-visual', 'Toilet koala face and cubicles', 7],
      ['bin-visual', 'Trash bin face, slot and pedal', 8],
    ] as const
    for (const [facilityId, featureName, minimumChildren] of expectedFeatures) {
      const facility = scene.getObjectByName(`Facility ${facilityId}`)
      const feature = facility?.getObjectByName(featureName)
      expect(feature?.children.length).toBeGreaterThanOrEqual(minimumChildren)
      expect(feature?.userData.facilityId).toBe(facilityId)
    }

    const closedShop = { ...facilities[1]!, status: 'closed' as const }
    renderer.sync([closedShop])
    const entrance = scene.getObjectByName('Facility Entrance')
    expect((entrance?.children[0] as THREE.Mesh).material).toMatchObject({
      color: expect.anything(),
    })
    expect(
      ((entrance?.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHex(),
    ).toBe(0xf05a52)
    const counter = scene.getObjectByName('Ice cream counter and awning')!
    renderer.setSelected('shop-visual')
    expect(
      (
        (counter.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial
      ).emissive.getHex(),
    ).toBe(0x3e8c6b)

    renderer.dispose()
  })

  it('keeps upgraded everyday facility frontages on the entrance side', () => {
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
    renderer.sync([
      createFacility('shop-frontage', 'ice-cream-shop'),
      createFacility('toilet-frontage', 'toilet'),
      createFacility('bin-frontage', 'trash-bin'),
    ])

    const entranceSideFeatures = [
      ['shop-frontage', 'Ice cream counter and awning'],
      ['toilet-frontage', 'Toilet koala face and cubicles'],
      ['bin-frontage', 'Trash bin face, slot and pedal'],
    ] as const
    for (const [facilityId, featureName] of entranceSideFeatures) {
      const facility = scene.getObjectByName(`Facility ${facilityId}`)!
      const entrance = facility.getObjectByName('Facility Entrance')!
      const feature = facility.getObjectByName(featureName)!
      expect(entrance.position.z).toBeGreaterThan(0)
      expect(feature.children.every((child) => child.position.z >= 0)).toBe(true)
      expect(feature.children.some((child) => child.position.z > 0)).toBe(true)
    }

    renderer.dispose()
  })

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

  it('rebuilds a ferris wheel with recognizable Sydney ocean skin details', () => {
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
    const ferrisWheel = {
      id: 'ferris-wheel-1',
      definitionId: 'ferris-wheel',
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

    renderer.sync([ferrisWheel])
    expect(
      scene.getObjectByName('Facility ferris-wheel-1')?.userData.facilitySkinId,
    ).toBeUndefined()

    renderer.sync([ferrisWheel], { 'ferris-wheel-1': 'ocean-ferris-wheel' })
    const skinned = scene.getObjectByName('Facility ferris-wheel-1')
    expect(skinned?.userData.facilitySkinId).toBe('ocean-ferris-wheel')
    expect(skinned?.children.length).toBeGreaterThan(4)

    renderer.dispose()
  })

  it('rebuilds an ice-cream shop with recognizable Guangzhou water-town skin details', () => {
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
    const iceCreamShop = {
      id: 'ice-cream-shop-1',
      definitionId: 'ice-cream-shop',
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

    renderer.sync([iceCreamShop], { 'ice-cream-shop-1': 'water-town-ice-cream-kiosk' })
    const skinned = scene.getObjectByName('Facility ice-cream-shop-1')
    expect(skinned?.userData.facilitySkinId).toBe('water-town-ice-cream-kiosk')
    expect(skinned?.children.length).toBeGreaterThan(4)

    renderer.dispose()
  })

  it('rebuilds a carousel with recognizable Guangzhou lion-dance skin details', () => {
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
      id: 'carousel-2',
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

    renderer.sync([carousel], { 'carousel-2': 'lion-dance-carousel' })
    const skinned = scene.getObjectByName('Facility carousel-2')
    expect(skinned?.userData.facilitySkinId).toBe('lion-dance-carousel')
    expect(skinned?.children.length).toBeGreaterThan(4)

    renderer.dispose()
  })

  it('rebuilds an observation tower with recognizable Egypt desert skin details', () => {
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
    const tower = {
      id: 'observation-tower-1',
      definitionId: 'observation-tower',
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

    renderer.sync([tower], { 'observation-tower-1': 'desert-observation-tower' })
    const skinned = scene.getObjectByName('Facility observation-tower-1')
    expect(skinned?.userData.facilitySkinId).toBe('desert-observation-tower')
    expect(skinned?.children.length).toBeGreaterThan(4)

    renderer.dispose()
  })

  it('rebuilds a carousel with recognizable Egypt market-oasis skin details', () => {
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
      id: 'carousel-3',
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

    renderer.sync([carousel], { 'carousel-3': 'market-carousel' })
    const skinned = scene.getObjectByName('Facility carousel-3')
    expect(skinned?.userData.facilitySkinId).toBe('market-carousel')
    expect(skinned?.children.length).toBeGreaterThan(4)

    renderer.dispose()
  })
})
