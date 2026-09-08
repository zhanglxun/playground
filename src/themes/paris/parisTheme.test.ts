import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { MapGrid } from '../../domain/world/MapGrid'
import { validateThemePack } from '../validateThemePack'
import { PARIS_THEME } from './parisTheme'

describe('Paris theme', () => {
  it('注册完整场景元素、内容包与超过 60% 的建设留白', () => {
    expect(() => validateThemePack(PARIS_THEME)).not.toThrow()
    expect(PARIS_THEME.initialState.minimumBuildableRatio).toBeGreaterThanOrEqual(0.6)
    expect(PARIS_THEME.content?.zonePacks.map(({ id }) => id)).toEqual([
      'art-garden',
      'seine-riverside',
    ])
    expect(Object.keys(PARIS_THEME.content?.decorations ?? {})).toHaveLength(11)
    expect(PARIS_THEME.missions.definitions).toHaveLength(4)
    expect(PARIS_THEME.world.mapGrid).toMatchObject({ width: 72, height: 54 })
    const grid = new MapGrid(PARIS_THEME.world.mapGrid)
    expect(grid.countBuildableCells()).toBeGreaterThan(2_100)
    expect(grid.isBuildable({ x: 35, y: 35 })).toBe(true)
    expect(grid.getTerrain({ x: 16, y: 25 })).toBe('protected')
    expect(grid.getTerrain({ x: 65, y: 24 })).toBe('protected')
    expect(grid.worldToGrid({ x: 52, z: 26 })).toEqual({ x: 62, y: 40 })
    expect(grid.getTerrain({ x: 55, y: 40 })).toBe('protected')
    expect(grid.getTerrain({ x: 68, y: 40 })).toBe('protected')
    expect(grid.getTerrain({ x: 54, y: 40 })).toBe('buildable')
    expect(grid.getTerrain({ x: 69, y: 40 })).toBe('buildable')
    expect(grid.getTerrain({ x: 55, y: 33 })).toBe('buildable')
    expect(PARIS_THEME.scene.landmarks.map(({ id }) => id)).toContain('arc-de-triomphe')
  })

  it('正式世界工厂创建全部稳定场景 id，且船只与凯旋门车流随时间移动', () => {
    const runtime = PARIS_THEME.createWorld(PARIS_THEME.world)
    const runtimeIds = new Set<string>()
    runtime.root.traverse((object) => {
      if (typeof object.userData.sceneElementId === 'string')
        runtimeIds.add(object.userData.sceneElementId)
    })
    for (const item of [...PARIS_THEME.scene.landmarks, ...PARIS_THEME.scene.ambientElements])
      expect(runtimeIds.has(item.id), item.id).toBe(true)
    let boatGroup: typeof runtime.root | undefined
    runtime.root.traverse((object) => {
      if (object.userData.sceneElementId === 'seine-boats')
        boatGroup = object as typeof runtime.root
    })
    const firstBoat = boatGroup?.children[0]
    const initialX = firstBoat?.position.x
    let trafficGroup: typeof runtime.root | undefined
    runtime.root.traverse((object) => {
      if (object.userData.sceneElementId === 'paris-road-traffic')
        trafficGroup = object as typeof runtime.root
    })
    const arcCar = trafficGroup?.children.find(
      ({ rotation }) => Math.abs(rotation.y - Math.PI / 2) < 0.01,
    )
    const initialCarZ = arcCar?.position.z
    runtime.update(12)
    expect(firstBoat?.position.x).not.toBe(initialX)
    expect(arcCar?.position.z).not.toBe(initialCarZ)
    runtime.dispose()
  })

  it('埃菲尔铁塔具有高挑收束轮廓，凯旋门保留可通车中央拱道', () => {
    const runtime = PARIS_THEME.createWorld(PARIS_THEME.world)
    runtime.root.updateMatrixWorld(true)
    let eiffel: THREE.Object3D | undefined
    let arc: THREE.Object3D | undefined
    runtime.root.traverse((object) => {
      if (object.userData.sceneElementId === 'eiffel-tower-silhouette') eiffel = object
      if (object.userData.sceneElementId === 'arc-de-triomphe') arc = object
    })
    expect(eiffel).toBeDefined()
    expect(arc).toBeDefined()
    const eiffelSize = new THREE.Box3().setFromObject(eiffel!).getSize(new THREE.Vector3())
    const arcSize = new THREE.Box3().setFromObject(arc!).getSize(new THREE.Vector3())
    expect(eiffelSize.y).toBeGreaterThan(35)
    expect(eiffelSize.x).toBeGreaterThan(10)
    expect(arcSize.x).toBeGreaterThan(16)
    expect(arcSize.y).toBeGreaterThan(15)
    runtime.dispose()
  })

  it('卢浮宫侧翼以实例化窗列和不透明屋顶细节保持建筑层次', () => {
    const runtime = PARIS_THEME.createWorld(PARIS_THEME.world)
    const details = new Map<string, THREE.InstancedMesh>()
    runtime.root.traverse((object) => {
      if (object instanceof THREE.InstancedMesh && object.name.startsWith('Louvre '))
        details.set(object.name, object)
    })

    for (const name of [
      'Louvre gallery window surrounds',
      'Louvre gallery window panes',
      'Louvre zinc roof dormers',
      'Louvre dormer roof caps',
      'Louvre roof chimneys',
    ])
      expect(details.get(name), name).toBeDefined()

    expect(details.get('Louvre gallery window surrounds')?.count).toBeGreaterThan(12)
    expect(details.get('Louvre zinc roof dormers')?.count).toBeGreaterThan(10)
    for (const detail of details.values()) {
      const material = detail.material as THREE.MeshStandardMaterial
      expect(material.transparent).not.toBe(true)
    }
    runtime.dispose()
  })

  it('塞纳河保持蓝色可见、游船造型有变化，凯旋门环岛避免共面闪烁', () => {
    const runtime = PARIS_THEME.createWorld(PARIS_THEME.world)
    let river: THREE.Mesh | undefined
    let boats: THREE.Group | undefined
    let avenues: THREE.Group | undefined
    let louvre: THREE.Group | undefined
    runtime.root.traverse((object) => {
      if (object.userData.sceneElementId === 'seine-river') river = object as THREE.Mesh
      if (object.userData.sceneElementId === 'seine-boats') boats = object as THREE.Group
      if (object.userData.sceneElementId === 'paris-city-avenues') avenues = object as THREE.Group
      if (object.userData.sceneElementId === 'louvre-palace') louvre = object as THREE.Group
    })

    expect(river?.position.y).toBeGreaterThan(PARIS_THEME.world.environment.groundSurfaceY)
    const riverColor = (river?.material as THREE.MeshPhysicalMaterial).color
    expect(riverColor.b).toBeGreaterThan(riverColor.g)
    expect(boats?.children).toHaveLength(6)
    expect(new Set(boats?.children.map(({ children }) => children.length)).size).toBeGreaterThan(1)
    expect(louvre?.position.x).toBe(-50)

    const roundabout = avenues?.children.find(
      (object) => object instanceof THREE.Mesh && object.geometry instanceof THREE.RingGeometry,
    )
    const island = avenues?.children.find(
      (object) => object instanceof THREE.Mesh && object.geometry instanceof THREE.CircleGeometry,
    )
    expect(roundabout?.position.y).toBeGreaterThan(island?.position.y ?? Infinity)
    expect((roundabout as THREE.Mesh | undefined)?.material).toMatchObject({
      polygonOffset: true,
    })
    runtime.dispose()
  })
})
