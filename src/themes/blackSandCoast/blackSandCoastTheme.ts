import type { ThemePack } from '../types'
import { ATOLL_LAGOON_THEME } from '../atollLagoon/atollLagoonTheme'
import { MISSION_METRICS } from '../../domain/missions/TutorialMissionSystem'
import { BLACK_SAND_COAST_LANDMARKS } from './blackSandCoastLandmarks'
import {
  BLACK_SAND_GRID,
  GROUND_Y,
  blackSandHeight,
  blackSandTerrainOverrides,
} from './blackSandTerrain'
import { createBlackSandWorld } from './createBlackSandWorld'

/** 入口格：沙滩西段后面的苔原上，世界 (-20, 48)。 */
const entrance = { x: 78, y: 112 }

/**
 * 黑沙火山岸——**草稿**（样板阶段，只给开发工具用，不进主题选择页、不进存档）。
 *
 * 设施目录暂借环礁潟湖，毕业时按用户拍板换成"共用前面全部主题的设施"。
 * 见 `docs/design/specs/黑沙火山岸-场景设计.md`。
 */
export const BLACK_SAND_COAST_THEME: ThemePack = {
  id: 'black-sand-coast',
  version: 1,
  branding: {
    cityName: '黑沙火山岸',
    gameTitle: '黑沙火山岸 · 样板预览',
    sceneAriaLabel: '黑沙滩、白色碎浪、苔原平地与远处的矮火山',
    tutorialCompleteMessage: '黑沙火山岸仍在样板阶段。',
  },
  world: {
    mapGrid: { ...BLACK_SAND_GRID, terrainOverrides: blackSandTerrainOverrides() },
    entrance,
    environment: {
      groundSurfaceY: GROUND_Y,
      waterLevel: 0,
      backgroundColor: 0x1b4f78,
      fogNear: 500,
      fogFar: 860,
      shadowRadius: 3,
      // 不设 `horizon`：不透明大平面会挡住水下地形。地形本身铺到 ±860。
    },
    camera: {
      boundary: 150,
      // 从南边看过来：黑沙滩在前景，火山压在画面上沿，熔岩入海在右缘。
      initialPosition: [40, 210, 250],
      initialTarget: [0, 0, 15],
      initialZoom: 1.5,
      viewHeight: 300,
      minPolarAngleDegrees: 14,
      maxPolarAngleDegrees: 76,
      minZoom: 0.8,
      maxZoom: 20,
      zoomToCursor: true,
    },
    landmarks: BLACK_SAND_COAST_LANDMARKS,
    terrainHeightAt: blackSandHeight,
  },
  scene: {
    landmarks: [
      { id: 'black-sand-volcano', name: '火山口', kind: 'natural' },
      { id: 'black-sand-chapel', name: '海岸小教堂', kind: 'architecture' },
      { id: 'black-sand-lookout', name: '熔岩观景台', kind: 'architecture' },
    ],
    ambientElements: [
      { id: 'black-sand-terrain', name: '苔原、火山与黑沙滩', kind: 'promenade' },
      { id: 'black-sand-water', name: '北大西洋与碎浪', kind: 'water' },
    ],
    protectedZones: [],
  },
  createWorld: createBlackSandWorld,
  facilities: ATOLL_LAGOON_THEME.facilities,
  models: ATOLL_LAGOON_THEME.models,
  missions: {
    definitions: [
      {
        id: 'black-sand-look-around',
        title: '认识黑沙海岸',
        rewardLabel: '看一看黑沙滩上的浪',
        reward: { coins: 0 },
        objectives: [
          {
            id: 'black-sand-camera',
            label: '缩放镜头，看浪推上黑沙滩',
            metric: MISSION_METRICS.cameraZoomed,
            target: 1,
          },
        ],
      },
    ],
    initialUnlockedFacilityIds: Object.keys(ATOLL_LAGOON_THEME.facilities.definitions),
    referencedFacilityIds: [],
  },
  events: ATOLL_LAGOON_THEME.events,
  extensions: [],
  weatherPalette: {
    ...ATOLL_LAGOON_THEME.weatherPalette,
    sky: {
      sunny: { day: 0x8fb6c8, night: 0x10284a },
      cloudy: { day: 0x9aaab6, night: 0x14263a },
      rain: { day: 0x74899a, night: 0x18283a },
      fog: { day: 0xb2c2c8, night: 0x304350 },
    },
    lighting: {
      phases: {
        day: { sun: 0xfff0dc, hemisphereSky: 0xd2e1f5, hemisphereGround: 0x7d8a78 },
        dawn: { sun: 0xffd2a8, hemisphereSky: 0xc2c8e6, hemisphereGround: 0x7a7286 },
        dusk: { sun: 0xffb98e, hemisphereSky: 0xa9b2de, hemisphereGround: 0x6f6688 },
        night: { sun: 0x91addb, hemisphereSky: 0xa2b4d2, hemisphereGround: 0x525d78 },
      },
    },
  },
  initialState: {
    layoutVersion: 1,
    coins: 500,
    cleanliness: 90,
    roads: [entrance],
    facilities: [],
    cameraFocusTargetId: 'black-sand-volcano',
    guide: { targetId: 'black-sand-volcano', approachRoad: entrance },
    minimumBuildableRatio: 0.6,
  },
}
