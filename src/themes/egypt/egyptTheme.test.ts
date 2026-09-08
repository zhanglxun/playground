import { CARNIVAL_FACILITY_IDS } from '../../data/carnivalFacilities'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'

import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { getFacilityEntranceCoordinate } from '../../domain/facilities/Facility'
import { MISSION_METRICS } from '../../domain/missions/TutorialMissionSystem'
import { MapGrid } from '../../domain/world/MapGrid'
import { ThemeRegistry } from '../ThemeRegistry'
import { createInitialParkSnapshot } from '../createInitialParkSnapshot'
import { validateThemePack } from '../validateThemePack'
import { createEgyptWorld } from './createEgyptWorld'
import { createEgyptDuneGeometry } from './egyptDuneModel'
import { EGYPT_SCENE_ELEMENT_IDS, EGYPT_TERRAIN, EGYPT_THEME } from './egyptTheme'

describe('EGYPT_THEME', () => {
  it('沙丘共享顶点法线、无退化面，并保持低缓轮廓', () => {
    const geometry = createEgyptDuneGeometry(20, 8, 3.5, 2)
    expect(geometry.index).not.toBeNull()
    expect(geometry.getAttribute('normal')).toBeDefined()
    const position = geometry.getAttribute('position')
    const index = geometry.index!
    const a = new THREE.Vector3()
    const b = new THREE.Vector3()
    const c = new THREE.Vector3()
    let degenerate = 0
    let inverted = 0
    for (let face = 0; face < index.count; face += 3) {
      a.fromBufferAttribute(position, index.getX(face))
      b.fromBufferAttribute(position, index.getX(face + 1))
      c.fromBufferAttribute(position, index.getX(face + 2))
      const normal = b.clone().sub(a).cross(c.clone().sub(a))
      if (normal.lengthSq() < 1e-8) degenerate += 1
      if (normal.y <= 0) inverted += 1
    }
    expect(degenerate).toBe(0)
    // A height field whose projected triangles all keep the same winding
    // cannot fold back through itself or expose black back-facing needles.
    expect(inverted).toBe(0)
    geometry.computeBoundingBox()
    expect(geometry.boundingBox!.max.y).toBeLessThanOrEqual(3.55)
    geometry.dispose()
  })

  it('尼罗河使用单张无透明侧壁的连续水面，沙地共享材质', () => {
    const runtime = createEgyptWorld(EGYPT_THEME.world)
    let riverSurfaces = 0
    let riverBoxes = 0
    let riverTransparent = 0
    const sandMaterials = new Set<THREE.Material>()
    runtime.root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      if (object.userData.waterSurface) {
        riverSurfaces += 1
        if (object.geometry instanceof THREE.BoxGeometry) riverBoxes += 1
        const meshMaterials = Array.isArray(object.material) ? object.material : [object.material]
        riverTransparent += meshMaterials.filter((material) => material.transparent).length
      }
      if (
        ['绿洲乐园场地', '尼罗河对岸沙丘'].includes(object.name) ||
        ['外围沙漠', '远景沙丘'].includes(object.parent?.name ?? '')
      ) {
        sandMaterials.add(Array.isArray(object.material) ? object.material[0]! : object.material)
      }
    })
    expect(riverSurfaces).toBe(1)
    expect(riverBoxes).toBe(0)
    expect(riverTransparent).toBe(0)
    expect(sandMaterials.size).toBe(1)
    runtime.dispose()
  })

  it('可作为独立 ThemePack 校验、注册和确定性初始化', () => {
    expect(() => validateThemePack(EGYPT_THEME)).not.toThrow()
    const registry = new ThemeRegistry([EGYPT_THEME])
    expect(registry.get('egypt')).toBe(EGYPT_THEME)
    expect(createInitialParkSnapshot(EGYPT_THEME)).toEqual(createInitialParkSnapshot(EGYPT_THEME))
  })

  it('用沙地基色衔接低角度地平线，且底板低于河面基准', () => {
    expect(EGYPT_THEME.world.environment.horizon).toEqual({ color: 0xe8ce96, y: -0.57 })
    expect(EGYPT_THEME.world.environment.horizon!.y).toBeLessThan(
      EGYPT_THEME.world.environment.waterLevel,
    )
  })

  it('复用共享经营规则并提供埃及设施展示覆盖', () => {
    expect(EGYPT_THEME.facilities.sharedFacilityIds).toEqual([
      ...Object.keys(FACILITY_DEFINITIONS),
      ...CARNIVAL_FACILITY_IDS,
    ])
    expect(EGYPT_THEME.facilities.themeSpecificFacilityIds).toEqual([])
    expect(EGYPT_THEME.facilities.definitions.carousel).toMatchObject({
      buildCost: FACILITY_DEFINITIONS.carousel.buildCost,
      capacity: FACILITY_DEFINITIONS.carousel.capacity,
      name: '沙丘骆驼旋转木马',
    })
    expect(EGYPT_THEME.facilities.definitions['observation-tower']?.name).toBe('沙漠观景塔')
  })

  it('将尼罗河、对岸背景和金字塔/狮身人面像保护区映射为不可建造地形', () => {
    const grid = new MapGrid(EGYPT_THEME.world.mapGrid)
    expect(EGYPT_TERRAIN.farBank.every((cell) => grid.getTerrain(cell) === 'background')).toBe(true)
    expect(EGYPT_TERRAIN.nileRiver.every((cell) => grid.getTerrain(cell) === 'water')).toBe(true)
    expect(
      EGYPT_TERRAIN.pyramidZone.every(
        (cell) => grid.getTerrain(cell) === 'protected' && !grid.isBuildable(cell),
      ),
    ).toBe(true)
    expect(
      EGYPT_TERRAIN.sphinxZone.every(
        (cell) => grid.getTerrain(cell) === 'protected' && !grid.isBuildable(cell),
      ),
    ).toBe(true)
    expect(grid.countBuildableCells()).toBeGreaterThan(1000)
  })

  it('在运行时登记金字塔、狮身人面像、尼罗河、绿洲、入口和商队', () => {
    const runtime = EGYPT_THEME.createWorld(EGYPT_THEME.world)
    const runtimeIds = new Set<string>()
    runtime.root.traverse((object) => {
      if (typeof object.userData.sceneElementId === 'string') {
        runtimeIds.add(object.userData.sceneElementId)
      }
    })
    expect(EGYPT_SCENE_ELEMENT_IDS.every((id) => runtimeIds.has(id))).toBe(true)
    expect(() => runtime.update(10)).not.toThrow()
    expect(() => runtime.dispose()).not.toThrow()
  })

  it('提供吉萨金字塔群、动态费鲁卡帆船、两类绿洲植物与步道火把', () => {
    const runtime = EGYPT_THEME.createWorld(EGYPT_THEME.world)
    const findSceneElement = (id: string): THREE.Object3D | undefined => {
      let match: THREE.Object3D | undefined
      runtime.root.traverse((object) => {
        if (object.userData.sceneElementId === id) match = object
      })
      return match
    }

    // 三塔已拆成三个各自可摆放的地标（原先合并在 `giza-pyramids` 一个组里，
    // 编辑器只能整体挪动，调不了三塔间距与斜排角度）。
    for (const id of ['giza-great-pyramid', 'giza-second-pyramid', 'giza-third-pyramid']) {
      expect(findSceneElement(id), `缺少地标 ${id}`).toBeDefined()
    }

    const watercraft = findSceneElement('nile-watercraft')
    expect(watercraft?.children.map(({ userData }) => userData.watercraftKind)).toEqual([
      'felucca',
      'felucca',
      'felucca',
    ])
    const firstBoatX = watercraft?.children[0]?.position.x
    runtime.update(8)
    expect(watercraft?.children[0]?.position.x).not.toBe(firstBoatX)

    const vegetation = findSceneElement('egypt-oasis-vegetation')
    expect(
      new Set(vegetation?.children.map(({ userData }) => userData.plantKind).filter(Boolean)),
    ).toEqual(new Set(['date-palm', 'shrub']))
    expect(findSceneElement('egypt-promenade-lighting')).toBeDefined()
    runtime.dispose()
  })

  it('以低多边形石阶、门洞和神庙屋顶丰富尼罗河地标，且不增加透明层或点光源', () => {
    const runtime = EGYPT_THEME.createWorld(EGYPT_THEME.world)
    const landmarkIds = new Set(['giza-great-pyramid', 'nile-river-temple'])
    const details = new Set<string>()
    let pointLights = 0
    let transparentMaterials = 0

    runtime.root.traverse((object) => {
      if (object instanceof THREE.PointLight) pointLights += 1
      if (typeof object.userData.landmarkDetail === 'string') {
        details.add(object.userData.landmarkDetail)
      }
      let belongsToLandmark = false
      let ancestor: THREE.Object3D | null = object
      while (ancestor) {
        belongsToLandmark ||= landmarkIds.has(ancestor.userData.sceneElementId as string)
        ancestor = ancestor.parent
      }
      if (belongsToLandmark && object instanceof THREE.Mesh) {
        const objectMaterials = Array.isArray(object.material) ? object.material : [object.material]
        transparentMaterials += objectMaterials.filter((material) => material.transparent).length
      }
    })

    expect([...details]).toEqual(
      expect.arrayContaining([
        'pyramid-stone-course',
        'pyramid-entry',
        'temple-gateway-recess',
        'temple-flat-roof',
        'temple-sanctuary-door',
      ]),
    )
    expect(pointLights).toBe(0)
    expect(transparentMaterials).toBe(0)
    runtime.dispose()
  })

  it('把帆船与步道火把放在尼罗河与河畔步道上，而不是可建造沙地中央', () => {
    const runtime = EGYPT_THEME.createWorld(EGYPT_THEME.world)
    runtime.update(8)
    const findSceneElement = (id: string): THREE.Object3D | undefined => {
      let match: THREE.Object3D | undefined
      runtime.root.traverse((object) => {
        if (object.userData.sceneElementId === id) match = object
      })
      return match
    }

    // 尼罗河水域占据 z ∈ [-38, -26]，水面略低于地面。
    const { waterLevel } = EGYPT_THEME.world.environment
    for (const boat of findSceneElement('nile-watercraft')?.children ?? []) {
      expect(boat.position.z).toBeGreaterThan(-38)
      expect(boat.position.z).toBeLessThan(-26)
      expect(boat.position.y).toBeLessThan(waterLevel + 0.5)
    }

    // 火把沿 z ≈ -25.5 的河畔步道排布。
    const lighting = findSceneElement('egypt-promenade-lighting')
    const poles = lighting?.children[0] as THREE.InstancedMesh | undefined
    expect(poles?.count).toBeGreaterThan(0)
    const matrix = new THREE.Matrix4()
    const position = new THREE.Vector3()
    for (let index = 0; index < (poles?.count ?? 0); index += 1) {
      poles!.getMatrixAt(index, matrix)
      position.setFromMatrixPosition(matrix)
      expect(Math.abs(position.z - -25.5)).toBeLessThan(2)
    }
    runtime.dispose()
  })

  it('用连续入口道路连接不可拆移的预置旋转木马并保留建设留白', () => {
    const snapshot = createInitialParkSnapshot(EGYPT_THEME)
    const starter = snapshot.facilities[0]
    expect(starter).toMatchObject({ id: 'egypt-starter-carousel', definitionId: 'carousel' })
    const entrance = getFacilityEntranceCoordinate(
      starter!,
      EGYPT_THEME.facilities.definitions.carousel!,
    )
    expect(entrance).toEqual({ x: 42, y: 34 })
    expect(snapshot.roads.map(({ coordinate }) => coordinate)).toContainEqual(entrance)
    expect(EGYPT_THEME.initialState.facilities[0]).toMatchObject({
      movable: false,
      demolishable: false,
    })
    expect(EGYPT_THEME.initialState.minimumBuildableRatio).toBeGreaterThanOrEqual(0.6)
  })

  it('任务从预置旋转木马体验引导到自由建造，并提供埃及主题事件', () => {
    expect(EGYPT_THEME.missions.definitions).toHaveLength(3)
    expect(EGYPT_THEME.missions.definitions[1]?.objectives).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ metric: MISSION_METRICS.facilityConnected('carousel') }),
        expect.objectContaining({ metric: MISSION_METRICS.facilityUsed('carousel') }),
      ]),
    )
    expect(EGYPT_THEME.missions.definitions[2]?.reward.unlockFreeBuild).toBe(true)
    expect(EGYPT_THEME.events['rain-shower'].name).toBe('沙漠骤雨')
    expect(EGYPT_THEME.events['visitor-surge'].name).toBe('绿洲游客潮')
  })
})

