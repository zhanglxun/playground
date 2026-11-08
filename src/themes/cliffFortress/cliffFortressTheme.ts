import type { ThemePack, LandmarkDefinition } from '../types'
import type { ThemeFacilityCatalog } from '../createThemeFacilityCatalog'
import { ATOLL_LAGOON_THEME } from '../atollLagoon/atollLagoonTheme'
import { CLIFF_LAYOUT, CLIFF_GRID, cliffTerrainOverrides } from './cliffFortressTerrain'
import { CLIFF_FORTRESS_LANDMARKS } from './cliffFortressLandmarks'
import { createCliffFortressWorld } from './createCliffFortressWorld'
import { MISSION_METRICS } from '../../domain/missions/TutorialMissionSystem'

const entrance = { x: 27, y: 48 } // world (7,-15), inland after concept-coast fitting.
/**
 * 1.17.0 起这座岛是**海防塔防**主题：没有游乐设施、没有游客，建造菜单为空，
 * 工事由 `defense/` 下的控制器自己管（炮位、波次、金币都在它里面）。
 */
const NO_FACILITIES: ThemeFacilityCatalog = {
  definitions: {},
  presentations: {},
  menuItems: [],
  categories: [],
  sharedFacilityIds: [],
  themeSpecificFacilityIds: [],
}

export const CLIFF_FORTRESS_THEME: ThemePack = {
  id: 'cliff-fortress',
  version: 1,
  branding: {
    cityName: '崖岛要塞',
    gameTitle: '崖岛要塞 · 海防战',
    sceneAriaLabel: '狭长海崖、折桥要塞与灯塔海湾',
    tutorialCompleteMessage: '守住要塞，迎接下一波海盗！',
  },
  world: {
    mapGrid: { ...CLIFF_GRID, terrainOverrides: cliffTerrainOverrides() },
    entrance,
    environment: {
      groundSurfaceY: 12,
      waterLevel: 0,
      backgroundColor: 0x125c88,
      fogNear: 160,
      fogFar: 400,
      // 刻意不设 `horizon`：它是 y=-0.18 的**不透明**大平面，会把 -1.2～-9.3 的采样海床
      // 整个挡住，深浅感就全没了。海床本身铺到 ±1600（比底板的 1200 还大）、远端就是深海色，
      // 填地平线的活它自己干了——珊瑚秘湾同样不设 horizon，靠 ±1500 的海床裙边。
    },
    camera: {
      boundary: 125,
      initialPosition: [146, 135, 199],
      initialTarget: [24, 5, 16],
      viewHeight: 145,
      minPolarAngleDegrees: 24,
      maxPolarAngleDegrees: 75,
      minZoom: 0.45,
      maxZoom: 5,
    },
    landmarks: CLIFF_FORTRESS_LANDMARKS,
  },
  scene: {
    landmarks: CLIFF_LAYOUT.landmarks.map((p) => ({
      id: p.id,
      name: p.name,
      kind: p.kind as LandmarkDefinition['kind'],
    })),
    ambientElements: [
      { id: 'cliff-terrain', name: '海崖主岛与外伸岬岛', kind: 'promenade' },
      { id: 'cliff-water', name: '深海、浅湾与迎岸浪', kind: 'water' },
    ],
    protectedZones: [],
  },
  createWorld: createCliffFortressWorld,
  facilities: NO_FACILITIES,
  models: { facilityModelKeys: [] },
  missions: {
    definitions: [
      {
        id: 'cliff-look-around',
        title: '认识崖岛海岸',
        rewardLabel: '观察岛上的地标',
        reward: { coins: 0 },
        objectives: [
          {
            id: 'cliff-camera',
            label: '缩放镜头，看看要塞、码头与海湾',
            metric: MISSION_METRICS.cameraZoomed,
            target: 1,
          },
        ],
      },
    ],
    initialUnlockedFacilityIds: [],
    referencedFacilityIds: [],
  },
  events: ATOLL_LAGOON_THEME.events,
  extensions: [],
  weatherPalette: {
    ...ATOLL_LAGOON_THEME.weatherPalette,
    sky: {
      sunny: { day: 0x8db8c6, night: 0x112f50 },
      cloudy: { day: 0x9badb8, night: 0x14283c },
      rain: { day: 0x748c9a, night: 0x18293b },
      fog: { day: 0xb3c5c9, night: 0x324650 },
    },
    fogRange: {
      sunny: { near: 3, far: 9 },
      cloudy: { near: 2, far: 7 },
      rain: { near: 1, far: 6 },
      fog: { near: 0, far: 4 },
    },
    sunIntensity: { sunny: 3.2, cloudy: 1.5, rain: 1, fog: 0.8 },
    lighting: {
      phases: {
        day: { sun: 0xffecd0, hemisphereSky: 0xd5e3fa, hemisphereGround: 0x8f8196 },
        dawn: { sun: 0xffd0a0, hemisphereSky: 0xc5cbea, hemisphereGround: 0x85758c },
        dusk: { sun: 0xffbe94, hemisphereSky: 0xb6bde2, hemisphereGround: 0x82738e },
      },
    },
  },
  initialState: {
    layoutVersion: 1,
    coins: 500,
    cleanliness: 90,
    roads: [entrance],
    facilities: [],
    cameraFocusTargetId: 'cliff-lighthouse',
    guide: { targetId: 'cliff-lighthouse', approachRoad: entrance },
    minimumBuildableRatio: 0.6,
  },
}
