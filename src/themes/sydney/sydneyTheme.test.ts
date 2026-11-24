import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { DecorationBuildSystem } from '../../domain/decorations/DecorationBuildSystem'
import {
  getDecorationOccupiedCells,
  type DecorationDefinition,
} from '../../domain/decorations/Decoration'
import { MISSION_METRICS } from '../../domain/missions/TutorialMissionSystem'
import { MapGrid } from '../../domain/world/MapGrid'
import { MapOccupancy } from '../../domain/world/MapOccupancy'
import { detectZones } from '../../domain/world/ZoneDetector'
import { PlacedDecorationRenderer } from '../../rendering/decorations/PlacedDecorationRenderer'
import { CURRENT_GAME_SAVE_VERSION, createGameSave, validateGameSave } from '../../save/GameSave'
import { validateThemePack } from '../validateThemePack'
import { getHarbourKitPoolStats } from './harbourKit/harbourKitModels'
import { SYDNEY_BACKGROUND_ELEMENT_IDS, SYDNEY_THEME } from './sydneyTheme'

describe('Sydney theme scene inventory', () => {
  it('registers every required Sydney background element in configuration and runtime', () => {
    const configuredIds = new Set([
      ...SYDNEY_THEME.scene.landmarks.map(({ id }) => id),
      ...SYDNEY_THEME.scene.ambientElements.map(({ id }) => id),
    ])
    expect(SYDNEY_BACKGROUND_ELEMENT_IDS.every((id) => configuredIds.has(id))).toBe(true)

    const runtime = SYDNEY_THEME.createWorld(SYDNEY_THEME.world)
    const runtimeIds = new Set<string>()
    runtime.root.traverse((object) => {
      if (typeof object.userData.sceneElementId === 'string') {
        runtimeIds.add(object.userData.sceneElementId)
      }
    })

    expect(SYDNEY_BACKGROUND_ELEMENT_IDS.every((id) => runtimeIds.has(id))).toBe(true)
    runtime.dispose()
  })

  it('uses layered Australian planting and registers promenade lighting', () => {
    const runtime = SYDNEY_THEME.createWorld(SYDNEY_THEME.world)
    const vegetationKinds = new Set<string>()
    const landscapeLayers = new Set<string>()
    const vegetationMaterials = new Set<THREE.Material>()
    let vegetationBatchCount = 0
    let hasTransparentVegetation = false
    let hasPointLight = false
    let vegetation: THREE.Object3D | undefined
    let hasLighting = false
    let bulbCount = 0
    let reflectorCount = 0
    runtime.root.traverse((object) => {
      if (typeof object.userData.plantKind === 'string') {
        vegetationKinds.add(object.userData.plantKind)
      }
      if (object.userData.sceneElementId === 'sydney-vegetation') vegetation = object
      if (object.userData.sceneElementId === 'sydney-park-lighting') hasLighting = true
      if (object.userData.isLampBulb === true) bulbCount += 1
      if (object.userData.isStreetlightGlowSurface === true) reflectorCount += 1
      if (object instanceof THREE.PointLight) hasPointLight = true
    })
    expect(vegetation?.userData.usesInstancedPlanting).toBe(true)
    vegetation?.traverse((object) => {
      if (typeof object.userData.landscapeLayer === 'string') {
        landscapeLayers.add(object.userData.landscapeLayer)
      }
      if (object instanceof THREE.Mesh) {
        expect(object).toBeInstanceOf(THREE.InstancedMesh)
        vegetationBatchCount += 1
        if (object.material instanceof THREE.Material) {
          vegetationMaterials.add(object.material)
          hasTransparentVegetation ||= object.material.transparent
        }
      }
    })
    expect(vegetationKinds).toEqual(new Set(['eucalyptus', 'palm', 'norfolk-pine', 'bottlebrush']))
    expect(landscapeLayers).toEqual(new Set(['canopy', 'understory', 'promenade']))
    expect(vegetationBatchCount).toBeLessThanOrEqual(16)
    expect(vegetationMaterials.size).toBeLessThan(vegetationBatchCount)
    expect(hasTransparentVegetation).toBe(false)
    expect(hasPointLight).toBe(false)
    expect(hasLighting).toBe(true)
    expect(bulbCount).toBe(22)
    expect(reflectorCount).toBe(bulbCount)
    runtime.dispose()
  })

  it('uses dense instanced skyline layers with opaque warm window bands', () => {
    const runtime = SYDNEY_THEME.createWorld(SYDNEY_THEME.world)
    let skyline: THREE.Object3D | undefined
    let facadeCount = 0
    let crownCount = 0
    let windowBandCount = 0
    let hasTransparentMaterial = false
    let hasPointLight = false

    runtime.root.traverse((object) => {
      if (object.userData.sceneElementId === 'sydney-skyline') skyline = object
    })
    skyline?.traverse((object) => {
      if (object instanceof THREE.PointLight) hasPointLight = true
      if (object instanceof THREE.Mesh && object.material instanceof THREE.Material) {
        hasTransparentMaterial ||= object.material.transparent
      }
      if (object instanceof THREE.InstancedMesh) {
        const count = object.userData.instanceCount as number
        if (object.userData.skylineFeature === 'facades') facadeCount += count
        if (object.userData.skylineFeature === 'crowns') crownCount += count
        if (object.userData.skylineFeature === 'window-bands') windowBandCount += count
      }
    })

    expect(skyline).toBeDefined()
    expect(facadeCount).toBeGreaterThanOrEqual(60)
    expect(crownCount).toBeGreaterThan(35)
    expect(windowBandCount).toBeGreaterThan(50)
    expect(hasTransparentMaterial).toBe(false)
    expect(hasPointLight).toBe(false)
    runtime.dispose()
  })

  it('keeps foreground landmarks out of the buildable park and maps their protection zones', () => {
    const grid = new MapGrid(SYDNEY_THEME.world.mapGrid)
    const protectedLandmarks = SYDNEY_THEME.scene.landmarks.flatMap((landmark) =>
      'protectedZoneId' in landmark
        ? [{ id: landmark.id, name: landmark.name, protectedZoneId: landmark.protectedZoneId }]
        : [],
    )

    expect(protectedLandmarks.map(({ id }) => id)).toEqual(['sydney-opera-house', 'sydney-tower'])
    for (const landmark of protectedLandmarks) {
      const zone = SYDNEY_THEME.scene.protectedZones.find(
        ({ id }) => id === landmark.protectedZoneId,
      )
      expect(zone, `${landmark.name} must resolve a protection zone`).toBeDefined()
      expect(zone?.cells.every((cell) => grid.getTerrain(cell) === 'protected')).toBe(true)
      expect(zone?.cells.every((cell) => !grid.isBuildable(cell))).toBe(true)
    }

    expect(
      SYDNEY_THEME.scene.ambientElements.filter(({ kind }) =>
        ['water', 'vegetation', 'traffic', 'skyline'].includes(kind),
      ),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'sydney-harbour-water' }),
        expect.objectContaining({ id: 'sydney-vegetation' }),
        expect.objectContaining({ id: 'harbour-traffic' }),
        expect.objectContaining({ id: 'sydney-skyline' }),
      ]),
    )
  })

  it('港湾水边护栏按材质实例化，且全部实例落在不可建造沙滩顶面、不压进水里', () => {
    const mapGrid = new MapGrid(SYDNEY_THEME.world.mapGrid)
    const runtime = SYDNEY_THEME.createWorld(SYDNEY_THEME.world)
    try {
      runtime.root.updateMatrixWorld(true)

      const island = runtime.root.getObjectByName('Sydney Sand Island') as THREE.Mesh | undefined
      expect(island).toBeDefined()
      const islandBox = new THREE.Box3().setFromObject(island!)
      const sandTopY = islandBox.max.y

      let water: THREE.Object3D | undefined
      let railing: THREE.Object3D | undefined
      runtime.root.traverse((object) => {
        if (object.userData.sceneElementId === 'sydney-harbour-water') water = object
        if (object.userData.sceneElementId === 'sydney-harbour-railing') railing = object
      })
      expect(water).toBeDefined()
      expect(railing).toBeDefined()
      const waterLevel = new THREE.Box3().setFromObject(water!).max.y

      const instancedMeshes: THREE.InstancedMesh[] = []
      railing!.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          expect(object).toBeInstanceOf(THREE.InstancedMesh)
          instancedMeshes.push(object as THREE.InstancedMesh)
        }
      })
      expect(instancedMeshes.length).toBeGreaterThanOrEqual(1)

      const instanceMatrix = new THREE.Matrix4()
      const worldMatrix = new THREE.Matrix4()
      const instanceBox = new THREE.Box3()
      let totalInstances = 0

      for (const mesh of instancedMeshes) {
        mesh.geometry.computeBoundingBox()
        const localBox = mesh.geometry.boundingBox!
        expect(mesh.count).toBe(24)

        for (let i = 0; i < mesh.count; i += 1) {
          mesh.getMatrixAt(i, instanceMatrix)
          worldMatrix.multiplyMatrices(mesh.matrixWorld, instanceMatrix)
          instanceBox.copy(localBox).applyMatrix4(worldMatrix)

          // 护栏覆盖的网格单元必须出界或不可建造
          const minGx = Math.floor((instanceBox.min.x - mapGrid.originWorldX) / mapGrid.cellSize)
          const maxGx = Math.floor(
            (instanceBox.max.x - 1e-6 - mapGrid.originWorldX) / mapGrid.cellSize,
          )
          const minGy = Math.floor((instanceBox.min.z - mapGrid.originWorldZ) / mapGrid.cellSize)
          const maxGy = Math.floor(
            (instanceBox.max.z - 1e-6 - mapGrid.originWorldZ) / mapGrid.cellSize,
          )
          for (let gy = minGy; gy <= maxGy; gy += 1) {
            for (let gx = minGx; gx <= maxGx; gx += 1) {
              const coord = { x: gx, y: gy }
              if (mapGrid.isInBounds(coord)) {
                expect(
                  mapGrid.isBuildable(coord),
                  `护栏实例 #${i} 覆盖的格子 (${gx}, ${gy}) 必须不可建造`,
                ).toBe(false)
              }
            }
          }

          // 底面紧贴沙滩顶面高度，高于水面，且水平投影完全落在沙滩岛体内不压进水里
          expect(instanceBox.min.y).toBeCloseTo(sandTopY, 4)
          expect(instanceBox.min.y).toBeGreaterThan(waterLevel)
          expect(instanceBox.min.x).toBeGreaterThanOrEqual(islandBox.min.x)
          expect(instanceBox.max.x).toBeLessThanOrEqual(islandBox.max.x)
          expect(instanceBox.min.z).toBeGreaterThanOrEqual(islandBox.min.z)
          expect(instanceBox.max.z).toBeLessThanOrEqual(islandBox.max.z)
          totalInstances += 1
        }
      }

      expect(totalInstances).toBe(24)
    } finally {
      runtime.dispose()
    }
    expect(getHarbourKitPoolStats()).toEqual({ geometryEntries: 0 })
  })
})

