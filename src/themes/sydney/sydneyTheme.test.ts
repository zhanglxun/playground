import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { MISSION_METRICS } from '../../domain/missions/TutorialMissionSystem'
import { MapGrid } from '../../domain/world/MapGrid'
import { detectZones } from '../../domain/world/ZoneDetector'
import { validateThemePack } from '../validateThemePack'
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
