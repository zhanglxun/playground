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
import { GUANGZHOU_SCENE_ELEMENT_IDS, GUANGZHOU_TERRAIN, GUANGZHOU_THEME } from './guangzhouTheme'

describe('GUANGZHOU_THEME', () => {
  it('可作为独立 ThemePack 校验、注册和确定性初始化', () => {
    expect(() => validateThemePack(GUANGZHOU_THEME)).not.toThrow()
    const registry = new ThemeRegistry([GUANGZHOU_THEME])
    expect(registry.get('guangzhou')).toBe(GUANGZHOU_THEME)
    expect(createInitialParkSnapshot(GUANGZHOU_THEME)).toEqual(
      createInitialParkSnapshot(GUANGZHOU_THEME),
    )
  })

  it('复用共享经营规则并提供广州设施展示覆盖', () => {
    expect(GUANGZHOU_THEME.facilities.sharedFacilityIds).toEqual([
      ...Object.keys(FACILITY_DEFINITIONS),
      ...CARNIVAL_FACILITY_IDS,
    ])
    expect(GUANGZHOU_THEME.facilities.themeSpecificFacilityIds).toEqual([])
    expect(GUANGZHOU_THEME.facilities.definitions.carousel).toMatchObject({
      buildCost: FACILITY_DEFINITIONS.carousel.buildCost,
      capacity: FACILITY_DEFINITIONS.carousel.capacity,
      name: '岭南花车旋转木马',
    })
    expect(GUANGZHOU_THEME.facilities.definitions['ferris-wheel']?.name).toBe('珠江观景摩天轮')
  })

  it('将珠江、北岸背景和广州塔保护区映射为不可建造地形', () => {
    const grid = new MapGrid(GUANGZHOU_THEME.world.mapGrid)
    expect(
      GUANGZHOU_TERRAIN.northBank.every((cell) => grid.getTerrain(cell) === 'background'),
    ).toBe(true)
    expect(GUANGZHOU_TERRAIN.pearlRiver.every((cell) => grid.getTerrain(cell) === 'water')).toBe(
      true,
    )
    expect(
      GUANGZHOU_TERRAIN.cantonTowerZone.every(
        (cell) => grid.getTerrain(cell) === 'protected' && !grid.isBuildable(cell),
      ),
    ).toBe(true)
    expect(grid.countBuildableCells()).toBeGreaterThan(1500)
  })

  it('在运行时登记广州塔、珠江、两岸、天际线、绿化、入口和交通', () => {
    const runtime = GUANGZHOU_THEME.createWorld(GUANGZHOU_THEME.world)
    const runtimeIds = new Set<string>()
    runtime.root.traverse((object) => {
      if (typeof object.userData.sceneElementId === 'string') {
        runtimeIds.add(object.userData.sceneElementId)
      }
    })
    expect(GUANGZHOU_SCENE_ELEMENT_IDS.every((id) => runtimeIds.has(id))).toBe(true)
    expect(() => runtime.update(10)).not.toThrow()
    expect(() => runtime.dispose()).not.toThrow()
  })

  it('提供动态龙舟帆船、四类岭南植物、步道路灯和小蛮腰网格塔身', () => {
    const runtime = GUANGZHOU_THEME.createWorld(GUANGZHOU_THEME.world)
    const findSceneElement = (id: string): THREE.Object3D | undefined => {
      let match: THREE.Object3D | undefined
      runtime.root.traverse((object) => {
        if (object.userData.sceneElementId === id) match = object
      })
      return match
    }

    const watercraft = findSceneElement('pearl-river-watercraft')
    expect(watercraft?.children.map(({ userData }) => userData.watercraftKind)).toEqual([
      'dragon-boat',
      'dragon-boat',
      'sailboat',
      'sailboat',
    ])
    const firstBoatX = watercraft?.children[0]?.position.x
    runtime.update(8)
    expect(watercraft?.children[0]?.position.x).not.toBe(firstBoatX)

    const vegetation = findSceneElement('lingnan-vegetation')
    expect(
      new Set(vegetation?.children.map(({ userData }) => userData.plantKind).filter(Boolean)),
    ).toEqual(new Set(['banyan', 'kapok', 'palm', 'bamboo']))
    expect(findSceneElement('guangzhou-riverside-lighting')).toBeDefined()
    const tower = findSceneElement('canton-tower')
    expect(tower?.children.filter((child) => child instanceof THREE.InstancedMesh)).toHaveLength(2)
    expect(
      tower?.children.some(
        (child) => child instanceof THREE.Mesh && child.geometry instanceof THREE.TorusGeometry,
      ),
    ).toBe(true)
    runtime.dispose()
  })

  it('用实例化低多边形建筑为珠江新城提供分层天际线与少量暖色窗带', () => {
    const runtime = GUANGZHOU_THEME.createWorld(GUANGZHOU_THEME.world)
    let skyline: THREE.Object3D | undefined
    runtime.root.traverse((object) => {
      if (object.userData.sceneElementId === 'zhujiang-new-town-skyline') skyline = object
    })
    const batches = skyline?.children.filter(
      (child): child is THREE.InstancedMesh => child instanceof THREE.InstancedMesh,
    )
    const totalFacadeInstances =
      batches
        ?.filter((batch) => String(batch.userData.skylineFeature).startsWith('facades-'))
        .reduce((total, batch) => total + batch.count, 0) ?? 0
    expect(totalFacadeInstances).toBe(55)
    expect(batches?.some((batch) => batch.userData.skylineFeature === 'setbacks')).toBe(true)
    expect(batches?.some((batch) => batch.userData.skylineFeature === 'roof-crowns')).toBe(true)
    expect(
      batches?.filter((batch) => String(batch.userData.skylineFeature).includes('window-bands'))
        .length,
    ).toBe(2)
    expect(
      batches?.every((batch) => {
        const batchMaterials = Array.isArray(batch.material) ? batch.material : [batch.material]
        return batchMaterials.every((material) => material.transparent === false)
      }),
    ).toBe(true)
    runtime.dispose()
  })

  it('用连续入口道路连接不可拆移的预置岭南花车并保留建设留白', () => {
    const snapshot = createInitialParkSnapshot(GUANGZHOU_THEME)
    const starter = snapshot.facilities[0]
    expect(starter).toMatchObject({ id: 'guangzhou-starter-carousel', definitionId: 'carousel' })
    const entrance = getFacilityEntranceCoordinate(
      starter!,
      GUANGZHOU_THEME.facilities.definitions.carousel!,
    )
    expect(entrance).toEqual({ x: 22, y: 39 })
    expect(snapshot.roads.map(({ coordinate }) => coordinate)).toContainEqual(entrance)
    expect(GUANGZHOU_THEME.initialState.facilities[0]).toMatchObject({
      movable: false,
      demolishable: false,
    })
    expect(GUANGZHOU_THEME.initialState.minimumBuildableRatio).toBeGreaterThanOrEqual(0.6)
  })

  it('任务从预置花车体验引导到自由建造，并提供广州主题事件', () => {
    expect(GUANGZHOU_THEME.missions.definitions).toHaveLength(3)
    expect(GUANGZHOU_THEME.missions.definitions[1]?.objectives).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ metric: MISSION_METRICS.facilityConnected('carousel') }),
        expect.objectContaining({ metric: MISSION_METRICS.facilityUsed('carousel') }),
      ]),
    )
    expect(GUANGZHOU_THEME.missions.definitions[2]?.reward.unlockFreeBuild).toBe(true)
    expect(GUANGZHOU_THEME.events['rain-shower'].name).toBe('珠江骤雨')
    expect(GUANGZHOU_THEME.events['visitor-surge'].name).toBe('花城游客潮')
  })
})

describe('Guangzhou signature zones', () => {
  it('注册岭南水乡区与醒狮童趣区内容包并通过完整主题校验', () => {
    expect(() => validateThemePack(GUANGZHOU_THEME)).not.toThrow()
    expect(GUANGZHOU_THEME.content?.zonePacks.map(({ id }) => id)).toEqual([
      'lingnan-water-town',
      'lion-dance-playground',
    ])
    expect(Object.keys(GUANGZHOU_THEME.content?.decorations ?? {})).toHaveLength(12)
    expect(GUANGZHOU_THEME.content?.facilitySkins).toHaveProperty('water-town-ice-cream-kiosk')
    expect(GUANGZHOU_THEME.content?.facilitySkins).toHaveProperty('lion-dance-carousel')
    for (const zone of GUANGZHOU_THEME.content?.zonePacks ?? []) {
      expect(zone.scope).toBe('guangzhou')
      expect(zone.zoneDetection).toEqual({ minCount: 4, adjacency: 8 })
    }
  })
})
