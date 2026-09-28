import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import {
  createFacilityInstance,
  type FacilityInstance,
  type FacilityRotation,
} from '../../domain/facilities/Facility'
import { MapGrid } from '../../domain/world/MapGrid'
import { MapOccupancy } from '../../domain/world/MapOccupancy'
import { jadePeakHeight } from '../../themes/jadePeak/jadePeakTerrain'
import { JADE_PEAK_THEME } from '../../themes/jadePeak/jadePeakTheme'
import { PlacedFacilityRenderer } from './PlacedFacilityRenderer'

/**
 * 渲染器侧的水上设施接线：码头按摆放位置解析，**挪动后要重建**——模型是按建造时的
 * 位置建的，只改 `group.position` 的话码头会跟着设施平移，伸到沙滩或山坡上去。
 */
const theme = JADE_PEAK_THEME
const grid = new MapGrid(theme.world.mapGrid)
const occupancy = new MapOccupancy(grid)
const definitions = theme.facilities.definitions
const env = theme.world.environment

function firstValid(id: string, skip = 0): FacilityInstance {
  const definition = definitions[id]!
  let seen = 0
  for (let y = 0; y < grid.height; y++)
    for (let x = 0; x < grid.width; x++)
      for (const rotation of [0, 90, 180, 270] as FacilityRotation[]) {
        const instance = createFacilityInstance('seaplane-1', definition, { x, y }, rotation)
        if (!occupancy.checkFacilityPlacement(instance, definition).valid) continue
        if (seen++ === skip) return { ...instance, status: 'idle' }
      }
  throw new Error(`no valid placement for ${id}`)
}

function laneWorldPosition(scene: THREE.Scene): THREE.Vector3 {
  const lane = scene.getObjectByName('Waterfront Lane')!
  scene.updateMatrixWorld(true)
  return lane.getWorldPosition(new THREE.Vector3())
}

describe('PlacedFacilityRenderer · 水上设施', () => {
  it('停靠点落在水面上，挪动后重建并跟着新位置解析', () => {
    const scene = new THREE.Scene()
    const renderer = new PlacedFacilityRenderer(
      scene,
      grid,
      definitions,
      env.groundSurfaceY,
      {},
      env.waterLevel,
    )
    const first = firstValid('seaplane')
    renderer.sync([first])
    const group = scene.getObjectByName('Facility seaplane-1')!
    const lane = laneWorldPosition(scene)
    expect(jadePeakHeight(lane.x, lane.z)).toBeLessThan(env.waterLevel - 0.3)

    const far = firstValid('seaplane', 60)
    renderer.sync([{ ...first, gridPosition: far.gridPosition, rotation: far.rotation }])
    const moved = scene.getObjectByName('Facility seaplane-1')!
    expect(moved).not.toBe(group)
    const movedLane = laneWorldPosition(scene)
    expect(movedLane.distanceTo(lane)).toBeGreaterThan(5)
    expect(jadePeakHeight(movedLane.x, movedLane.z)).toBeLessThan(env.waterLevel - 0.3)
    renderer.dispose()
  })

  it('水上摩托跑起来后在世界空间拖出尾浪，拆除后尾浪一并释放', () => {
    const scene = new THREE.Scene()
    const renderer = new PlacedFacilityRenderer(
      scene,
      grid,
      definitions,
      env.groundSurfaceY,
      {},
      env.waterLevel,
    )
    const ski = { ...firstValid('jet-ski'), id: 'ski-1', status: 'running' as const }
    renderer.sync([ski])
    const wakes = scene.getObjectByName('Facility wakes')!
    expect(wakes).toBeDefined()
    for (let i = 0; i < 180; i++) renderer.update(1 / 60)
    const foam = wakes.children.filter(
      (child): child is THREE.InstancedMesh => child instanceof THREE.InstancedMesh,
    )
    expect(foam.reduce((sum, mesh) => sum + mesh.count, 0)).toBeGreaterThan(20)
    renderer.sync([])
    expect(scene.getObjectByName('Facility wakes')).toBeUndefined()
    renderer.dispose()
  })

  it('普通设施挪动仍只改摆放、不重建', () => {
    const scene = new THREE.Scene()
    const renderer = new PlacedFacilityRenderer(scene, grid, definitions, env.groundSurfaceY)
    const bench = createFacilityInstance('bench-1', definitions.bench!, { x: 88 + 20, y: 88 }, 0)
    renderer.sync([bench])
    const group = scene.getObjectByName('Facility bench-1')!
    renderer.sync([{ ...bench, gridPosition: { x: 88 + 22, y: 88 } }])
    expect(scene.getObjectByName('Facility bench-1')).toBe(group)
    renderer.dispose()
  })
})
