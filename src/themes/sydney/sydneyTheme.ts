import { createSydneyWorld } from './createSydneyWorld'
import { SYDNEY_DECORATIONS, SYDNEY_DECORATION_MODEL_KEYS } from './sydneyDecorations'
import { SYDNEY_EVENT_DEFINITIONS } from './sydneyEvents'
import { SYDNEY_FACILITY_CATALOG } from './sydneyFacilities'
import { SYDNEY_INITIAL_UNLOCKED_FACILITY_IDS, SYDNEY_MISSIONS } from './sydneyMissions'
import { SYDNEY_FACILITY_SKINS, SYDNEY_ZONES } from './sydneyZones'
import { sydneyWeatherPalette } from './sydneyWeather'
import type { ThemePack } from '../types'

function rectangleCells(minX: number, maxX: number, minY: number, maxY: number) {
  const cells: Array<{ x: number; y: number }> = []
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) cells.push({ x, y })
  }
  return cells
}

const OPERA_HOUSE_PROTECTED_CELLS = rectangleCells(2, 9, 5, 9)
const SYDNEY_TOWER_PROTECTED_CELLS = rectangleCells(46, 48, 6, 8)
const SYDNEY_PROTECTED_ZONES = [
  {
    id: 'opera-house-zone',
    name: '悉尼歌剧院保护区',
    cells: OPERA_HOUSE_PROTECTED_CELLS,
  },
  {
    id: 'sydney-tower-zone',
    name: '悉尼塔保护区',
    cells: SYDNEY_TOWER_PROTECTED_CELLS,
  },
] as const

export const SYDNEY_BACKGROUND_ELEMENT_IDS = [
  'sydney-opera-house',
  'sydney-harbour-bridge',
  'sydney-tower',
  'sydney-lighthouse',
  'sydney-harbour-water',
  'sydney-skyline',
  'sydney-vegetation',
  'sydney-colourful-grove',
  'sydney-park-lighting',
  'harbour-traffic',
] as const

export const SYDNEY_THEME = {
  id: 'sydney',
  version: 1,
  branding: {
    cityName: '悉尼港',
    gameTitle: '小小乐园经理',
    sceneAriaLabel: '悉尼主题公园三维场景',
    tutorialCompleteMessage: '继续自由建设你的悉尼港乐园。',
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
      terrainOverrides: SYDNEY_PROTECTED_ZONES.flatMap((zone) =>
        zone.cells.map((coordinate) => ({ coordinate, terrain: 'protected' as const })),
      ),
    },
    entrance: { x: 24, y: 44 },
    environment: {
      groundSurfaceY: 0.42,
      waterLevel: -0.55,
      backgroundColor: 0x9adcf7,
      fogNear: 110,
      fogFar: 230,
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
    landmarks: [
      { id: 'sydney-opera-house', position: [-38, 0, -36], rotationY: 0.18 },
      { id: 'sydney-harbour-bridge', position: [24, 0, -62] },
      { id: 'sydney-tower', position: [45, 0, -35] },
      { id: 'sydney-lighthouse', position: [68, 0, -5] },
    ],
  },
  scene: {
    landmarks: [
      {
        id: 'sydney-opera-house',
        name: '悉尼歌剧院',
        kind: 'architecture',
        protectedZoneId: 'opera-house-zone',
      },
      {
        id: 'sydney-harbour-bridge',
        name: '悉尼海港大桥',
        kind: 'infrastructure',
      },
      {
        id: 'sydney-tower',
        name: '悉尼塔',
        kind: 'architecture',
        protectedZoneId: 'sydney-tower-zone',
      },
      {
        id: 'sydney-lighthouse',
        name: '海港灯塔',
        kind: 'architecture',
      },
    ],
    ambientElements: [
      { id: 'sydney-harbour-water', name: '悉尼港水域', kind: 'water' },
      { id: 'harbour-promenade', name: '海港步道', kind: 'promenade' },
      {
        id: 'harbour-welcome-gate',
        name: '乐园入口广场',
        kind: 'entrance',
        interactionAnchor: { x: 24, y: 41 },
      },
      { id: 'sydney-skyline', name: '悉尼天际线', kind: 'skyline' },
      {
        id: 'sydney-vegetation',
        name: '桉树、棕榈、诺福克松与瓶刷花园林',
        kind: 'vegetation',
      },
      {
        id: 'sydney-colourful-grove',
        name: '粉黄橙多色树群与灌木花丛',
        kind: 'vegetation',
      },
      { id: 'sydney-park-lighting', name: '海港步道路灯', kind: 'lighting' },
      { id: 'harbour-traffic', name: '海港外围交通', kind: 'traffic' },
    ],
    protectedZones: SYDNEY_PROTECTED_ZONES,
  },
  createWorld: createSydneyWorld,
  facilities: SYDNEY_FACILITY_CATALOG,
  models: {
    facilityModelKeys: [
      'carousel-low-poly',
      'bench-colorful-low-poly',
      'ice-cream-kiosk-low-poly',
      'toilet-koala-low-poly',
      'trash-bin-low-poly',
      'ferris-wheel-harbour-low-poly',
      'harbour-coaster-fixed-track-low-poly',
      'drop-tower-low-poly',
      'water-ride-low-poly',
      'observation-tower-low-poly',
      'harbour-cafe-low-poly',
      'oasis-rest-stop-low-poly',
      'clock-tower-low-poly',
      'cottage-cluster-low-poly',
      'hot-air-balloon-low-poly',
      'paragliding-low-poly',
    ],
    decorationModelKeys: SYDNEY_DECORATION_MODEL_KEYS,
  },
  missions: {
    definitions: SYDNEY_MISSIONS,
    initialUnlockedFacilityIds: SYDNEY_INITIAL_UNLOCKED_FACILITY_IDS,
    referencedFacilityIds: [
      'carousel',
      'bench',
      'ice-cream-shop',
      'toilet',
      'trash-bin',
      'ferris-wheel',
      'roller-coaster',
      'harbour-cafe',
      'drop-tower',
      'water-ride',
      'observation-tower',
    ],
  },
  events: SYDNEY_EVENT_DEFINITIONS,
  weatherPalette: sydneyWeatherPalette,
  content: {
    zonePacks: SYDNEY_ZONES,
    decorations: SYDNEY_DECORATIONS,
    facilitySkins: SYDNEY_FACILITY_SKINS,
  },
  initialState: {
    layoutVersion: 2,
    coins: 500,
    cleanliness: 75,
    roads: [
      { x: 24, y: 44 },
      { x: 24, y: 43 },
      { x: 24, y: 42 },
      { x: 24, y: 41 },
    ],
    facilities: [],
    cameraFocusTargetId: 'sydney-opera-house',
    guide: {
      targetId: 'harbour-welcome-gate',
      approachRoad: { x: 24, y: 41 },
    },
    minimumBuildableRatio: 0.6,
  },
} as const satisfies ThemePack
