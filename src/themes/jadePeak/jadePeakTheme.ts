import type { ThemePack } from '../types'
import { ATOLL_LAGOON_THEME } from '../atollLagoon/atollLagoonTheme'
import { MISSION_METRICS } from '../../domain/missions/TutorialMissionSystem'
import { GROUND_Y, JADE_GRID, jadeEntranceCell, jadeTerrainOverrides } from './jadePeakTerrain'
import { JADE_PEAK_LANDMARKS } from './jadePeakLandmarks'
import { JADE_PALM_GROVES } from './jadePeakPalmGroves'
import { createJadePeakWorld } from './createJadePeakWorld'

// 从高度场推导，不写坐标字面量——手写的那个曾落在沙滩坡道上。
const entrance = jadeEntranceCell()

/**
 * 翡翠孤峰：火山孤峰 + 环礁潟湖。
 *
 * 第十个入口主题。场景已进入标准 Game；专属水上设施与生活化游客行为继续迭代。
 * 当前共享环礁潟湖的设施与天气规则。
 *
 * 见 `docs/planning/翡翠孤峰-场景建设方案.md`。
 */
export const JADE_PEAK_THEME: ThemePack = {
  id: 'jade-peak',
  version: 1,
  branding: {
    cityName: '翡翠孤峰',
    gameTitle: '翡翠孤峰',
    sceneAriaLabel: '环礁中央的火山孤峰、绿松石潟湖与外围礁环',
    tutorialCompleteMessage: '继续沿海岸建设你的翡翠孤峰乐园。',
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
      shadowRadius: 3,
      // 刻意不设 `horizon`：它是不透明大平面，会挡住水下地形，深浅感就没了。
      // 地形本身铺到 ±2400，填地平线的活它自己干了——珊瑚秘湾同理。
    },
    camera: {
      boundary: 310,
      // 与其他海岛主题相近的斜俯视（约 54° 极角），朝向孤峰南坡：山岚小舍与水屋码头
      // 都在取景框内。管理员截图核定的默认机位，见 docs/planning/翡翠孤峰-场景建设方案.md。
      initialPosition: [235, 197, -170],
      initialTarget: [15, 0, -15],
      // 300 / 2.25 ≈ 133 的实际取景高度，让开场就是小舍+水屋这组近景，而不是整座孤峰的远景。
      initialZoom: 2.25,
      viewHeight: 300,
      minPolarAngleDegrees: 14,
      maxPolarAngleDegrees: 76,
      minZoom: 0.4,
      // 300 / 20 = 15 world units at maximum zoom, matching Coral Cove's 60 / 4.
      maxZoom: 20,
      zoomToCursor: true,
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
      ...JADE_PALM_GROVES.map((grove, index) => ({
        id: grove.id,
        name: `椰林丛 ${index + 1}`,
        kind: 'natural' as const,
      })),
      ...[1, 2, 3].map((index) => ({
        id: `jade-driftwood-${index}`,
        name: `沙滩漂流木 ${index}`,
        kind: 'natural' as const,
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
  content: {
    ...ATOLL_LAGOON_THEME.content!,
    zonePacks: ATOLL_LAGOON_THEME.content!.zonePacks.map((zone) => ({
      ...zone,
      scope: 'jade-peak',
    })),
  },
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
