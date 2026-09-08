import { withCarnivalFacilities } from '../withCarnivalFacilities'
import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { createGuangzhouWorld } from './createGuangzhouWorld'
import { GUANGZHOU_LANDMARKS } from './guangzhouLandmarks'
import { GUANGZHOU_DECORATIONS, GUANGZHOU_DECORATION_MODEL_KEYS } from './guangzhouDecorations'
import { GUANGZHOU_EVENT_DEFINITIONS } from './guangzhouEvents'
import { GUANGZHOU_FACILITY_CATALOG } from './guangzhouFacilities'
import { GUANGZHOU_INITIAL_UNLOCKED_FACILITY_IDS, GUANGZHOU_MISSIONS } from './guangzhouMissions'
import { GUANGZHOU_FACILITY_SKINS, GUANGZHOU_ZONES } from './guangzhouZones'
import { guangzhouWeatherPalette } from './guangzhouWeather'
import type { ThemePack } from '../types'

function rectangleCells(minX: number, maxX: number, minY: number, maxY: number) {
  const cells: Array<{ x: number; y: number }> = []
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) cells.push({ x, y })
  }
  return cells
}

export const GUANGZHOU_TERRAIN = {
  northBank: rectangleCells(0, 49, 0, 6),
  pearlRiver: rectangleCells(0, 49, 7, 12),
  cantonTowerZone: rectangleCells(35, 41, 13, 20),
} as const

export const GUANGZHOU_SCENE_ELEMENT_IDS = [
  'canton-tower',
  'pearl-river',
  'pearl-river-watercraft',
  'pearl-river-promenades',
  'guangzhou-riverside-lighting',
  'zhujiang-new-town-skyline',
  'lingnan-vegetation',
  'guangzhou-park-entrance',
  'guangzhou-outer-traffic',
] as const

export const GUANGZHOU_THEME = withCarnivalFacilities({
  id: 'guangzhou',
  version: 1,
  branding: {
    cityName: '广州',
    gameTitle: '小小乐园经理',
    sceneAriaLabel: '广州主题公园三维场景',
    tutorialCompleteMessage: '继续在珠江两岸建设你的岭南主题乐园。',
  },
  world: {
    mapGrid: {
      width: 50,
      height: 50,
      cellSize: 2,
      originWorldX: -50,
      originWorldZ: -50,
      buildableRadius: 42,
      buildableHalfWidth: 48,
      buildableHalfDepth: 42,
      terrainOverrides: [
        ...GUANGZHOU_TERRAIN.northBank.map((coordinate) => ({
          coordinate,
          terrain: 'background' as const,
        })),
        ...GUANGZHOU_TERRAIN.pearlRiver.map((coordinate) => ({
          coordinate,
          terrain: 'water' as const,
        })),
        ...GUANGZHOU_TERRAIN.cantonTowerZone.map((coordinate) => ({
          coordinate,
          terrain: 'protected' as const,
        })),
      ],
    },
    entrance: { x: 24, y: 44 },
    environment: {
      groundSurfaceY: 0.42,
      waterLevel: -0.55,
      backgroundColor: 0xa8d9ee,
      fogNear: 110,
      fogFar: 230,
      // 地平线底板：镜头压到 80° 时填满画面下沿，见 `WorldEnvironmentDefinition.horizon`。
      // 外围是珠江，取江面自身的颜色。
      horizon: { color: 0x38a8c8 },
    },
    camera: {
      boundary: 46,
      initialPosition: [74, 70, 74],
      initialTarget: [0, 0, 0],
      viewHeight: 76,
      minPolarAngleDegrees: 28,
      maxPolarAngleDegrees: 80,
      minZoom: 0.7,
      maxZoom: 4.5,
    },
    landmarks: GUANGZHOU_LANDMARKS,
  },
  scene: {
    landmarks: [
      {
        id: 'canton-tower',
        name: '广州塔',
        kind: 'architecture',
        protectedZoneId: 'canton-tower-zone',
      },
    ],
    ambientElements: [
      {
        id: 'pearl-river',
        name: '珠江水域',
        kind: 'water',
      },
      {
        id: 'pearl-river-promenades',
        name: '珠江两岸步道',
        kind: 'promenade',
      },
      {
        id: 'pearl-river-watercraft',
        name: '珠江龙舟与帆船',
        kind: 'watercraft',
      },
      {
        id: 'guangzhou-riverside-lighting',
        name: '珠江步道路灯',
        kind: 'lighting',
      },
      {
        id: 'zhujiang-new-town-skyline',
        name: '珠江新城天际线',
        kind: 'skyline',
      },
      {
        id: 'lingnan-vegetation',
        name: '榕树、木棉、棕榈与竹丛组成的岭南园林',
        kind: 'vegetation',
      },
      {
        id: 'guangzhou-outer-traffic',
        name: '广州城市道路与动态交通',
        kind: 'traffic',
      },
      {
        id: 'guangzhou-park-entrance',
        name: '岭南入口广场',
        kind: 'entrance',
        interactionAnchor: { x: 24, y: 44 },
      },
    ],
    protectedZones: [
      {
        id: 'canton-tower-zone',
        name: '广州塔保护区',
        cells: GUANGZHOU_TERRAIN.cantonTowerZone,
      },
    ],
  },
  createWorld: createGuangzhouWorld,
  facilities: GUANGZHOU_FACILITY_CATALOG,
  models: {
    // 与巴黎/环礁一致地从 FACILITY_DEFINITIONS 推导，而不是手抄一份清单：
    // 这份白名单原本是全部设施的手工副本，新增共享设施时漏掉哪个主题，
    // 那个主题就会在 validateThemePack 里报「引用了未注册模型」。
    facilityModelKeys: Object.values(FACILITY_DEFINITIONS).map(({ modelKey }) => modelKey),
    decorationModelKeys: GUANGZHOU_DECORATION_MODEL_KEYS,
  },
  missions: {
    definitions: GUANGZHOU_MISSIONS,
    initialUnlockedFacilityIds: GUANGZHOU_INITIAL_UNLOCKED_FACILITY_IDS,
    referencedFacilityIds: [
      'carousel',
      'bench',
      'ice-cream-shop',
      'toilet',
      'trash-bin',
      'ferris-wheel',
      'roller-coaster',
      'drop-tower',
      'water-ride',
      'observation-tower',
      'harbour-cafe',
    ],
  },
  events: GUANGZHOU_EVENT_DEFINITIONS,
  weatherPalette: guangzhouWeatherPalette,
  content: {
    zonePacks: GUANGZHOU_ZONES,
    decorations: GUANGZHOU_DECORATIONS,
    facilitySkins: GUANGZHOU_FACILITY_SKINS,
  },
  initialState: {
    layoutVersion: 1,
    coins: 500,
    cleanliness: 75,
    roads: [
      { x: 24, y: 44 },
      { x: 24, y: 43 },
      { x: 24, y: 42 },
      { x: 24, y: 41 },
      { x: 24, y: 40 },
      { x: 24, y: 39 },
      { x: 23, y: 39 },
      { x: 22, y: 39 },
    ],
    facilities: [
      {
        id: 'guangzhou-starter-carousel',
        definitionId: 'carousel',
        gridPosition: { x: 21, y: 35 },
        rotation: 0,
        movable: false,
        demolishable: false,
      },
    ],
    cameraFocusTargetId: 'canton-tower',
    guide: {
      targetId: 'guangzhou-starter-carousel',
      approachRoad: { x: 22, y: 39 },
    },
    minimumBuildableRatio: 0.6,
  },
} as const satisfies ThemePack)
