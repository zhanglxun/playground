import type { ThemePack } from '../types'
import { ATOLL_LAGOON_THEME } from '../atollLagoon/atollLagoonTheme'
import { WATER_FACILITY_DEFINITIONS, WATER_FACILITY_IDS } from '../../data/waterFacilities'
import { MISSION_METRICS } from '../../domain/missions/TutorialMissionSystem'
import { withWaterFacilities } from '../withWaterFacilities'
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

/** 共用前面主题的全部设施：环礁目录（含嘉年华共享件）+ 三种水上设施，和翡翠孤峰同一套。 */
const facilities = withWaterFacilities(ATOLL_LAGOON_THEME.facilities)

/**
 * 黑沙火山岸：北方苔原海岸、黑沙滩与白色碎浪、玄武岩柱岬角、东侧一小片熔岩入海。
 *
 * 第十一个入口主题（2026-10-06 接入，排在选择页最末、带解锁条件）。场景仍在打磨，
 * 不设专属机制，设施、事件与内容包全部沿用环礁潟湖。
 * 见 `docs/design/specs/黑沙火山岸-场景设计.md`。
 */
export const BLACK_SAND_COAST_THEME: ThemePack = {
  id: 'black-sand-coast',
  version: 1,
  branding: {
    cityName: '黑沙火山岸',
    gameTitle: '黑沙火山岸',
    sceneAriaLabel: '黑沙滩、白色碎浪、苔原平地与远处的矮火山',
    tutorialCompleteMessage: '继续在苔原上建设你的黑沙火山岸乐园。',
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
  facilities,
  models: {
    ...ATOLL_LAGOON_THEME.models,
    facilityModelKeys: [
      ...ATOLL_LAGOON_THEME.models.facilityModelKeys,
      ...WATER_FACILITY_IDS.map((id) => WATER_FACILITY_DEFINITIONS[id].modelKey),
    ],
  },
  missions: {
    // 和翡翠孤峰一样全开放、正常收费：开局 500 金币只够水上摩托，后面的靠门票攒。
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
      {
        id: 'black-sand-first-wake',
        title: '冷海上的第一道白浪',
        rewardLabel: '奖励：150 金币',
        reward: { coins: 150 },
        objectives: [
          {
            id: 'build-jet-ski',
            label: '在沙滩后的苔原边建一座水上摩托',
            metric: MISSION_METRICS.facilityBuilt('jet-ski'),
            target: 1,
          },
          {
            id: 'connect-jet-ski',
            label: '修路把它连到入口',
            metric: MISSION_METRICS.facilityConnected('jet-ski'),
            target: 1,
          },
        ],
      },
      {
        id: 'black-sand-lava-flight',
        title: '从空中看熔岩入海',
        rewardLabel: '奖励：300 金币、1 颗快乐星星',
        reward: { coins: 300, happyStars: 1 },
        objectives: [
          {
            id: 'build-seaplane',
            label: '建一座水上飞机，带游客飞过东岸的熔岩',
            metric: MISSION_METRICS.facilityBuilt('seaplane'),
            target: 1,
          },
        ],
      },
    ],
    initialUnlockedFacilityIds: Object.keys(facilities.definitions),
    referencedFacilityIds: ['jet-ski', 'seaplane'],
  },
  events: ATOLL_LAGOON_THEME.events,
  extensions: [],
  content: {
    ...ATOLL_LAGOON_THEME.content!,
    zonePacks: ATOLL_LAGOON_THEME.content!.zonePacks.map((zone) => ({
      ...zone,
      scope: 'black-sand-coast',
    })),
  },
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
