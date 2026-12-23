import { MISSION_METRICS } from '../../domain/missions/TutorialMissionSystem'
import type { MissionDefinition } from '../../domain/missions/TutorialMissionSystem'
import { ATOLL_LAGOON_THEME } from '../atollLagoon/atollLagoonTheme'
import type { ThemePack } from '../types'
import { createWhaleIsleWorld } from './createWhaleIsleWorld'
import { WHALE_ISLE_LANDMARKS } from './whaleIsleLandmarks'
import { isleFootprints } from './whaleIsleLayout'
import { GROUND_Y, WHALE_GRID, isleHeightAt, whaleTerrainOverrides } from './whaleIsleTerrain'

/** 穿过鲸骨门、村子靠草地那头的一格。 */
const entrance = { x: 69, y: 24 }

/** 草稿期的占位任务；正式任务链（一步步把鲸逗醒）见设计稿 §5，第二关接入。 */
const WHALE_ISLE_MISSIONS = [
  {
    id: 'whale-isle-look-around',
    title: '认识鲸屿',
    rewardLabel: '看一看这座安静的小岛',
    reward: { coins: 0 },
    objectives: [
      {
        id: 'whale-isle-camera',
        label: '缩放镜头，看看海湾、樱花林和岛尾的月牙石',
        metric: MISSION_METRICS.cameraZoomed,
        target: 1,
      },
    ],
  },
] as const satisfies readonly MissionDefinition[]

/**
 * 鲸屿（草稿，2026-12-23 立项）：一座会醒来的岛。
 *
 * 设施规则与事件暂借环礁潟湖；本主题的专属玩法见 `docs/design/specs/鲸屿-场景设计.md`。
 */
export const WHALE_ISLE_THEME: ThemePack = {
  ...ATOLL_LAGOON_THEME,
  id: 'whale-isle',
  version: 1,
  branding: {
    cityName: '鲸屿',
    gameTitle: '鲸屿',
    sceneAriaLabel: '新月形海岛：樱花林坡、渔村、海湾码头与岛前灯塔',
    tutorialCompleteMessage: '继续在这座小岛上建设你的乐园。',
  },
  world: {
    mapGrid: { ...WHALE_GRID, terrainOverrides: whaleTerrainOverrides(isleFootprints()) },
    entrance,
    environment: {
      groundSurfaceY: GROUND_Y,
      waterLevel: 0,
      backgroundColor: 0x0b3f6b,
      fogNear: 700,
      fogFar: 1100,
      shadowRadius: 3,
    },
    camera: {
      boundary: 150,
      // 从海湾一侧、略偏左看：鲸的眼睛、尾鳍的白斑、村子的正面都朝这边。
      initialPosition: [-76, 190, 292],
      initialTarget: [12, 0, 34],
      initialZoom: 2.4,
      viewHeight: 300,
      minPolarAngleDegrees: 14,
      maxPolarAngleDegrees: 76,
      minZoom: 0.8,
      maxZoom: 20,
      zoomToCursor: true,
    },
    landmarks: WHALE_ISLE_LANDMARKS,
    terrainHeightAt: isleHeightAt,
  },
  scene: {
    landmarks: [{ id: 'whale-isle-lighthouse', name: '船头灯塔', kind: 'architecture' }],
    ambientElements: [{ id: 'whale-isle-ground', name: '草地、沙滩与林坡', kind: 'promenade' }],
    protectedZones: [],
  },
  createWorld: createWhaleIsleWorld,
  missions: {
    definitions: WHALE_ISLE_MISSIONS,
    initialUnlockedFacilityIds: Object.keys(ATOLL_LAGOON_THEME.facilities.definitions),
    referencedFacilityIds: [],
  },
  extensions: [],
  content: {
    ...ATOLL_LAGOON_THEME.content!,
    zonePacks: ATOLL_LAGOON_THEME.content!.zonePacks.map((zone) => ({
      ...zone,
      scope: 'whale-isle',
    })),
  },
  weatherPalette: {
    ...ATOLL_LAGOON_THEME.weatherPalette,
    lighting: {
      twilightAmbientLift: 1.5,
      phases: {
        day: { sun: 0xfff2df, hemisphereSky: 0xdcedf8, hemisphereGround: 0x6f8a6c },
        dawn: { sun: 0xffcfae, hemisphereSky: 0xdcc8d8, hemisphereGround: 0x86788a },
        // 傍晚：直射光是蜜桃色，天光留在淡紫——鲸背一半金一半紫。
        dusk: { sun: 0xffa66e, hemisphereSky: 0xc9b2dc, hemisphereGround: 0x86708c },
        // 夜里要"通透的蓝"，不是黑：星斑和灯火都得有东西可衬。
        night: { sun: 0xa9c2f2, hemisphereSky: 0xb4c8f0, hemisphereGround: 0x66749c },
      },
    },
  },
  initialState: {
    layoutVersion: 1,
    coins: 500,
    cleanliness: 90,
    roads: [entrance],
    facilities: [],
    cameraFocusTargetId: 'whale-isle-lighthouse',
    guide: { targetId: 'whale-isle-lighthouse', approachRoad: entrance },
    minimumBuildableRatio: 0.6,
  },
}