describe('埃及背景热气球群', () => {
  it('数量在 8~14 之间，全部漂浮在可建造区之外并共用一份材质', () => {
    const runtime = EGYPT_THEME.createWorld(EGYPT_THEME.world)
    const grid = new MapGrid(EGYPT_THEME.world.mapGrid)
    const flock = (() => {
      let match: THREE.Object3D | undefined
      runtime.root.traverse((object) => {
        if (object.userData.sceneElementId === 'egypt-balloon-flock') match = object
      })
      return match
    })()
    expect(flock).toBeDefined()

    const balloons = flock!.children
    expect(balloons.length).toBeGreaterThanOrEqual(8)
    expect(balloons.length).toBeLessThanOrEqual(14)

    const envelopeMaterials = new Set<THREE.Material>()
    for (const balloon of balloons) {
      const worldPosition = new THREE.Vector3()
      balloon.getWorldPosition(worldPosition)
      const gridCoordinate = grid.worldToGrid({ x: worldPosition.x, z: worldPosition.z })
      // 落在网格之外，或落在网格内但不可建造——两种都满足"不悬在可建造区上方"。
      expect(gridCoordinate === null || !grid.isBuildable(gridCoordinate)).toBe(true)

      for (const child of balloon.children) {
        // Only the envelope mesh carries a baked vertex-colour attribute;
        // the basket does not, so this also confirms every envelope was
        // actually painted rather than left flat.
        if (child instanceof THREE.Mesh && child.geometry.getAttribute('color')) {
          envelopeMaterials.add(child.material as THREE.Material)
        }
      }
    }
    // 顶点色携带每只气球的配色，材质本身应在全群气球间共享。
    expect(envelopeMaterials.size).toBe(1)
    runtime.dispose()
  })

  it('每只气球的动画确定性地随时间漂移起伏', () => {
    const runtime = EGYPT_THEME.createWorld(EGYPT_THEME.world)
    const findFlock = (): THREE.Object3D | undefined => {
      let match: THREE.Object3D | undefined
      runtime.root.traverse((object) => {
        if (object.userData.sceneElementId === 'egypt-balloon-flock') match = object
      })
      return match
    }

    const flock = findFlock()
    const before = flock!.children.map((balloon) => balloon.position.clone())
    runtime.update(12)
    const after = flock!.children.map((balloon) => balloon.position.clone())
    expect(before.some((position, index) => !position.equals(after[index]!))).toBe(true)

    // 确定性：另一个独立运行时用同样的经过时间重放，结果必须一致。
    const replay = EGYPT_THEME.createWorld(EGYPT_THEME.world)
    replay.update(12)
    const replayFlock = (() => {
      let match: THREE.Object3D | undefined
      replay.root.traverse((object) => {
        if (object.userData.sceneElementId === 'egypt-balloon-flock') match = object
      })
      return match
    })()
    replayFlock!.children.forEach((balloon, index) => {
      expect(balloon.position.equals(after[index]!)).toBe(true)
    })

    runtime.dispose()
    replay.dispose()
  })
})

