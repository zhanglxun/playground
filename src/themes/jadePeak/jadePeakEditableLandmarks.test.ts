import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { JADE_PEAK_THEME } from './jadePeakTheme'
import { jadeOverwaterLayout, jadeHousePoint } from './jadePeakOverwater'
import { jadePeakHeight } from './jadePeakTerrain'

function byId(root: THREE.Object3D, id: string): THREE.Object3D {
  let found: THREE.Object3D | undefined
  root.traverse((object) => {
    if (object.userData.sceneElementId === id) found = object
  })
  if (!found) throw new Error(`Missing editable landmark: ${id}`)
  return found
}

describe('jade editable living landmarks', () => {
  it('registers cottage and four individual houses at their runtime positions', () => {
    const theme = JADE_PEAK_THEME
    const world = theme.createWorld(theme.world)
    world.root.updateMatrixWorld(true)
    for (const placement of theme.world.landmarks) {
      const object = byId(world.root, placement.id)
      expect(object.getWorldPosition(new THREE.Vector3()).toArray()).toEqual([
        ...placement.position,
      ])
      expect(object.rotation.y).toBeCloseTo(placement.rotationY ?? 0, 6)
    }
    expect(theme.scene.landmarks.map((item) => item.id)).toEqual(
      theme.world.landmarks.map((item) => item.id),
    )
    world.dispose()
  })

  it('keeps each house connected while moving and regrounds its own piles', () => {
    const world = JADE_PEAK_THEME.createWorld(JADE_PEAK_THEME.world)
    const house = byId(world.root, 'jade-waterhouse-1')
    const other = byId(world.root, 'jade-waterhouse-2')
    const otherBefore = other.getWorldPosition(new THREE.Vector3()).clone()
    house.position.x += 4
    house.position.z -= 2
    house.rotation.y = 0.31
    world.update(1)
    expect(other.getWorldPosition(new THREE.Vector3())).toEqual(otherBefore)
    const layout = jadeOverwaterLayout().houses[0]!
    const entrance = jadeHousePoint(new THREE.Vector2(), layout.yaw, 0, -2.65)
    const door = house.localToWorld(new THREE.Vector3(entrance.x, 1.15, entrance.y))
    const bridge = world.root.getObjectByName('水屋 1 · 自动连接入户桥') as THREE.InstancedMesh
    const last = new THREE.Matrix4()
    bridge.getMatrixAt(21, last)
    const midpoint = new THREE.Vector3().setFromMatrixPosition(last)
    expect(midpoint.distanceTo(door)).toBeLessThan(0.35)
    const piles = house.getObjectByName('水屋 1 · 贴海床支柱') as THREE.InstancedMesh
    const matrix = new THREE.Matrix4()
    piles.getMatrixAt(0, matrix)
    const position = new THREE.Vector3(),
      rotation = new THREE.Quaternion(),
      scale = new THREE.Vector3()
    matrix.decompose(position, rotation, scale)
    const worldCentre = house.localToWorld(position)
    expect(worldCentre.y - scale.y / 2).toBeCloseTo(
      jadePeakHeight(worldCentre.x, worldCentre.z) - 0.3,
      3,
    )
    const waterline = world.root.getObjectByName('水屋桩脚 · 海面接触波纹') as THREE.InstancedMesh
    waterline.getMatrixAt(0, matrix)
    const surfaceCentre = new THREE.Vector3().setFromMatrixPosition(matrix)
    expect(surfaceCentre.x).toBeCloseTo(worldCentre.x, 3)
    expect(surfaceCentre.z).toBeCloseTo(worldCentre.z, 3)
    expect(surfaceCentre.y).toBeCloseTo(0.04, 3)
    world.dispose()
  })

  it('does not upload static house bridges again until a house moves', () => {
    const world = JADE_PEAK_THEME.createWorld(JADE_PEAK_THEME.world)
    const house = byId(world.root, 'jade-waterhouse-1')
    const bridge = world.root.getObjectByName('水屋 1 · 自动连接入户桥') as THREE.InstancedMesh
    const version = bridge.instanceMatrix.version
    world.update(1)
    world.update(2)
    expect(bridge.instanceMatrix.version).toBe(version)
    house.position.x += 1
    world.update(3)
    expect(bridge.instanceMatrix.version).toBeGreaterThan(version)
    world.dispose()
  })

  it('rebuilds an edited house and its access bridge from saved landmark data', () => {
    const theme = JADE_PEAK_THEME
    const definition = {
      ...theme.world,
      landmarks: theme.world.landmarks.map((placement) =>
        placement.id === 'jade-waterhouse-2'
          ? { ...placement, position: [111, 0, -44] as const, rotationY: 0.28 }
          : placement,
      ),
    }
    const world = theme.createWorld(definition)
    world.update(1)
    const house = byId(world.root, 'jade-waterhouse-2')
    expect(house.position.toArray()).toEqual([111, 0, -44])
    expect(house.rotation.y).toBeCloseTo(0.28, 6)
    const layout = jadeOverwaterLayout().houses[1]!
    const entrance = jadeHousePoint(new THREE.Vector2(), layout.yaw, 0, -2.65)
    const door = house.localToWorld(new THREE.Vector3(entrance.x, 1.15, entrance.y))
    const bridge = world.root.getObjectByName('水屋 2 · 自动连接入户桥') as THREE.InstancedMesh
    const last = new THREE.Matrix4()
    bridge.getMatrixAt(21, last)
    expect(new THREE.Vector3().setFromMatrixPosition(last).distanceTo(door)).toBeLessThan(0.35)
    world.dispose()
  })

  it('reprojects garden plants when the cottage moves toward the mountain', () => {
    const world = JADE_PEAK_THEME.createWorld(JADE_PEAK_THEME.world)
    const cottage = byId(world.root, 'jade-mountain-cottage')
    const garden = cottage.getObjectByName('山岚小舍 · 树、花径与石景')!
    const batches: THREE.InstancedMesh[] = []
    garden.traverse((object) => {
      if (object instanceof THREE.InstancedMesh) batches.push(object)
    })
    const before = batches.map((batch) => Array.from(batch.instanceMatrix.array))
    cottage.position.x -= 12
    world.update(2)
    expect(
      batches.some((batch, index) =>
        Array.from(batch.instanceMatrix.array).some(
          (value, i) => Math.abs(value - before[index]![i]!) > 0.001,
        ),
      ),
    ).toBe(true)
    world.dispose()
  })
})
