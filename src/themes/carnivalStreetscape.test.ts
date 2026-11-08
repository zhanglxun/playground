import { expect, it } from 'vitest'
import * as THREE from 'three'
import { themeRegistry } from './index'
import { CARNIVAL_STREETSCAPE, CARNIVAL_RAINBOW_SKIN } from '../data/carnivalStreetscape'
import { CARNIVAL_FACILITY_DEFINITIONS } from '../data/carnivalFacilities'
import { DECORATION_MODEL_REGISTRY } from '../rendering/decorations/decorationModels/decorationModelRegistry'
import { FACILITY_MODEL_REGISTRY } from '../rendering/facilities/facilityModels/facilityModelRegistry'
import { disposeFacilityModelParts } from '../rendering/facilities/facilityModels/facilityModelCtx'
import { tickFacilityModel } from '../rendering/facilities/facilityModels/facilityModelRuntime'
import { PlacedFacilityRenderer } from '../rendering/facilities/PlacedFacilityRenderer'
import { MapGrid } from '../domain/world/MapGrid'
import { MapOccupancy } from '../domain/world/MapOccupancy'
import { RoadNetwork } from '../domain/world/RoadNetwork'
import { RoadPathfinder } from '../systems/pathfinding/RoadPathfinder'
import { createFacilityInstance } from '../domain/facilities/Facility'
import { DecorationBuildSystem } from '../domain/decorations/DecorationBuildSystem'
import { ParkBuildSystem } from '../domain/build/ParkBuildSystem'
import { summarizeSceneCost } from '../rendering/sceneCost'
import { RoadRenderer } from '../rendering/roads/RoadRenderer'

it('roadside fixtures stay inside their footprint, use at most three submissions and no lights', () => {
  for (const definition of Object.values(CARNIVAL_STREETSCAPE)) {
    const model = DECORATION_MODEL_REGISTRY[definition.modelKey]!()
    try {
      for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
        model.group.rotation.y = angle
        const size = new THREE.Box3().setFromObject(model.group).getSize(new THREE.Vector3())
        expect(Math.max(size.x, size.z)).toBeLessThanOrEqual(4)
        expect(Math.min(size.x, size.z)).toBeLessThanOrEqual(2)
        expect(new THREE.Box3().setFromObject(model.group).min.y).toBeGreaterThanOrEqual(-1e-6)
      }
      expect(summarizeSceneCost(model.group).drawCalls).toBeLessThanOrEqual(3)
      expect(summarizeSceneCost(model.group).triangles).toBeLessThan(1000)
      model.group.traverse((object) => expect(object instanceof THREE.Light).toBe(false))
      if (definition.nightGlow) {
        const intensities = () => {
          const values: number[] = []
          model.group.traverse((o) => {
            if (o instanceof THREE.Mesh)
              values.push((o.material as THREE.MeshStandardMaterial).emissiveIntensity)
          })
          return Math.max(...values)
        }
        model.update!(0, 1)
        const day = intensities()
        model.update!(0, 0)
        expect(intensities()).toBeGreaterThan(day)
      }
    } finally {
      model.dispose()
    }
  }
})
for (const theme of themeRegistry.list().filter((item) => item.id !== 'cliff-fortress'))
  it(`${theme.id}: shared fixtures build/rotate/restore and rainbow skin preserves wheel motion`, () => {
    const grid = new MapGrid(theme.world.mapGrid)
    const occupancy = new MapOccupancy(grid)
    const wallet = new ParkBuildSystem(occupancy, theme.facilities.definitions, {
      initialCoins: 1000,
    })
    const builds = new DecorationBuildSystem(occupancy, theme.content!.decorations, wallet)
    let anchor: { x: number; y: number } | undefined
    for (let y = 2; y < grid.height - 3 && !anchor; y++)
      for (let x = 2; x < grid.width - 3; x++) {
        if (
          [0, 1].every((dx) => [0, 1].every((dy) => grid.isBuildable({ x: x + dx, y: y + dy })))
        ) {
          anchor = { x, y }
          break
        }
      }
    for (const id of Object.keys(CARNIVAL_STREETSCAPE))
      for (const rotation of [0, 90, 180, 270] as const) {
        const placed = builds.place(id, anchor!, rotation)
        if (!placed.success) throw new Error(placed.reason)
        const saved = JSON.parse(JSON.stringify(builds.getSnapshot()))
        expect(builds.undoLastBuild().success).toBe(true)
        expect(builds.restore(saved)).toEqual([])
        expect(builds.getSnapshot()[0]!.rotation).toBe(rotation)
        expect(builds.demolish(placed.value.id).success).toBe(true)
      }
    const scene = new THREE.Scene()
    const renderer = new PlacedFacilityRenderer(
      scene,
      grid,
      theme.facilities.definitions,
      theme.world.environment.groundSurfaceY,
      theme.content!.facilitySkins,
    )
    const facility = createFacilityInstance(
      'wheel',
      theme.facilities.definitions['ferris-wheel']!,
      anchor!,
    )
    facility.status = 'running'
    renderer.sync([facility])
    const originalCost = summarizeSceneCost(scene).drawCalls
    renderer.sync([facility], { wheel: CARNIVAL_RAINBOW_SKIN.id })
    const wheel = scene.getObjectByName('Ferris Wheel Animated Root')!
    expect(wheel.getObjectByName('Ferris Wheel Rim Light Band')!.visible).toBe(false)
    expect(summarizeSceneCost(scene).drawCalls).toBeLessThan(originalCost)
    const light = scene.getObjectByName('Rainbow wheel light band 0') as THREE.InstancedMesh
    const material = light.material as THREE.MeshStandardMaterial
    renderer.update(0.5, 1)
    const angle = wheel.rotation.z,
      day = material.emissiveIntensity
    renderer.update(0.5, 0)
    expect(wheel.rotation.z).not.toBe(angle)
    expect(material.emissiveIntensity).toBeGreaterThan(day)
    renderer.sync([facility])
    expect(scene.getObjectByName('Rainbow wheel light band 0')).toBeUndefined()
    expect(scene.getObjectByName('Ferris Wheel Rim Light Band')!.visible).toBe(true)
    renderer.dispose()
  })
