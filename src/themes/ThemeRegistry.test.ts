import { describe, expect, it } from 'vitest'

import { ThemeRegistry } from './ThemeRegistry'
import { MapGrid } from '../domain/world/MapGrid'
import { SYDNEY_THEME } from './sydney/sydneyTheme'
import type { ThemePack } from './types'
import { validateThemePack } from './validateThemePack'

function themeWith(overrides: Partial<ThemePack>): ThemePack {
  return { ...SYDNEY_THEME, ...overrides }
}

describe('ThemeRegistry', () => {
  it('registers, lists and resolves a validated theme', () => {
    const registry = new ThemeRegistry([SYDNEY_THEME])

    expect(registry.get('sydney')).toBe(SYDNEY_THEME)
    expect(registry.list()).toEqual([SYDNEY_THEME])
  })

  it('rejects duplicate and unknown theme ids', () => {
    const registry = new ThemeRegistry([SYDNEY_THEME])

    expect(() => registry.register(SYDNEY_THEME)).toThrow('主题已经注册')
    expect(() => registry.get('unknown')).toThrow('找不到主题')
  })
})

describe('validateThemePack', () => {
  it('accepts the Sydney theme pack', () => {
    expect(() => validateThemePack(SYDNEY_THEME)).not.toThrow()
  })

  it('accepts valid optional theme extensions and validates their scene references', () => {
    const valid = themeWith({
      id: 'theme-with-extension',
      // Zone packs are scoped to their owning theme id (see validateContent);
      // this test only exercises extensions, so drop content when cloning
      // Sydney under a different id.
      content: undefined,
      extensions: [
        {
          id: 'coastal-birds',
          name: '海岸鸟群',
          kind: 'animal-population',
          speciesId: 'silver-gull',
          habitatElementId: 'sydney-vegetation',
          initialCount: 6,
          maximumCount: 18,
          movementRadius: 16,
          visitorAppeal: 12,
        },
      ],
    })
    expect(() => validateThemePack(valid)).not.toThrow()

    const invalid = themeWith({
      id: 'theme-with-invalid-extension',
      content: undefined,
      extensions: [
        {
          id: 'coastal-birds',
          name: '海岸鸟群',
          kind: 'animal-population',
          speciesId: 'silver-gull',
          habitatElementId: 'missing-habitat',
          initialCount: 6,
          maximumCount: 18,
          movementRadius: 16,
          visitorAppeal: 12,
        },
      ],
    })
    expect(() => validateThemePack(invalid)).toThrow('动物群扩展')
  })

  it('maps Sydney landmarks to protected, non-buildable terrain', () => {
    const grid = new MapGrid(SYDNEY_THEME.world.mapGrid)

    expect(grid.getTerrain({ x: 5, y: 7 })).toBe('protected')
    expect(grid.getTerrain({ x: 47, y: 7 })).toBe('protected')
    expect(grid.isBuildable({ x: 5, y: 7 })).toBe(false)
    expect(grid.countBuildableCells()).toBe(1967)
  })

  it('rejects mission references to missing facilities', () => {
    const invalid = themeWith({
      id: 'invalid-mission',
      missions: {
        ...SYDNEY_THEME.missions,
        referencedFacilityIds: ['missing-facility'],
      },
    })

    expect(() => validateThemePack(invalid)).toThrow('任务引用了未知设施')
  })

  it('从任务指标和解锁奖励中校验设施引用', () => {
    const invalid = themeWith({
      id: 'invalid-mission-metric',
      missions: {
        ...SYDNEY_THEME.missions,
        definitions: [
          {
            id: 'missing-facility-mission',
            title: '未知设施任务',
            rewardLabel: '无',
            reward: { coins: 0, unlockFacilityIds: ['missing-reward'] },
            objectives: [
              {
                id: 'build-missing',
                label: '建造未知设施',
                metric: 'facility:built:missing-objective',
                target: 1,
              },
            ],
          },
        ],
        referencedFacilityIds: [],
      },
    })

    expect(() => validateThemePack(invalid)).toThrow('任务引用了未知设施')
  })

  it('校验主题事件的展示文案和运行效果', () => {
    const invalid = themeWith({
      id: 'invalid-event-effect',
      events: {
        ...SYDNEY_THEME.events,
        'rain-shower': {
          ...SYDNEY_THEME.events['rain-shower'],
          effects: { walkingSpeedMultiplier: 0 },
        },
      },
    })

    expect(() => validateThemePack(invalid)).toThrow('事件 rain-shower 效果无效')
  })

  it('拒绝跳过当前主题版本的存档迁移', () => {
    const invalid = themeWith({
      id: 'invalid-save-migration',
      saveMigrations: [
        {
          fromVersion: 1,
          toVersion: 2,
          migrate: (save) => save,
        },
      ],
    })

    expect(() => validateThemePack(invalid)).toThrow('存档迁移链无效')
  })

  it('requires the entrance to be part of the initial roads', () => {
    const invalid = themeWith({
      id: 'invalid-roads',
      initialState: { ...SYDNEY_THEME.initialState, roads: [{ x: 24, y: 43 }] },
    })

    expect(() => validateThemePack(invalid)).toThrow('初始道路必须包含入口')
  })

  it('rejects facility models that are not registered by the theme', () => {
    const invalid = themeWith({
      id: 'invalid-model',
      models: { facilityModelKeys: [] },
    })

    expect(() => validateThemePack(invalid)).toThrow('引用了未注册模型')
  })

  it('requires every initial road to connect to the entrance', () => {
    const invalid = themeWith({
      id: 'disconnected-roads',
      initialState: {
        ...SYDNEY_THEME.initialState,
        roads: [SYDNEY_THEME.world.entrance, { x: 10, y: 10 }],
      },
    })

    expect(() => validateThemePack(invalid)).toThrow('初始道路必须与入口连通')
  })

  it('requires guide and camera targets to exist in the initial scene', () => {
    const invalid = themeWith({
      id: 'invalid-guide-target',
      initialState: {
        ...SYDNEY_THEME.initialState,
        guide: { ...SYDNEY_THEME.initialState.guide, targetId: 'missing-target' },
      },
    })

    expect(() => validateThemePack(invalid)).toThrow('引导引用了未知目标')
  })

  it('requires the guide road to reach the configured scene interaction anchor', () => {
    const invalid = themeWith({
      id: 'invalid-guide-road',
      scene: {
        ...SYDNEY_THEME.scene,
        ambientElements: SYDNEY_THEME.scene.ambientElements.map((element) =>
          element.id === 'harbour-welcome-gate'
            ? { ...element, interactionAnchor: { x: 23, y: 44 } }
            : element,
        ),
      },
    })

    expect(() => validateThemePack(invalid)).toThrow('引导目标与引导道路不一致')
  })

  it('rejects initial layouts that consume the configured player-building reserve', () => {
    const invalid = themeWith({
      id: 'insufficient-building-space',
      initialState: { ...SYDNEY_THEME.initialState, minimumBuildableRatio: 1 },
    })

    expect(() => validateThemePack(invalid)).toThrow('玩家建设留白不足')
  })

  it('requires protected zones to be represented by the map terrain mask', () => {
    const invalid = themeWith({
      id: 'unmapped-protected-zone',
      world: {
        ...SYDNEY_THEME.world,
        mapGrid: { ...SYDNEY_THEME.world.mapGrid, terrainOverrides: [] },
      },
    })

    expect(() => validateThemePack(invalid)).toThrow('保护区没有映射为保护地形')
  })

  it('rejects overlapping initial facilities', () => {
    const initialFacility = {
      id: 'starter-carousel-1',
      definitionId: 'carousel',
      gridPosition: { x: 20, y: 20 },
      rotation: 0 as const,
      movable: false,
      demolishable: false,
    }
    const invalid = themeWith({
      id: 'invalid-facilities',
      initialState: {
        ...SYDNEY_THEME.initialState,
        facilities: [initialFacility, { ...initialFacility, id: 'starter-carousel-2' }],
      },
    })

    expect(() => validateThemePack(invalid)).toThrow('无法占用网格')
  })
})
