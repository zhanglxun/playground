import { CARNIVAL_FACILITY_IDS } from '../../data/carnivalFacilities'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { MapGrid } from '../../domain/world/MapGrid'
import { ThemeRegistry } from '../ThemeRegistry'
import { createInitialParkSnapshot } from '../createInitialParkSnapshot'
import { validateThemePack } from '../validateThemePack'
import { NEW_ZEALAND_SCENE_ELEMENT_IDS, NEW_ZEALAND_THEME } from './newZealandTheme'
import {
  AORAKI_RANGE,
  BRIDGE_CORRIDOR,
  GLOWWORM_GROTTO,
  HILL_FIELDS,
  NEW_ZEALAND_TERRAIN,
  isCoastalFringe,
  isNorthIslandLand,
  isSouthIslandLand,
  rectCenter,
} from './newZealandTerrain'

describe('NEW_ZEALAND_THEME', () => {
  it('可作为独立 ThemePack 校验、注册和确定性初始化', () => {
    expect(() => validateThemePack(NEW_ZEALAND_THEME)).not.toThrow()
    const registry = new ThemeRegistry([NEW_ZEALAND_THEME])
    expect(registry.get('new-zealand')).toBe(NEW_ZEALAND_THEME)
    expect(createInitialParkSnapshot(NEW_ZEALAND_THEME)).toEqual(
      createInitialParkSnapshot(NEW_ZEALAND_THEME),
    )
  })

  it('声明围栏激活的牛羊、洞窟萤火虫和生态季节，不声明探索点（无交互入口，见 M9 §11 R-1）', () => {
    const extensions = NEW_ZEALAND_THEME.extensions ?? []
    expect(extensions.filter(({ kind }) => kind === 'animal-population')).toHaveLength(3)
    expect(extensions.filter(({ kind }) => kind === 'environmental-modifier')).toHaveLength(1)
    // No 'exploration-site' extensions: removed per M9 §11 R-1 (dead task,
    // no discovery interaction entry point). The extension array's inferred
    // type no longer includes that kind at all, so there is nothing left to
    // assert here beyond the type check itself.
    expect(extensions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          speciesId: 'merino-sheep',
          habitatDecorationId: 'paddock-fence',
        }),
        expect.objectContaining({
          speciesId: 'dairy-cow',
          habitatDecorationId: 'paddock-fence',
        }),
      ]),
    )
  })

  it('复用共享经营规则并提供新西兰设施展示覆盖', () => {
    expect(NEW_ZEALAND_THEME.facilities.sharedFacilityIds).toEqual([
      ...Object.keys(FACILITY_DEFINITIONS),
      ...CARNIVAL_FACILITY_IDS,
    ])
    expect(NEW_ZEALAND_THEME.facilities.themeSpecificFacilityIds).toEqual([])
    expect(NEW_ZEALAND_THEME.facilities.definitions.carousel).toMatchObject({
      buildCost: FACILITY_DEFINITIONS.carousel.buildCost,
      capacity: FACILITY_DEFINITIONS.carousel.capacity,
      name: '羊毛卷旋转木马',
    })
    expect(NEW_ZEALAND_THEME.facilities.definitions['observation-tower']?.name).toBe('风车观景塔')
  })

  it('把雪山、洞窟、地热池映射为保护地形，湖泊峡湾映射为水域', () => {
    const grid = new MapGrid(NEW_ZEALAND_THEME.world.mapGrid)
    for (const cells of [
      NEW_ZEALAND_TERRAIN.aorakiRange,
      NEW_ZEALAND_TERRAIN.glowwormGrotto,
      NEW_ZEALAND_TERRAIN.rotoruaPools,
    ]) {
      expect(cells.length).toBeGreaterThan(0)
      expect(
        cells.every((cell) => grid.getTerrain(cell) === 'protected' && !grid.isBuildable(cell)),
      ).toBe(true)
    }
    for (const cells of [NEW_ZEALAND_TERRAIN.lakeTekapo, NEW_ZEALAND_TERRAIN.milfordFiord]) {
      expect(cells.length).toBeGreaterThan(0)
      expect(cells.every((cell) => grid.getTerrain(cell) === 'water')).toBe(true)
    }
    // Comparable to the four shipped cities, split across two landmasses.
    expect(grid.countBuildableCells()).toBeGreaterThan(1200)
  })

  it('海岸线一圈不可建造，给背景植被留出落脚点', () => {
    const grid = new MapGrid(NEW_ZEALAND_THEME.world.mapGrid)
    let fringe = 0
    for (let y = 0; y < NEW_ZEALAND_THEME.world.mapGrid.height; y += 1) {
      for (let x = 0; x < NEW_ZEALAND_THEME.world.mapGrid.width; x += 1) {
        if (!isCoastalFringe(x, y)) continue
        fringe += 1
        expect(grid.isBuildable({ x, y })).toBe(false)
      }
    }
    expect(fringe).toBeGreaterThan(150)
  })

  it('跨海大桥走廊是唯一连通南北岛的陆地', () => {
    const grid = new MapGrid(NEW_ZEALAND_THEME.world.mapGrid)
    for (let y = BRIDGE_CORRIDOR.minY; y <= BRIDGE_CORRIDOR.maxY; y += 1) {
      for (let x = BRIDGE_CORRIDOR.minX; x <= BRIDGE_CORRIDOR.maxX; x += 1) {
        expect(grid.isBuildable({ x, y })).toBe(true)
      }
    }
    // The cells the corridor lands on must stay buildable too, or the player
    // could bridge the strait and still not reach the far shore.
    for (let x = BRIDGE_CORRIDOR.minX; x <= BRIDGE_CORRIDOR.maxX; x += 1) {
      expect(isNorthIslandLand(x, BRIDGE_CORRIDOR.minY - 1)).toBe(true)
      expect(grid.isBuildable({ x, y: BRIDGE_CORRIDOR.minY - 1 })).toBe(true)
      expect(isSouthIslandLand(x, BRIDGE_CORRIDOR.maxY + 1)).toBe(true)
      expect(grid.isBuildable({ x, y: BRIDGE_CORRIDOR.maxY + 1 })).toBe(true)
    }
  })

  it('初始道路和预置乐园全部落在南岛，北岛留给玩家自己去开', () => {
    for (const road of NEW_ZEALAND_THEME.initialState.roads) {
      expect(isSouthIslandLand(road.x, road.y)).toBe(true)
    }
    for (const facility of NEW_ZEALAND_THEME.initialState.facilities) {
      expect(isSouthIslandLand(facility.gridPosition.x, facility.gridPosition.y)).toBe(true)
    }
    for (const decoration of NEW_ZEALAND_THEME.initialState.decorations ?? []) {
      expect(isSouthIslandLand(decoration.gridPosition.x, decoration.gridPosition.y)).toBe(true)
    }
  })

  it('在运行时登记两岛、海峡、大桥、地标与背景元素', () => {
    const runtime = NEW_ZEALAND_THEME.createWorld(NEW_ZEALAND_THEME.world)
    const runtimeIds = new Set<string>()
    runtime.root.traverse((object) => {
      if (typeof object.userData.sceneElementId === 'string') {
        runtimeIds.add(object.userData.sceneElementId)
      }
    })
    const missing = NEW_ZEALAND_SCENE_ELEMENT_IDS.filter((id) => !runtimeIds.has(id))
    expect(missing).toEqual([])
    expect(() => runtime.update(10)).not.toThrow()
    expect(() => runtime.dispose()).not.toThrow()
  })

  it('将奥克兰远景合批为低多边形建筑层，并用不透明窗带维持夜间可读性', () => {
    const runtime = NEW_ZEALAND_THEME.createWorld(NEW_ZEALAND_THEME.world)
    let skyline: THREE.Object3D | undefined
    runtime.root.traverse((object) => {
      if (object.userData.sceneElementId === 'auckland-skyline') skyline = object
    })

    const layers: THREE.InstancedMesh[] = []
    let pointLights = 0
    let transparentMaterials = 0
    skyline?.traverse((object) => {
      if (
        object instanceof THREE.InstancedMesh &&
        typeof object.userData.skylineLayer === 'string'
      ) {
        layers.push(object)
      }
      if (object instanceof THREE.PointLight) pointLights += 1
      const material = object instanceof THREE.Mesh ? object.material : undefined
      for (const entry of Array.isArray(material) ? material : [material]) {
        if (entry?.transparent) transparentMaterials += 1
      }
    })

    expect(layers.map(({ userData }) => userData.skylineLayer)).toEqual(
      expect.arrayContaining([
        'far-buildings',
        'mid-buildings',
        'harbour-buildings',
        'roof-accents',
        'warm-window-bands',
      ]),
    )
    expect(
      layers.find(({ userData }) => userData.skylineLayer === 'warm-window-bands')?.count,
    ).toBeGreaterThan(40)
    expect(pointLights).toBe(0)
    expect(transparentMaterials).toBe(0)
    runtime.dispose()
  })

  it('注册季节材质，供季节色调控制器接管', () => {
    const runtime = NEW_ZEALAND_THEME.createWorld(NEW_ZEALAND_THEME.world)
    expect(runtime.seasonalMaterials?.length ?? 0).toBeGreaterThanOrEqual(4)
    runtime.dispose()
  })

  it('构建三维丘陵地形、海峡灯塔、冰川融水溪流、石墙野花草甸与海鸟流岚系统', () => {
    const runtime = NEW_ZEALAND_THEME.createWorld(NEW_ZEALAND_THEME.world)

    let lighthouse: THREE.Object3D | undefined
    let downs: THREE.Object3D | undefined
    let stream: THREE.Object3D | undefined
    let drystone: THREE.Object3D | undefined
    let seabirds: THREE.Object3D | undefined
    let atmosphere: THREE.Object3D | undefined

    runtime.root.traverse((obj) => {
      if (obj.userData.sceneElementId === 'cook-strait-lighthouse') lighthouse = obj
      if (obj.userData.sceneElementId === 'rolling-downs') downs = obj
      if (obj.userData.sceneElementId === 'glacial-meltwater-stream') stream = obj
      if (obj.userData.sceneElementId === 'pasture-drystone-walls') drystone = obj
      if (obj.userData.sceneElementId === 'coastal-seabirds-flock') seabirds = obj
      if (obj.userData.sceneElementId === 'canopy-valley-mist') atmosphere = obj
    })

    expect(lighthouse).toBeDefined()
    expect(downs).toBeDefined()
    expect(stream).toBeDefined()
    expect(drystone).toBeDefined()
    expect(seabirds).toBeDefined()
    expect(atmosphere).toBeDefined()

    // One displaced surface per hill field, and each must carry real relief:
    // the pass this replaced drew four half-unit-high boxes, which satisfied a
    // child count while being invisible on screen.
    expect(downs?.children.length).toBe(HILL_FIELDS.length)
    for (const field of downs?.children ?? []) {
      const mesh = field as THREE.Mesh
      mesh.geometry.computeBoundingBox()
      const box = mesh.geometry.boundingBox!
      expect(box.max.y - box.min.y).toBeGreaterThan(2)
    }
    expect(stream?.children.length).toBeGreaterThanOrEqual(6)
    expect(drystone?.children.length).toBeGreaterThanOrEqual(10)
    expect(seabirds?.children.length).toBe(5)
    expect(atmosphere?.children.length).toBeGreaterThanOrEqual(10)

    expect(() => runtime.update(2.5)).not.toThrow()
    expect(() => runtime.dispose()).not.toThrow()
  })
})