it('front road cell stays clear of animated facility body in every placement orientation', () => {
  for (const definition of Object.values(CARNIVAL_FACILITY_DEFINITIONS)) {
    const w = definition.footprint.width * 2,
      d = definition.footprint.height * 2
    const parts = FACILITY_MODEL_REGISTRY[definition.modelKey]!({
      definition,
      worldWidth: w,
      worldDepth: d,
      facilityId: 'clearance',
      flightRange: 0,
    })
    try {
      for (const turn of [0, 1, 2, 3]) {
        parts.group.rotation.y = (turn * Math.PI) / 2
        const corner = new THREE.Vector3(
          (definition.entranceOffset.x + 0.5) * 2 - w / 2,
          0,
          (definition.entranceOffset.y + 0.5) * 2 - d / 2,
        ).applyAxisAngle(new THREE.Vector3(0, 1, 0), (turn * Math.PI) / 2)
        const road = new THREE.Box3(
          new THREE.Vector3(corner.x - 1, -0.1, corner.z - 1),
          new THREE.Vector3(corner.x + 1, 10, corner.z + 1),
        )
        for (const t of [0.2, 0.4, 0.8, 1.6]) {
          tickFacilityModel(parts, t, true, 0, 1)
          const bounds = new THREE.Box3().setFromObject(parts.group)
          expect(bounds.intersectsBox(road), definition.id).toBe(false)
        }
      }
    } finally {
      disposeFacilityModelParts(parts)
    }
  }
})
it('parade paving is an ordinary traversable road, keeps style after restore, and batches across cells', () => {
  const grid = new MapGrid({
    width: 20,
    height: 20,
    cellSize: 2,
    originWorldX: -20,
    originWorldZ: -20,
    buildableRadius: 18,
  })
  const occupancy = new MapOccupancy(grid),
    roads = new RoadNetwork(grid, occupancy)
  const cells = Array.from({ length: 8 }, (_, i) => ({ x: 5 + i, y: 8 }))
  expect(roads.addPath(cells, 'parade-lane').success).toBe(true)
  const pathfinder = new RoadPathfinder(roads)
  const route = pathfinder.findPath(cells[0]!, cells[7]!)
  expect(route.success).toBe(true)
  if (route.success) expect(route.path).toHaveLength(8)
  const snapshot = JSON.parse(JSON.stringify(roads.getSnapshot().cells))
  roads.restore(snapshot)
  expect(roads.getSnapshot().cells.every((c) => c.style === 'parade-lane')).toBe(true)
  const scene = new THREE.Scene(),
    renderer = new RoadRenderer(grid, scene, 0.42)
  renderer.sync(roads.getSnapshot().cells)
  expect(summarizeSceneCost(renderer.root).drawCalls).toBe(3)
  expect(
    new THREE.Box3().setFromObject(renderer.root.getObjectByName('Road Paving (parade-lane)')!).min
      .y,
  ).toBeGreaterThan(0.42)
  renderer.dispose()
})
