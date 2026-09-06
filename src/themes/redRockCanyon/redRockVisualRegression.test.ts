import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { MapGrid } from '../../domain/world/MapGrid'
import { HorizonBackdrop } from '../../rendering/environment/HorizonBackdrop'
import { RED_ROCK_CANYON_THEME as theme } from './redRockCanyonTheme'
import { cellCenter, isRiverCell, MAP_WIDTH, MAP_HEIGHT } from './redRockCanyonTerrain'

describe('红岩视觉回归', () => {
  it('三座孤峰的所有顶点都落在不可建范围内', () => {
    const world = theme.createWorld(theme.world)
    const grid = new MapGrid(theme.world.mapGrid)
    world.root.updateMatrixWorld(true)
    const samples: THREE.Object3D[] = []
    world.root.traverse((object) => {
      if (object.userData.butteGroup) samples.push(object)
    })
    expect(samples).toHaveLength(3)
    try {
      for (const sample of samples)
        sample.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return
          const positions = object.geometry.getAttribute('position')
          for (let i = 0; i < positions.count; i++) {
            const point = new THREE.Vector3()
              .fromBufferAttribute(positions, i)
              .applyMatrix4(object.matrixWorld)
            const cell = grid.worldToGrid({ x: point.x, z: point.z })
            expect(cell).not.toBeNull()
            expect(grid.isBuildable(cell!)).toBe(false)
          }
        })
    } finally {
      world.dispose()
    }
  })
  it('游戏地平线底板不会遮住河面：从河格上方向下实际射线拾取', () => {
    const world = theme.createWorld(theme.world)
    const scene = new THREE.Scene()
    scene.add(world.root)
    const backdrop = new HorizonBackdrop(scene, theme.world.environment)
    scene.updateMatrixWorld(true)
    let checked = 0
    try {
      for (let y = 0; y < MAP_HEIGHT; y++)
        for (let x = 0; x < MAP_WIDTH; x++) {
          if (!isRiverCell(x, y)) continue
          const center = cellCenter(x, y)
          const ray = new THREE.Raycaster(
            new THREE.Vector3(center.x, 30, center.z),
            new THREE.Vector3(0, -1, 0),
          )
          const hit = ray.intersectObjects(scene.children, true)[0]
          expect(hit, `河格 ${x},${y}`).toBeDefined()
          let object: THREE.Object3D | null = hit!.object
          while (object && object.name !== '峡谷河') object = object.parent
          expect(object, `河格 ${x},${y} 被 ${hit!.object.name} 遮住`).not.toBeNull()
          checked++
        }
      expect(checked).toBeGreaterThan(0)
    } finally {
      backdrop.dispose()
      world.dispose()
    }
  })
})
