import type { ThemePack } from '../types'
import { ATOLL_LAGOON_THEME } from '../atollLagoon/atollLagoonTheme'
import { MISSION_METRICS } from '../../domain/missions/TutorialMissionSystem'
import { GROUND_Y, JADE_GRID, jadeEntranceCell, jadeTerrainOverrides } from './jadePeakTerrain'
import { JADE_PEAK_LANDMARKS } from './jadePeakLandmarks'
import { createJadePeakWorld } from './createJadePeakWorld'

// 从高度场推导，不写坐标字面量——手写的那个曾落在沙滩坡道上。
const entrance = jadeEntranceCell()

/**
 * 翡翠孤峰：火山孤峰 + 环礁潟湖。
 *
 * **阶段 A 灰模**——形体、水色、比例对不对是这一轮唯一要看的东西。设施、任务、天气暂时
 * 沿用环礁潟湖，不代表玩法已定；专属的水上设施在阶段 D。
 *
 * 见 `docs/planning/翡翠孤峰-场景建设方案.md`。
 */
export const JADE_PEAK_THEME: ThemePack = {
  id: 'jade-peak',
  version: 1,
  branding: {
    cityName: '翡翠孤峰',
    gameTitle: '翡翠孤峰 · 山脊与冠层精修',
    sceneAriaLabel: '环礁中央的火山孤峰、绿松石潟湖与外围礁环',
    tutorialCompleteMessage: '翡翠孤峰仍在灰模验证阶段。',
  },
  world: {
    mapGrid: { ...JADE_GRID, terrainOverrides: jadeTerrainOverrides() },
    entrance,
    environment: {
      groundSurfaceY: GROUND_Y,
      waterLevel: 0,
      backgroundColor: 0x0b3f6b,
      // 雾要在地形裙边（±860）之前收口，让边界藏进雾里而不是露出一条硬边。
      fogNear: 500,
      fogFar: 860,
      // 刻意不设 `horizon`：它是不透明大平面，会挡住水下地形，深浅感就没了。
      // 地形本身铺到 ±2400，填地平线的活它自己干了——珊瑚秘湾同理。
    },
    camera: {
      boundary: 310,
      // 参考是航拍俯视：机位抬高、压扁斜度，别让它变成近乎平视。
      initialPosition: [140, 390, 180],
      initialTarget: [0, 3, 0],
      viewHeight: 355,
      minPolarAngleDegrees: 14,
      maxPolarAngleDegrees: 76,
      minZoom: 0.4,
      maxZoom: 6,
    },
    landmarks: JADE_PEAK_LANDMARKS,
  },
  scene: {
    landmarks: [
      { id: 'jade-summit', name: '孤峰顶', kind: 'natural' },
      { id: 'jade-mountain-cottage', name: '山岚小舍与花园', kind: 'architecture' },
      ...[1, 2, 3, 4].map((i) => ({
        id: `jade-waterhouse-${i}`,
        name: `水屋 ${i}`,
        kind: 'architecture' as const,
      })),
    ],
    ambientElements: [{ id: 'jade-terrain', name: '孤峰、潟湖与礁环', kind: 'promenade' }],
    protectedZones: [],
  },
  createWorld: createJadePeakWorld,
  facilities: ATOLL_LAGOON_THEME.facilities,
  models: ATOLL_LAGOON_THEME.models,
  missions: {
    definitions: [
      {
        id: 'jade-look-around',
        title: '认识翡翠孤峰',
        rewardLabel: '观察孤峰与礁环',
        reward: { coins: 0 },
        objectives: [
          {
            id: 'jade-camera',
            label: '缩放镜头，看清孤峰、潟湖与外围礁环',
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
  weatherPalette: ATOLL_LAGOON_THEME.weatherPalette,
  initialState: {
    layoutVersion: 1,
    coins: 500,
    cleanliness: 90,
    roads: [entrance],
    facilities: [],
    cameraFocusTargetId: 'jade-summit',
    guide: { targetId: 'jade-summit', approachRoad: entrance },
    minimumBuildableRatio: 0.6,
  },
}
