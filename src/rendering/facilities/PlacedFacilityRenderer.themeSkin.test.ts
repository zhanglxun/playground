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
