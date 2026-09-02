import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { MISSION_METRICS } from '../../domain/missions/TutorialMissionSystem'
import { createThemeFacilityCatalog, splitFacilityDefinitions } from '../createThemeFacilityCatalog'
import type { ThemePack } from '../types'
import { ATOLL_LAGOON_EXTENSIONS } from './atollLagoonExtensions'
import { ATOLL_LAGOON_LANDMARKS } from './atollLagoonLandmarks'
import { createAtollLagoonWorld } from './createAtollLagoonWorld'
import {
  CELL_SIZE,
  ENTRANCE,
  MAP_HEIGHT,
  MAP_WIDTH,
  ORIGIN_WORLD_X,
  ORIGIN_WORLD_Z,
  createTerrainOverrides,
  protectedZoneCells,
} from './atollLagoonTerrain'

/**
 * 热带环礁乐园 —— **草稿主题**，批次 A+B。
 *
 * ⚠ **刻意不进 `themeRegistry`**，见 M12 §13 D-5：注册表不只被工具读，还驱动云同步
 * 与存档槽枚举（`syncService.syncAll(…, themeRegistry.list())`），半成品主题一旦进去
 * 就会出现在每个用户的同步流量里。它经由 `src/themes/drafts.ts` 只对开发工具可见。
 * 内容包（批次 D）齐备后再迁进 `themeRegistry` 与 `THEME_CATALOG`。
 *
 * 见 docs/planning/milestones/M12-环岛礁湖乐园场景规划.md。
 */

/** 菜单元数据必须覆盖 `FACILITY_DEFINITIONS` 的每一项，`splitFacilityDefinitions`
 * 会对缺项抛错。首发沿用共享设施，主题专属设施留到批次 D。 */
const MENU = {
  carousel: { icon: '🎠', menuOrder: 10, followable: true },
  bench: { icon: '🪑', menuOrder: 20 },
  'ice-cream-shop': { icon: '🍦', menuOrder: 30 },
  toilet: { icon: '🚻', menuOrder: 40 },
  'trash-bin': { icon: '🗑️', menuOrder: 50 },
  'oasis-rest-stop': { icon: '🌴', menuOrder: 55 },
  'clock-tower': { icon: '🕰️', menuOrder: 58 },
  'cottage-cluster': { icon: '🏘️', menuOrder: 59 },
  'ferris-wheel': { icon: '🎡', menuOrder: 60, followable: true },
  'roller-coaster': { icon: '🎢', menuOrder: 70, followable: true },
  'drop-tower': { icon: '⬆️', menuOrder: 80, followable: true },
  'water-ride': { icon: '🌊', menuOrder: 90, followable: true },
  paragliding: { icon: '🪂', menuOrder: 95, followable: true },
  'observation-tower': { icon: '🗼', menuOrder: 100, followable: true },
  'hot-air-balloon': { icon: '🎈', menuOrder: 105, followable: true },
  'harbour-cafe': { icon: '🍹', menuOrder: 110 },
} as const

const { rules: sharedRules, presentations: sharedPresentations } = splitFacilityDefinitions(
  FACILITY_DEFINITIONS,
  MENU,
)

/** 去重：两段路在交点重合，而校验器拒绝重复坐标。 */
function joinRoads(...runs: readonly (readonly { x: number; y: number }[])[]) {
  const seen = new Set<string>()
  const cells: { x: number; y: number }[] = []
  for (const run of runs) {
    for (const cell of run) {
      const key = `${cell.x}:${cell.y}`
      if (seen.has(key)) continue
      seen.add(key)
      cells.push(cell)
    }
  }
  return cells
}

// 入口向北进主岛，再向东西拉一段主环路——批次 A 只保证连通，造型留给批次 D。
const ROADS = joinRoads(
  Array.from({ length: 14 }, (_, i) => ({ x: ENTRANCE.x, y: ENTRANCE.y - i })),
  Array.from({ length: 21 }, (_, i) => ({ x: ENTRANCE.x - 10 + i, y: ENTRANCE.y - 13 })),
)

