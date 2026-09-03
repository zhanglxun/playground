import { describe, expect, it } from 'vitest'
import * as THREE from 'three'

import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { getFacilityEntranceCoordinate } from '../../domain/facilities/Facility'
import { MISSION_METRICS } from '../../domain/missions/TutorialMissionSystem'
import { MapGrid } from '../../domain/world/MapGrid'
import { ThemeRegistry } from '../ThemeRegistry'
import { createInitialParkSnapshot } from '../createInitialParkSnapshot'
import { validateThemePack } from '../validateThemePack'
import { EGYPT_SCENE_ELEMENT_IDS, EGYPT_TERRAIN, EGYPT_THEME } from './egyptTheme'

describe('EGYPT_THEME', () => {
  it('可作为独立 ThemePack 校验、注册和确定性初始化', () => {
    expect(() => validateThemePack(EGYPT_THEME)).not.toThrow()
    const registry = new ThemeRegistry([EGYPT_THEME])
    expect(registry.get('egypt')).toBe(EGYPT_THEME)
    expect(createInitialParkSnapshot(EGYPT_THEME)).toEqual(createInitialParkSnapshot(EGYPT_THEME))
  })

  it('复用共享经营规则并提供埃及设施展示覆盖', () => {
    expect(EGYPT_THEME.facilities.sharedFacilityIds).toEqual(Object.keys(FACILITY_DEFINITIONS))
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
    expect(Object.keys(EGYPT_THEME.content?.decorations ?? {})).toHaveLength(10)
    expect(EGYPT_THEME.content?.facilitySkins).toHaveProperty('desert-observation-tower')
    expect(EGYPT_THEME.content?.facilitySkins).toHaveProperty('market-carousel')
    for (const zone of EGYPT_THEME.content?.zonePacks ?? []) {
      expect(zone.scope).toBe('egypt')
      expect(zone.zoneDetection).toEqual({ minCount: 4, adjacency: 8 })
    }
  })
})
