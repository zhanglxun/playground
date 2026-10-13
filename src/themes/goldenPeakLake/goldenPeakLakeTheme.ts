import type { ThemePack } from '../types'
import { ATOLL_LAGOON_THEME } from '../atollLagoon/atollLagoonTheme'
import { MISSION_METRICS } from '../../domain/missions/TutorialMissionSystem'
import { GOLDEN_PEAK_LAKE_LANDMARKS } from './goldenPeakLakeLandmarks'
import {
  GOLDEN_PEAK_GRID,
  GROUND_Y,
  LAKE_Y,
  goldenPeakHeight,
  goldenPeakTerrainOverrides,
} from './goldenPeakLakeTerrain'
import { createGoldenPeakLakeWorld } from './createGoldenPeakLakeWorld'
import { goldenPeakSaveMigrations } from './goldenPeakSaveMigrations'
import {
  ALPINE_TRANSIT_MODEL_KEYS,
  GOLDEN_PEAK_PRESET_FACILITIES,
  withAlpineTransit,
} from './goldenPeakFacilities'

const FACILITIES = withAlpineTransit(ATOLL_LAGOON_THEME.facilities)

/**
 * 入口格：山谷最南端的草甸，世界 (1, 151)——游客从谷口进来，整片草甸都留给玩家建。
 * v1 的入口在湖南岸 (1, 31)，正在草甸中间，见 `goldenPeakSaveMigrations`。
 */
const entrance = { x: 88, y: 163 }

/**
 * 金峰镜湖：花岗岩退台巨墙与雪峰并立，瀑布落进镜湖，十一孔拱桥上跑小火车，两段索道
 * 连起两座山顶；湖东岸是阿尔卑斯小镇。傍晚日照线沿墙往上爬，最后只剩雪峰金顶（日照金山）。
 *
 * 第十二个入口主题（2026-10-12 接入，排在选择页最末、带解锁条件）。共用环礁潟湖的设施、
 * 事件与内容包，按拍板不放水上设施；小火车与索道是预置、可跟随的设施。
 * 见 `docs/design/specs/金峰镜湖-场景设计.md`。
 */