describe('New Zealand signature zones', () => {
  it('注册田园牧场区与精灵森林区内容包并通过完整主题校验', () => {
    expect(() => validateThemePack(NEW_ZEALAND_THEME)).not.toThrow()
    expect(NEW_ZEALAND_THEME.content?.zonePacks.map(({ id }) => id)).toEqual([
      'pastoral-pasture',
      'fern-forest',
    ])
    expect(Object.keys(NEW_ZEALAND_THEME.content?.decorations ?? {})).toHaveLength(11)
    expect(NEW_ZEALAND_THEME.content?.facilitySkins).toHaveProperty('pasture-carousel')
    expect(NEW_ZEALAND_THEME.content?.facilitySkins).toHaveProperty('windmill-observation-tower')
    expect(NEW_ZEALAND_THEME.content?.facilitySkins).toHaveProperty('fern-forest-ferris-wheel')
    expect(NEW_ZEALAND_THEME.content?.facilitySkins).toHaveProperty('mushroom-drop-tower')
    for (const zone of NEW_ZEALAND_THEME.content?.zonePacks ?? []) {
      expect(zone.scope).toBe('new-zealand')
      expect(zone.zoneDetection).toEqual({ minCount: 4, adjacency: 8 })
      expect(zone.unlock).toEqual({})
    }
  })

  it('田园牧场区包含 6 件装饰，精灵森林区包含 5 件装饰，均引用各自主题区', () => {
    const zones = NEW_ZEALAND_THEME.content?.zonePacks ?? []
    const pasture = zones.find((zone) => zone.id === 'pastoral-pasture')
    const forest = zones.find((zone) => zone.id === 'fern-forest')
    expect(pasture?.decorations).toHaveLength(6)
    expect(forest?.decorations).toHaveLength(5)
    const decorations = NEW_ZEALAND_THEME.content?.decorations ?? {}
    for (const id of pasture?.decorations ?? []) {
      expect(decorations[id]?.zonePackId).toBe('pastoral-pasture')
    }
    for (const id of forest?.decorations ?? []) {
      expect(decorations[id]?.zonePackId).toBe('fern-forest')
    }
  })

  it('风车、蒂卡波观星台、迷雾水潭是焦点装饰；蒂卡波观星台与发光蘑菇丛/精灵小屋带 nightGlow', () => {
    const decorations = NEW_ZEALAND_THEME.content?.decorations ?? {}
    expect(decorations.windmill?.animated).toBe(true)
    expect(decorations['tekapo-observatory']?.nightGlow).toBe(true)
    expect(decorations['tekapo-observatory']?.interaction).toBe('photo')
    expect(decorations['glowing-mushroom-cluster']?.nightGlow).toBe(true)
    expect(decorations['fairy-hut']?.nightGlow).toBe(true)
    expect(decorations['misty-pool']?.animated).toBe(true)
    expect(decorations['wish-bells']?.animated).toBe(true)
    expect(decorations['wish-bells']?.interaction).toBe('wish')
  })

  it('起始乐园预置 6 件田园牧场区装饰，彼此不相邻，尚不足以自动成区', () => {
    const decorations = NEW_ZEALAND_THEME.initialState.decorations ?? []
    expect(decorations).toHaveLength(6)
    const definitions = NEW_ZEALAND_THEME.content?.decorations ?? {}
    for (const decoration of decorations) {
      expect(definitions[decoration.definitionId]?.zonePackId).toBe('pastoral-pasture')
    }
    for (let i = 0; i < decorations.length; i += 1) {
      for (let j = i + 1; j < decorations.length; j += 1) {
        const a = decorations[i]!.gridPosition
        const b = decorations[j]!.gridPosition
        const distance = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
        expect(distance).toBeGreaterThanOrEqual(2)
      }
    }
  })
})