const PROTECTED_ZONES = protectedZoneCells()

export const ATOLL_LAGOON_THEME = {
  id: 'atoll-lagoon',
  version: 1,
  branding: {
    cityName: '热带环礁',
    gameTitle: '小小乐园经理',
    sceneAriaLabel: '热带环礁乐园三维场景',
    tutorialCompleteMessage: '继续在礁湖与主岛之间经营你的海岛乐园。',
  },
  world: {
    mapGrid: {
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      cellSize: CELL_SIZE,
      originWorldX: ORIGIN_WORLD_X,
      originWorldZ: ORIGIN_WORLD_Z,
      // 可建范围放到整图：真正的边界由 `terrainOverrides` 的海水与背景决定，
      // 不再叠一层矩形/圆形夹取，否则会出现"看着是陆地却不能建"的第二套规则。
      buildableRadius: 100,
      buildableHalfWidth: 100,
      buildableHalfDepth: 100,
      terrainOverrides: createTerrainOverrides(),
    },
    entrance: ENTRANCE,
    environment: {
      groundSurfaceY: 0.42,
      waterLevel: -0.55,
      backgroundColor: 0x8fd6ea,
      fogNear: 150,
      fogFar: 320,
    },
    camera: {
      boundary: 96,
      // 环礁直径约 184 世界单位（礁湖外缘 46 格 × 2 × cellSize 2）——视高要能一眼
      // 装下整圈，M12 §1 要求"十秒内读到五个视觉层次"。
      initialPosition: [120, 120, 150],
      initialTarget: [0, 0, 0],
      viewHeight: 200,
      minPolarAngleDegrees: 26,
      maxPolarAngleDegrees: 80,
      minZoom: 0.6,
      maxZoom: 4.5,
    },
    landmarks: ATOLL_LAGOON_LANDMARKS,
  },
  scene: {
    landmarks: [
      { id: 'atoll-entrance-jetty', name: '海湾入口码头', kind: 'infrastructure' },
      { id: 'atoll-reef-lighthouse', name: '礁湖灯塔', kind: 'architecture' },
      { id: 'atoll-island-hotel', name: '海岛度假酒店', kind: 'architecture' },
      { id: 'atoll-snorkel-boardwalk', name: '观景木栈道', kind: 'infrastructure' },
      // 三座外岛也是地标——它们要能在场景编辑器里拖动，而编辑器的可拖对象就是
      // `world.landmarks` ∩ `scene.landmarks` ∩ 世界里带同名 `sceneElementId` 的对象。
      // 拖完保存并刷新后，`atollLagoonTerrain.ts` 会从新圆心反推 `protected` 格。
      { id: 'atoll-islet-north', name: '北礁绿岛', kind: 'natural' },
      { id: 'atoll-islet-east', name: '东礁绿岛', kind: 'natural' },
      { id: 'atoll-islet-southwest', name: '西南礁绿岛', kind: 'natural' },
    ],
    ambientElements: [
      { id: 'atoll-open-ocean', name: '外海', kind: 'water' },
      { id: 'atoll-lagoon-water', name: '环礁礁湖', kind: 'water' },
      // `interactionAnchor` 不是装饰：沙滩是寄居蟹群的栖息地，而
      // `resolveSceneElementAnchors()` 对环境元素**只认显式锚点**（地标才会退化为摆放
      // 坐标投影）。不写这一行，蟹群会静默地不出现。锚点必须落在**可建造格**上
      // （`validateThemePack` 强制），坐标的选取理由见 `atollLagoonExtensions.ts`。
      {
        id: 'atoll-beaches',
        name: '主岛沙滩',
        kind: 'promenade',
        interactionAnchor: { x: 59, y: 76 },
      },
      { id: 'atoll-coral-reefs', name: '珊瑚礁群', kind: 'vegetation' },
      { id: 'atoll-north-slope', name: '北侧观景坡', kind: 'vegetation' },
      { id: 'atoll-island-vegetation', name: '主岛椰林与礁石', kind: 'vegetation' },
      { id: 'atoll-surf-line', name: '环岛浪花线', kind: 'water' },
      { id: 'atoll-reef-fish', name: '浮潜湾鱼群', kind: 'water' },
      { id: 'atoll-sailboats', name: '礁湖帆船', kind: 'watercraft' },
      { id: 'atoll-buoys', name: '礁湖浮标', kind: 'lighting' },
    ],
    protectedZones: PROTECTED_ZONES,
  },
  createWorld: createAtollLagoonWorld,
  facilities: createThemeFacilityCatalog({
    categories: [
      { id: 'ride', label: '游乐设施', icon: '🎡', order: 10, kind: 'facility' },
      { id: 'shop', label: '商店', icon: '🍦', order: 20, kind: 'facility' },
      { id: 'public-facility', label: '公共设施', icon: '🚻', order: 30, kind: 'facility' },
      { id: 'road', label: '道路', icon: '🛤️', order: 40, kind: 'road' },
    ],
    sharedRules,
    sharedPresentations,
  }),
  models: {
    facilityModelKeys: Object.values(FACILITY_DEFINITIONS).map(({ modelKey }) => modelKey),
    decorationModelKeys: [],
  },
  missions: {
    definitions: [
      // 批次 A 只放最小可用的引导链（M12 §9 的五段叙事在批次 D 展开）。
      {
        id: 'atoll-tutorial-1',
        title: '看看这片环礁',
        rewardLabel: '奖励：50 金币',
        reward: { coins: 50 },
        objectives: [
          {
            id: 'move-camera',
            label: '移动摄像机',
            metric: MISSION_METRICS.cameraMoved,
            target: 1,
          },
          { id: 'zoom-camera', label: '缩放一次', metric: MISSION_METRICS.cameraZoomed, target: 1 },
        ],
      },
      {
        id: 'atoll-tutorial-2',
        title: '第一处滨海游乐设施',
        rewardLabel: '奖励：100 金币',
        reward: { coins: 100 },
        objectives: [
          {
            id: 'build-carousel',
            label: '建造旋转木马',
            metric: MISSION_METRICS.facilityBuilt('carousel'),
            target: 1,
          },
        ],
      },
    ],
    initialUnlockedFacilityIds: ['carousel'],
    referencedFacilityIds: Object.keys(FACILITY_DEFINITIONS),
  },
  events: {} as ThemePack['events'],
  extensions: ATOLL_LAGOON_EXTENSIONS,
  weatherPalette: {
    sky: {
      sunny: { day: 0x8fd6ea, night: 0x0d1c33 },
      cloudy: { day: 0xbcd2da, night: 0x121e2e },
      rain: { day: 0x8b9ea8, night: 0x0b1520 },
      fog: { day: 0xd3dfe2, night: 0x161f28 },
    },
    twilightSky: { dawn: 0xd8c2c0, dusk: 0xe0a98f },
    fogRange: {
      sunny: { near: 0.3, far: 2.8 },
      cloudy: { near: 0.05, far: 1.8 },
      rain: { near: -0.2, far: 1.2 },
      fog: { near: -0.6, far: 0.6 },
    },
    sunIntensity: { sunny: 3.4, cloudy: 2.1, rain: 1.2, fog: 0.8 },
    // 热带海岛：晴天多、阵雨来得快去得快、雾少（M12 §4.3）。
    weatherWeights: { sunny: 0.58, cloudy: 0.2, rain: 0.16, fog: 0.06 },
    seasonTint: {
      spring: 0xffffff,
      summer: 0xfff6e0,
      autumn: 0xf2e0c0,
      winter: 0xe4eef2,
    },
  },
  initialState: {
    layoutVersion: 1,
    coins: 500,
    cleanliness: 78,
    roads: ROADS,
    facilities: [],
    cameraFocusTargetId: 'atoll-entrance-jetty',
    guide: {
      targetId: 'atoll-entrance-jetty',
      approachRoad: { x: ENTRANCE.x, y: ENTRANCE.y - 1 },
    },
    minimumBuildableRatio: 0.6,
  },
} as const satisfies ThemePack
