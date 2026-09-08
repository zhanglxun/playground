import { withCarnivalFacilities } from '../withCarnivalFacilities'
import { createGlacierAuroraWorld } from './createGlacierAuroraWorld'
import { GLACIER_AURORA_LANDMARKS } from './glacierAuroraLandmarks'
import { GLACIER_AURORA_FACILITY_CATALOG } from './glacierAuroraFacilities'
import {
  GLACIER_AURORA_DECORATION_MODEL_KEYS,
  GLACIER_AURORA_DECORATIONS,
  GLACIER_AURORA_FACILITY_SKINS,
  GLACIER_AURORA_ZONES,
} from './glacierAuroraDecorations'
import type { ParkEventDefinition, ParkEventType } from '../../domain/events/ParkEvent'
import {
  GLACIER_AURORA_INITIAL_UNLOCKED_FACILITY_IDS,
  GLACIER_AURORA_MISSIONS,
} from './glacierAuroraMissions'
import { glacierAuroraWeatherPalette } from './glacierAuroraWeather'
import {
  CELL_SIZE,
  GLACIER_TOP_Y,
  GLACIER_WATER_LEVEL,
  MAP_HEIGHT,
  MAP_WIDTH,
  ORIGIN_WORLD_X,
  ORIGIN_WORLD_Z,
  createTerrainOverrides,
  protectedCells,
} from './glacierAuroraTerrain'
import type { ThemePack } from '../types'

const GLACIER_PROTECTED_ZONE = {
  id: 'glacier-shelf-protected-zone',
  name: '冰台边缘与断裂保护区',
  cells: protectedCells(),
} as const

const GLACIER_EVENTS = {
  'rain-shower': {
    id: 'rain-shower',
    name: '短时飘雪',
    kind: 'timed',
    activeLabel: '游客步行减速',
    effects: { walkingSpeedMultiplier: 0.78 },
    durationSeconds: 45,
    cooldownSeconds: 120,
    weight: 4,
  },
  'visitor-surge': {
    id: 'visitor-surge',
    name: '晚霞观景潮',
    kind: 'timed',
    activeLabel: '入园上限 +10',
    effects: { visitorTargetBonus: 10 },
    durationSeconds: 60,
    cooldownSeconds: 150,
    weight: 3,
  },
  'facility-breakdown': {
    id: 'facility-breakdown',
    name: '设施结冰',
    kind: 'facility-breakdown',
    activeLabel: '正在除冰',
    effects: {},
    durationSeconds: 0,
    cooldownSeconds: 180,
    weight: 2,
  },
} as const satisfies Record<ParkEventType, ParkEventDefinition>

export const GLACIER_AURORA_THEME = withCarnivalFacilities({
  id: 'glacier-aurora',
  version: 1,
  branding: {
    cityName: '冰川极光',
    gameTitle: '小小乐园经理',
    sceneAriaLabel: '冰海厚冰台与晚霞营地三维场景',
    tutorialCompleteMessage: '继续在连贯的中央冰台上建设你的极地乐园。',
  },
  world: {
    mapGrid: {
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      cellSize: CELL_SIZE,
      originWorldX: ORIGIN_WORLD_X,
      originWorldZ: ORIGIN_WORLD_Z,
      buildableRadius: 80,
      buildableHalfWidth: 80,
      buildableHalfDepth: 80,
      terrainOverrides: createTerrainOverrides(),
    },
    entrance: { x: 60, y: 44 },
    environment: {
      groundSurfaceY: GLACIER_TOP_Y,
      waterLevel: GLACIER_WATER_LEVEL,
      backgroundColor: 0x789fbe,
      fogNear: 155,
      fogFar: 330,
      horizon: { color: 0x16486a, y: -0.08 },
    },
    camera: {
      boundary: 76,
      initialPosition: [175, 91, 210],
      initialTarget: [0, 8, 0],
      viewHeight: 150,
      minPolarAngleDegrees: 24,
      maxPolarAngleDegrees: 80,
      minZoom: 0.7,
      maxZoom: 4.5,
    },
    landmarks: GLACIER_AURORA_LANDMARKS,
  },
  scene: {
    landmarks: [
      {
        id: 'glacier-camp',
        name: '冰穹营地',
        kind: 'architecture',
        interactionAnchor: { x: 56, y: 44 },
      },
      {
        id: 'glacier-north-wall',
        name: '北侧蓝冰前缘',
        kind: 'natural',
        protectedZoneId: GLACIER_PROTECTED_ZONE.id,
      },
      {
        id: 'glacier-south-fracture',
        name: '南侧断裂冰壁',
        kind: 'natural',
        protectedZoneId: GLACIER_PROTECTED_ZONE.id,
      },
    ],
    ambientElements: [
      { id: 'glacier-ice-shelf', name: '中央厚冰台', kind: 'skyline' },
      { id: 'glacier-ocean', name: '环岛冰海', kind: 'water' },
      { id: 'glacier-drift-ice', name: '外围漂浮冰', kind: 'watercraft' },
      { id: 'glacier-marine-life', name: '浮冰动物栖息地', kind: 'watercraft' },
      { id: 'glacier-icebreaker', name: '极光号破冰船', kind: 'watercraft' },
    ],
    protectedZones: [GLACIER_PROTECTED_ZONE],
  },
  createWorld: createGlacierAuroraWorld,
  facilities: GLACIER_AURORA_FACILITY_CATALOG,
  models: {
    facilityModelKeys: Object.values(GLACIER_AURORA_FACILITY_CATALOG.definitions).map(
      ({ modelKey }) => modelKey,
    ),
    decorationModelKeys: GLACIER_AURORA_DECORATION_MODEL_KEYS,
  },
  missions: {
    definitions: GLACIER_AURORA_MISSIONS,
    initialUnlockedFacilityIds: GLACIER_AURORA_INITIAL_UNLOCKED_FACILITY_IDS,
    referencedFacilityIds: Object.keys(GLACIER_AURORA_FACILITY_CATALOG.definitions),
  },
  events: GLACIER_EVENTS,
  content: {
    zonePacks: GLACIER_AURORA_ZONES,
    decorations: GLACIER_AURORA_DECORATIONS,
    facilitySkins: GLACIER_AURORA_FACILITY_SKINS,
  },
  weatherPalette: glacierAuroraWeatherPalette,
  initialState: {
    layoutVersion: 1,
    coins: 500,
    cleanliness: 80,
    roads: [
      { x: 60, y: 44 },
      { x: 59, y: 44 },
      { x: 58, y: 44 },
      { x: 57, y: 44 },
      { x: 56, y: 44 },
    ],
    facilities: [],
    cameraFocusTargetId: 'glacier-camp',
    guide: { targetId: 'glacier-camp', approachRoad: { x: 56, y: 44 } },
    minimumBuildableRatio: 0.9,
  },
} as const satisfies ThemePack)