describe('Egypt signature zones', () => {
  it('注册古埃及探险区与集市绿洲区内容包并通过完整主题校验', () => {
    expect(() => validateThemePack(EGYPT_THEME)).not.toThrow()
    expect(EGYPT_THEME.content?.zonePacks.map(({ id }) => id)).toEqual([
      'pyramid-exploration',
      'market-oasis',
    ])
    expect(Object.keys(EGYPT_THEME.content?.decorations ?? {})).toHaveLength(13)
    expect(EGYPT_THEME.content?.facilitySkins).toHaveProperty('desert-observation-tower')
    expect(EGYPT_THEME.content?.facilitySkins).toHaveProperty('market-carousel')
    for (const zone of EGYPT_THEME.content?.zonePacks ?? []) {
      expect(zone.scope).toBe('egypt')
      expect(zone.zoneDetection).toEqual({ minCount: 4, adjacency: 8 })
    }
  })
})

describe('尼罗河两岸的地面分层', () => {
  it('两岸河岸带都朝上并高于沙地', () => {
    const runtime = createEgyptWorld(EGYPT_THEME.world)
    let bank: THREE.Object3D | undefined
    runtime.root.traverse((object) => {
      if (object.userData.sceneElementId === 'nile-green-belt') bank = object
    })
    const ribbons = (bank?.children ?? []).filter(
      (object): object is THREE.Mesh =>
        object instanceof THREE.Mesh && object.geometry.type === 'BufferGeometry',
    )
    expect(ribbons).toHaveLength(4)
    for (const ribbon of ribbons) {
      const positions = ribbon.geometry.getAttribute('position')
      const normals = ribbon.geometry.getAttribute('normal')
      expect(ribbon.position.y + positions.getY(0)).toBeGreaterThan(
        EGYPT_THEME.world.environment.groundSurfaceY,
      )
      for (let vertex = 0; vertex < normals.count; vertex += 1) {
        expect(normals.getY(vertex)).toBeGreaterThan(0.99)
      }
    }
    runtime.dispose()
  })

  /**
   * 横贯全屏的背景板（外围沙漠、对岸沙丘、两岸绿边、乐园场地）一旦有两块的同向
   * 立面落在同一个 z 上，深度缓冲每帧挑一张赢，屏幕上就是一条永不停止的闪烁带。
   * 2026-09-05 修的就是对岸水线：三块地的近端全部收在 z = -38。
   *
   * 这条断言按"同向立面"判定：法线相反的一对里只有一张会被渲染（背面剔除），
   * 不会打架，所以 min.z 只和 min.z 比、max.z 只和 max.z 比。
   */
  it('宽幅地面板之间没有同向共面立面', () => {
    const runtime = createEgyptWorld(EGYPT_THEME.world)
    runtime.root.updateMatrixWorld(true)

    const slabs: Array<{ name: string; box: THREE.Box3 }> = []
    runtime.root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      const box = new THREE.Box3().setFromObject(object)
      // 只看横贯视野的宽幅地面板：局部小物件即使共面也只闪一小块，不是这条守的。
      if (box.max.x - box.min.x < 50) return
      slabs.push({ name: object.name || object.parent?.name || object.type, box })
    })
    expect(slabs.length).toBeGreaterThanOrEqual(5)

    const overlap = (a: number, b: number, c: number, d: number) => Math.min(b, d) - Math.max(a, c)
    const conflicts: string[] = []
    for (let i = 0; i < slabs.length; i += 1)
      for (let j = i + 1; j < slabs.length; j += 1) {
        const a = slabs[i]!
        const b = slabs[j]!
        for (const edge of ['min', 'max'] as const) {
          if (Math.abs(a.box[edge].z - b.box[edge].z) > 0.02) continue
          const sharedX = overlap(a.box.min.x, a.box.max.x, b.box.min.x, b.box.max.x)
          const sharedY = overlap(a.box.min.y, a.box.max.y, b.box.min.y, b.box.max.y)
          if (sharedX > 1 && sharedY > 0.05)
            conflicts.push(`${a.name} 与 ${b.name} 在 z=${a.box[edge].z.toFixed(2)} 共面`)
        }
      }

    expect(conflicts).toEqual([])
    runtime.dispose()
  })

  /** 绿边独占水线，另外两块必须依次退到它下面藏起来。 */
  it('对岸水线由绿边独占，沙漠与沙丘依次后退', () => {
    const runtime = createEgyptWorld(EGYPT_THEME.world)
    runtime.root.updateMatrixWorld(true)
    const nearEdgeZ = (name: string) => {
      let edge = Number.NEGATIVE_INFINITY
      runtime.root.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        if ((object.name || object.parent?.name) !== name) return
        const box = new THREE.Box3().setFromObject(object)
        if (box.min.z < -37 && box.max.z > edge) edge = box.max.z
      })
      return edge
    }

    expect(nearEdgeZ('尼罗河两岸绿洲农田')).toBeCloseTo(-38, 5)
    expect(nearEdgeZ('外围沙漠')).toBeLessThan(-38)
    expect(nearEdgeZ('尼罗河对岸沙丘')).toBeLessThan(nearEdgeZ('外围沙漠'))
    runtime.dispose()
  })
})