/**
 * 地标坐标现在是 `newZealandLandmarks.ts` 里的字面量（整文件由场景编辑器生成，
 * 不能含表达式）。这两条断言把原先写在表达式里的不变量接了回来——否则挪动
 * `AORAKI_RANGE` / `GLOWWORM_GROTTO` 保护区时，山体和洞窟的几何会跟着走，
 * 而地标坐标不会，两者会无声地分家。
 *
 * `sceneLandmarkAlignment.test.ts` 抓不到这一类：它比的是"数据 vs 运行时对象"，
 * 而这里两边会同时错开。见
 * docs/planning/场景布局数据化与地图编辑器-评估与实施计划.md §6 阶段二 A。
 */
describe('New Zealand landmark coordinates stay tied to their protected zones', () => {
  const placement = (id: string) => {
    const found = NEW_ZEALAND_THEME.world.landmarks.find((entry) => entry.id === id)
    if (!found) throw new Error(`缺少地标摆放: ${id}`)
    return found
  }

  it('keeps Aoraki on the range centre, offset by the summit -2', () => {
    const centre = rectCenter(AORAKI_RANGE)
    const { position } = placement('aoraki-mount-cook')
    expect(position[0]).toBeCloseTo(centre.x - 2, 5)
    expect(position[2]).toBeCloseTo(centre.z, 5)
  })

  it('keeps the glowworm grotto on its protected-zone centre', () => {
    const centre = rectCenter(GLOWWORM_GROTTO)
    const { position } = placement('waitomo-glowworm-grotto')
    expect(position[0]).toBeCloseTo(centre.x, 5)
    expect(position[2]).toBeCloseTo(centre.z, 5)
  })
})
