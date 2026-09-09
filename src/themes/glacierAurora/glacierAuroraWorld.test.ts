import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { summarizeSceneCost } from '../../rendering/sceneCost'
import { GLACIER_AURORA_THEME } from './glacierAuroraTheme'
import { createGlacierAuroraWorld } from './createGlacierAuroraWorld'
import { cellCenter, classifyCell } from './glacierAuroraTerrain'
import { icebreakerCourseDistance, marineBatchKey } from './glacierMarineLife'

describe('冰海厚冰台乐园', () => {
  it('建设格落在实际冰台顶面，地标与配置坐标一致', () => {
    const world = createGlacierAuroraWorld(GLACIER_AURORA_THEME.world)
    world.root.updateMatrixWorld(true)
    const shelf = world.root.children.find(
      (object) => object.userData.sceneElementId === 'glacier-ice-shelf',
    )!
    const ray = new THREE.Raycaster()
    for (let y = 0; y < 80; y += 1)
      for (let x = 0; x < 80; x += 1) {
        if (classifyCell(x, y) !== 'buildable') continue
        const p = cellCenter({ x, y })
        ray.set(new THREE.Vector3(p.x, 40, p.z), new THREE.Vector3(0, -1, 0))
        const hits = ray.intersectObject(shelf, false)
        expect(hits.length).toBeGreaterThan(0)
        expect(hits[0]!.point.y).toBeCloseTo(8, 5)
      }
    for (const landmark of GLACIER_AURORA_THEME.world.landmarks) {
      const object = world.root.children.find(
        (item) => item.userData.sceneElementId === landmark.id,
      )!
      expect(object.position.toArray()).toEqual([...landmark.position])
      const bounds = new THREE.Box3().setFromObject(object)
      expect(bounds.min.length()).toBeLessThan(150)
      expect(bounds.max.length()).toBeLessThan(150)
    }
    world.dispose()
  })

  it('正式地图包含一套海上生态，并通过世界时钟驱动船和动物', () => {
    const world = createGlacierAuroraWorld(GLACIER_AURORA_THEME.world)
    const marine = world.root.children.filter(
      (object) => object.userData.sceneElementId === 'glacier-marine-life',
    )
    expect(marine).toHaveLength(1)
    const ship = world.root.getObjectByName('极光号 · 红色破冰船')!
    const seal = world.root.getObjectByName('海豹前身')!
    const start = ship.position.clone()
    const rest = seal.rotation.x
    world.update(6)
    expect(ship.position.distanceTo(start)).toBeGreaterThan(5)
    expect(seal.rotation.x).not.toBeCloseTo(rest, 3)
    const instances: THREE.InstancedMesh[] = []
    world.root.traverse((object) => {
      if (object instanceof THREE.InstancedMesh) instances.push(object)
    })
    let releases = 0
    instances.forEach((object) =>
      object.addEventListener('dispose', () => {
        releases += 1
      }),
    )
    world.dispose()
    expect(releases).toBe(instances.length)
  })

  it('drift ice keeps a visible exclusion corridor around the icebreaker route', () => {
    const world = createGlacierAuroraWorld(GLACIER_AURORA_THEME.world)
    const drift = world.root.children.find(
      (object) => object.userData.sceneElementId === 'glacier-drift-ice',
    ) as THREE.InstancedMesh
    const matrix = new THREE.Matrix4()
    const position = new THREE.Vector3()
    const scale = new THREE.Vector3()
    const rotation = new THREE.Quaternion()
    for (let i = 0; i < drift.count; i += 1) {
      drift.getMatrixAt(i, matrix)
      matrix.decompose(position, rotation, scale)
      // 3.2 is the ship half-width corridor; floe scale covers its own radius.
      expect(icebreakerCourseDistance(position.x, position.z)).toBeGreaterThanOrEqual(
        3.2 + scale.x - 1e-6,
      )
    }
    world.dispose()
  })

  it('marine animation sources reuse the two declared unit geometries', () => {
    const world = createGlacierAuroraWorld(GLACIER_AURORA_THEME.world)
    const geometries = new Set<THREE.BufferGeometry>()
    world.root.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || object.visible) return
      if (!['SphereGeometry', 'BoxGeometry'].includes(object.geometry.type)) return
      geometries.add(object.geometry)
    })
    expect(geometries.size).toBe(2)
    world.dispose()
  })

  it('marine batches distinguish geometries even when their Three type matches', () => {
    const material = new THREE.MeshStandardMaterial()
    const narrow = new THREE.BoxGeometry(1, 1, 1)
    const wide = new THREE.BoxGeometry(2, 1, 1)
    expect(narrow.type).toBe(wide.type)
    expect(marineBatchKey(narrow, material)).not.toBe(marineBatchKey(wide, material))
    narrow.dispose()
    wide.dispose()
    material.dispose()
  })

  it('浮冰运动保持有限数值，场景不超过预算，资源只释放一次', () => {
    const world = createGlacierAuroraWorld(GLACIER_AURORA_THEME.world)
    const cost = summarizeSceneCost(world.root)
    expect(cost.drawCalls).toBeLessThan(100)
    expect(cost.triangles).toBeLessThan(60000)
    for (const time of [0, 20, 3600]) world.update(time)
    const resources = new Set<THREE.BufferGeometry>()
    const drift = world.root.children.find(
      (object) => object.userData.sceneElementId === 'glacier-drift-ice',
    ) as THREE.InstancedMesh
    let driftDisposals = 0
    drift.addEventListener('dispose', () => {
      driftDisposals += 1
    })
    world.root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      const position = object.geometry.getAttribute('position')
      for (const value of position.array) expect(Number.isFinite(value)).toBe(true)
      resources.add(object.geometry)
    })
    let disposals = 0
    resources.forEach((geometry) =>
      geometry.addEventListener('dispose', () => {
        disposals += 1
      }),
    )
    world.dispose()
    expect(disposals).toBe(resources.size)
    expect(driftDisposals).toBe(1)
  })
})