describe('Sydney signature zones', () => {
  it('注册海港海洋区与澳洲丛林区内容包并通过完整主题校验', () => {
    expect(() => validateThemePack(SYDNEY_THEME)).not.toThrow()
    expect(SYDNEY_THEME.content?.zonePacks.map(({ id }) => id)).toEqual([
      'harbour-ocean',
      'australian-bush',
    ])
    expect(Object.keys(SYDNEY_THEME.content?.decorations ?? {})).toHaveLength(18)
    expect(SYDNEY_THEME.content?.facilitySkins).toHaveProperty('ocean-ferris-wheel')
    expect(SYDNEY_THEME.content?.facilitySkins).toHaveProperty('jungle-carousel')
    for (const zone of SYDNEY_THEME.content?.zonePacks ?? []) {
      expect(zone.scope).toBe('sydney')
      expect(zone.zoneDetection).toEqual({ minCount: 4, adjacency: 8 })
    }
  })

  it('新增港湾套件三件装饰不改变旧存档海港海洋区的成形判定，且新件可参与成区', () => {
    const harbourZone = SYDNEY_THEME.content!.zonePacks.find(({ id }) => id === 'harbour-ocean')!
    const definitions = SYDNEY_THEME.content!.decorations

    expect(harbourZone.decorations).toEqual(
      expect.arrayContaining(['harbour-master-hut', 'promenade-shelter', 'boardwalk-railing']),
    )

    // 旧存档仅含 4 件原有海港装饰时仍判定为已成形
    const legacyFormed = detectZones(
      harbourZone,
      [
        { id: 'd1', definitionId: 'mini-lighthouse', gridPosition: { x: 10, y: 10 }, rotation: 0 },
        { id: 'd2', definitionId: 'anchor-sculpture', gridPosition: { x: 11, y: 10 }, rotation: 0 },
        { id: 'd3', definitionId: 'shell-bench', gridPosition: { x: 12, y: 10 }, rotation: 0 },
        {
          id: 'd4',
          definitionId: 'telescope-viewpoint',
          gridPosition: { x: 13, y: 10 },
          rotation: 0,
        },
      ],
      definitions,
    )
    expect(legacyFormed).toHaveLength(1)

    // 新增三件套配合 1 件相邻装饰同样可成区
    const kitFormed = detectZones(
      harbourZone,
      [
        {
          id: 'k1',
          definitionId: 'harbour-master-hut',
          gridPosition: { x: 10, y: 15 },
          rotation: 0,
        },
        {
          id: 'k2',
          definitionId: 'promenade-shelter',
          gridPosition: { x: 12, y: 15 },
          rotation: 0,
        },
        {
          id: 'k3',
          definitionId: 'boardwalk-railing',
          gridPosition: { x: 14, y: 15 },
          rotation: 0,
        },
        {
          id: 'k4',
          definitionId: 'boardwalk-railing',
          gridPosition: { x: 16, y: 15 },
          rotation: 0,
        },
      ],
      definitions,
    )
    expect(kitFormed).toHaveLength(1)
  })

  it('港湾套件三件装饰完整走通放置、旋转、撤销、存档恢复、渲染与拆除', () => {
    const definitions: Readonly<Record<string, DecorationDefinition>> =
      SYDNEY_THEME.content!.decorations
    const kitIds = ['harbour-master-hut', 'promenade-shelter', 'boardwalk-railing'] as const
    const grid = new MapGrid(SYDNEY_THEME.world.mapGrid)
    const occupancy = new MapOccupancy(grid)
    let coins = 1000
    const wallet = {
      canAfford: (cost: number) => coins >= cost,
      spend: (cost: number) => {
        if (coins < cost) return false
        coins -= cost
        return true
      },
      grantCoins: (amount: number) => {
        coins += amount
      },
    }
    const buildSystem = new DecorationBuildSystem(occupancy, definitions, wallet)

    for (const id of kitIds) {
      const def = definitions[id]!
      const startCoins = coins

      // 放置后立即撤销：全额退款并清空占用
      const placedForUndo = buildSystem.place(id, { x: 20, y: 20 }, 90)
      expect(placedForUndo.success, `${id} 放置失败`).toBe(true)
      if (!placedForUndo.success) continue
      expect(coins).toBe(startCoins - def.buildCost)
      const undone = buildSystem.undoLastBuild()
      expect(undone).toMatchObject({ success: true, value: { refund: def.buildCost } })
      expect(coins).toBe(startCoins)
      expect(occupancy.getOccupant({ x: 20, y: 20 })).toBeNull()

      // 放置 + 四朝向旋转移动 + 拆除返还 50%
      const placed = buildSystem.place(id, { x: 20, y: 20 }, 0)
      expect(placed.success, `${id} 二次放置失败`).toBe(true)
      if (!placed.success) continue
      for (const rotation of [90, 180, 270, 0] as const) {
        const moved = buildSystem.move(placed.value.id, { x: 20, y: 20 }, rotation)
        expect(moved.success, `${id} 旋转 ${rotation}° 失败`).toBe(true)
        if (!moved.success) continue
        const occupied = getDecorationOccupiedCells(moved.value, def)
        expect(occupied).toHaveLength(def.footprint.width * def.footprint.height)
        for (const cell of occupied) {
          expect(occupancy.getOccupant(cell)?.entityId).toBe(placed.value.id)
        }
      }
      const expectedRefund = Math.floor(def.buildCost * def.refundRate)
      expect(buildSystem.demolish(placed.value.id)).toEqual({
        success: true,
        value: { refund: expectedRefund },
      })
      expect(coins).toBe(startCoins - def.buildCost + expectedRefund)
      expect(occupancy.getOccupant({ x: 20, y: 20 })).toBeNull()
    }

    // 三件同时摆放并写入标准存档，验证不改存档版本号、JSON 往返恢复、渲染与拆除返还
    const placedA = buildSystem.place('harbour-master-hut', { x: 18, y: 20 }, 90)
    const placedB = buildSystem.place('promenade-shelter', { x: 21, y: 20 }, 180)
    const placedC = buildSystem.place('boardwalk-railing', { x: 24, y: 20 }, 270)
    expect(placedA.success && placedB.success && placedC.success).toBe(true)

    const save = createGameSave({
      themeId: SYDNEY_THEME.id,
      themeVersion: SYDNEY_THEME.version,
      initialSceneVersion: SYDNEY_THEME.initialState.layoutVersion,
      resources: { coins, happyStars: 0, cleanliness: 75 },
      facilities: [],
      roads: SYDNEY_THEME.initialState.roads.map((coordinate) => ({
        coordinate: { ...coordinate },
        visitorCount: 0,
      })),
      missions: {
        currentMission: null,
        completedMissionIds: [],
        happyStars: 0,
        unlockedFacilityIds: [...SYDNEY_THEME.missions.initialUnlockedFacilityIds],
        completedCarouselRides: 0,
        completedRests: 0,
        completedIceCreamSales: 0,
        cleanliness: 75,
        completedFerrisWheelRides: 0,
        completedCoasterRides: 0,
        experiencedEventCount: 0,
        completedRepairs: 0,
        parkLevel: 1,
        freeBuildUnlocked: false,
      },
      visitors: [],
      statistics: {
        elapsedGameSeconds: 0,
        totalVisitors: 0,
        completedRides: 0,
        totalRevenue: 0,
      },
      decorations: buildSystem.getSnapshot(),
    })
    expect(save.version).toBe(CURRENT_GAME_SAVE_VERSION)
    const serialized = JSON.parse(JSON.stringify(save)) as unknown
    expect(() => validateGameSave(serialized)).not.toThrow()

    // 在全新 Occupancy / BuildSystem 中恢复存档
    const restoredOccupancy = new MapOccupancy(grid)
    let restoredCoins = save.resources.coins
    const restoredSystem = new DecorationBuildSystem(restoredOccupancy, definitions, {
      canAfford: (cost) => restoredCoins >= cost,
      spend: (cost) => {
        if (restoredCoins < cost) return false
        restoredCoins -= cost
        return true
      },
      grantCoins: (amount) => {
        restoredCoins += amount
      },
    })
    const dropped = restoredSystem.restore(save.decorations)
    expect(dropped).toEqual([])
    expect(restoredSystem.getSnapshot()).toEqual(save.decorations)

    // 同步至渲染器并验证昼夜 update 与 dispose 资源释放
    const scene = new THREE.Scene()
    const renderer = new PlacedDecorationRenderer(
      scene,
      grid,
      definitions,
      SYDNEY_THEME.world.environment.groundSurfaceY,
    )
    renderer.sync(restoredSystem.getSnapshot())
    expect(() => renderer.update(1, 0)).not.toThrow()
    expect(() => renderer.update(2, 1)).not.toThrow()
    renderer.dispose()
    expect(getHarbourKitPoolStats()).toEqual({ geometryEntries: 0 })

    // 逐件拆除验证 50% 退款与占用清空
    for (const item of restoredSystem.getSnapshot()) {
      const def = definitions[item.definitionId]!
      const beforeDemolish = restoredCoins
      const demolished = restoredSystem.demolish(item.id)
      expect(demolished.success).toBe(true)
      expect(restoredCoins).toBe(beforeDemolish + Math.round(def.buildCost * def.refundRate))
      for (const cell of getDecorationOccupiedCells(item, def)) {
        expect(restoredOccupancy.getOccupant(cell)).toBeNull()
      }
    }
    expect(restoredSystem.getSnapshot()).toEqual([])
  })
})

describe('Sydney starter guidance', () => {
  it('provides a short connected entrance path to a low-pressure guide point', () => {
    expect(SYDNEY_THEME.initialState.roads).toEqual([
      { x: 24, y: 44 },
      { x: 24, y: 43 },
      { x: 24, y: 42 },
      { x: 24, y: 41 },
    ])
    expect(SYDNEY_THEME.initialState.guide).toEqual({
      targetId: 'harbour-welcome-gate',
      approachRoad: { x: 24, y: 41 },
    })
    expect(
      SYDNEY_THEME.scene.ambientElements.find(({ id }) => id === 'harbour-welcome-gate'),
    ).toMatchObject({ interactionAnchor: { x: 24, y: 41 } })
  })

  it('does not prebuild a carousel and keeps the first construction mission player-driven', () => {
    expect(SYDNEY_THEME.initialState.facilities).toEqual([])
    const constructionMission = SYDNEY_THEME.missions.definitions.find(
      ({ id }) => id === 'tutorial-2',
    )
    expect(constructionMission?.objectives).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ metric: MISSION_METRICS.facilityBuilt('carousel') }),
        expect.objectContaining({ metric: MISSION_METRICS.facilityConnected('carousel') }),
      ]),
    )
  })
})