export const GOLDEN_PEAK_LAKE_THEME: ThemePack = {
  id: 'golden-peak-lake',
  version: 2,
  branding: {
    cityName: '金峰镜湖',
    gameTitle: '金峰镜湖',
    sceneAriaLabel: '花岗岩巨墙与雪峰围住的山谷，瀑布落进湖里，湖东岸是阿尔卑斯小镇',
    tutorialCompleteMessage: '继续在湖畔草甸上建设你的金峰镜湖乐园。',
  },
  world: {
    mapGrid: { ...GOLDEN_PEAK_GRID, terrainOverrides: goldenPeakTerrainOverrides() },
    entrance,
    environment: {
      groundSurfaceY: GROUND_Y,
      waterLevel: LAKE_Y,
      backgroundColor: 0x9cc6e6,
      // 雾推到远山以外：远山的"远"靠偏蓝灰的颜色表达，雾一沾上就漂白成一团云。
      fogNear: 1100,
      fogFar: 1800,
      shadowRadius: 3,
      // 不设 `horizon`：地形本身铺到 ±860，四周是森林坡。
    },
    camera: {
      boundary: 160,
      // 开局一屏：两座峰完整入画（尖峰顶不裁），湖居中，草甸只占下方三成左右（概念图 01）。
      // 仰角约 32°：竖着的岩面占画面大半。
      initialPosition: [16, 223, 212],
      initialTarget: [-8, 34, -94],
      initialZoom: 1.56,
      viewHeight: 300,
      minPolarAngleDegrees: 14,
      maxPolarAngleDegrees: 76,
      minZoom: 0.9,
      maxZoom: 20,
      zoomToCursor: true,
    },
    landmarks: GOLDEN_PEAK_LAKE_LANDMARKS,
    terrainHeightAt: goldenPeakHeight,
  },
  scene: {
    landmarks: [
      { id: 'golden-peak-wall', name: '花岗岩巨墙', kind: 'natural' },
      { id: 'golden-peak-horn', name: '尖峰', kind: 'natural' },
    ],
    ambientElements: [
      { id: 'golden-peak-terrain', name: '谷底草甸、巨墙、尖峰与森林坡', kind: 'promenade' },
      { id: 'golden-peak-water', name: '湖与河', kind: 'water' },
    ],
    protectedZones: [],
  },
  saveMigrations: goldenPeakSaveMigrations(entrance),
  createWorld: createGoldenPeakLakeWorld,
  facilities: FACILITIES,
  models: {
    ...ATOLL_LAGOON_THEME.models,
    facilityModelKeys: [
      ...ATOLL_LAGOON_THEME.models.facilityModelKeys,
      ...ALPINE_TRANSIT_MODEL_KEYS,
    ],
  },
  missions: {
    // 和黑沙岸一样全开放、正常收费；任务带玩家先认识两条观光交通，再在湖畔草甸上起步。
    definitions: [
      {
        id: 'golden-peak-look-around',
        title: '认识山谷',
        rewardLabel: '奖励：100 金币',
        reward: { coins: 100 },
        objectives: [
          {
            id: 'golden-peak-camera',
            label: '缩放镜头，看巨墙、瀑布和雪峰',
            metric: MISSION_METRICS.cameraZoomed,
            target: 1,
          },
        ],
      },
      {
        id: 'golden-peak-first-ride',
        title: '湖畔的第一座游乐设施',
        rewardLabel: '奖励：150 金币',
        reward: { coins: 150 },
        objectives: [
          {
            id: 'golden-peak-build-ride',
            label: '在湖南岸的草甸上建一座旋转木马',
            metric: MISSION_METRICS.facilityBuilt('carousel'),
            target: 1,
          },
          {
            id: 'golden-peak-connect-ride',
            label: '修路把它连到入口',
            metric: MISSION_METRICS.facilityConnected('carousel'),
            target: 1,
          },
        ],
      },
    ],
    initialUnlockedFacilityIds: Object.keys(FACILITIES.definitions),
    referencedFacilityIds: ['carousel'],
  },
  events: ATOLL_LAGOON_THEME.events,
  extensions: [],
  content: {
    ...ATOLL_LAGOON_THEME.content!,
    zonePacks: ATOLL_LAGOON_THEME.content!.zonePacks.map((zone) => ({
      ...zone,
      scope: 'golden-peak-lake',
    })),
  },
  weatherPalette: {
    ...ATOLL_LAGOON_THEME.weatherPalette,
    // 天顶清亮的浅蓝，往地平线泛成薄雾白：远山的蓝灰剪影衬在亮处，才有"山外有山"的空气感。
    skyGradient: { day: 0xe4eef0, night: 0x1b2742, dawn: 0xf3cdb6, dusk: 0xffb486 },
    // 黄昏天顶：偏蓝紫的暖粉，地平线一层橘色（日照金山背后的天）。
    twilightSky: { dawn: 0xd9c4cc, dusk: 0xb59ad0 },
    sky: {
      sunny: { day: 0x9fcdf1, night: 0x0f2340 },
      cloudy: { day: 0xa6b4c0, night: 0x15253a },
      rain: { day: 0x7c8d9c, night: 0x17263a },
      fog: { day: 0xbcc8d0, night: 0x2f4150 },
    },
    lighting: {
      twilightAmbientLift: 0.55,
      phases: {
        // 天光压低、太阳偏暖：岩面有亮面暗面、草甸有阳光感（天光太强时整张画面是平的）。
        day: { sun: 0xffe4bc, hemisphereSky: 0x97abc0, hemisphereGround: 0x56614b },
        dawn: { sun: 0xffd0a6, hemisphereSky: 0xc4c8e6, hemisphereGround: 0x7a7286 },
        // 黄昏：谷里是通透的蓝紫阴影（天光偏蓝、稍亮），太阳只打在高处。
        dusk: { sun: 0xffa86a, hemisphereSky: 0x9aaee6, hemisphereGround: 0x5e6f76 },
      },
    },
  },
  initialState: {
    layoutVersion: 2,
    coins: 500,
    cleanliness: 90,
    roads: [entrance],
    // 小火车与双峰索道：预置、不可移动不可拆，售票亭在小镇南缘。
    facilities: GOLDEN_PEAK_PRESET_FACILITIES,
    cameraFocusTargetId: 'golden-peak-wall',
    guide: { targetId: 'golden-peak-wall', approachRoad: entrance },
    minimumBuildableRatio: 0.3,
  },
}
