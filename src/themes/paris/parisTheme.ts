import type { ThemePack } from '../types'
import { PARIS_THEME_SAMPLE } from '../samples/paris/parisThemeSample'
import { PARIS_DECORATIONS, PARIS_DECORATION_MODEL_KEYS } from './parisDecorations'
import { PARIS_FACILITY_SKINS, PARIS_ZONES } from './parisZones'
import {
  MISSION_METRICS,
  type MissionDefinition,
} from '../../domain/missions/TutorialMissionSystem'
import { createParisWorld } from './createParisWorld'

const PARIS_MISSIONS: readonly MissionDefinition[] = [
  ...PARIS_THEME_SAMPLE.missions.definitions,
  {
    id: 'paris-art-garden',
    title: '完成艺术花园',
    rewardLabel: '奖励：150 金币、1 颗艺术星星',
    reward: { coins: 150, happyStars: 1, unlockFacilityIds: ['harbour-cafe'] },
    objectives: [
      {
        id: 'build-fountain',
        label: '建造艺术喷泉',
        metric: MISSION_METRICS.decorationBuilt('garden-fountain'),
        target: 1,
      },
      {
        id: 'build-flowerbed',
        label: '建造法式花坛',
        metric: MISSION_METRICS.decorationBuilt('french-flowerbed'),
        target: 1,
      },
      {
        id: 'form-art-garden',
        label: '让艺术花园装饰相邻成区',
        metric: MISSION_METRICS.zoneFormed('art-garden'),
        target: 1,
      },
    ],
  },
  {
    id: 'paris-seine-corner',
    title: '建设塞纳河畔角落',
    rewardLabel: '奖励：200 金币，解锁自由建造',
    reward: { coins: 200, unlockFreeBuild: true },
    objectives: [
      {
        id: 'build-cafe',
        label: '建造左岸咖啡亭',
        metric: MISSION_METRICS.facilityBuilt('harbour-cafe'),
        target: 1,
      },
      {
        id: 'form-seine-zone',
        label: '完成塞纳河畔主题区',
        metric: MISSION_METRICS.zoneFormed('seine-riverside'),
        target: 1,
      },
    ],
  },
]

export const PARIS_THEME: ThemePack = {
  ...PARIS_THEME_SAMPLE,
  id: 'paris',
  version: 1,
  createWorld: createParisWorld,
  branding: {
    ...PARIS_THEME_SAMPLE.branding,
    cityName: '巴黎',
    sceneAriaLabel: '巴黎塞纳河艺术主题乐园三维场景',
  },
  models: { ...PARIS_THEME_SAMPLE.models, decorationModelKeys: PARIS_DECORATION_MODEL_KEYS },
  world: {
    ...PARIS_THEME_SAMPLE.world,
    camera: {
      ...PARIS_THEME_SAMPLE.world.camera,
      initialPosition: [64, 58, 70],
      initialTarget: [2, 0, -9],
      viewHeight: 58,
    },
  },
  scene: {
    ...PARIS_THEME_SAMPLE.scene,
    landmarks: [
      ...PARIS_THEME_SAMPLE.scene.landmarks,
      {
        id: 'eiffel-tower-silhouette',
        name: '远景埃菲尔铁塔',
        kind: 'architecture',
        worldPosition: [24, 0, -50],
      },
    ],
    ambientElements: [
      ...PARIS_THEME_SAMPLE.scene.ambientElements,
      { id: 'seine-riverbanks', name: '塞纳河石砌河岸', kind: 'promenade' },
      { id: 'paris-bridges', name: '巴黎河桥', kind: 'promenade' },
      { id: 'paris-city-skyline', name: '巴黎城市轮廓', kind: 'skyline' },
      { id: 'paris-park-entrance', name: '巴黎乐园入口', kind: 'entrance' },
      { id: 'paris-road-traffic', name: '巴黎道路车辆', kind: 'traffic' },
      { id: 'seine-boats', name: '塞纳河游船', kind: 'watercraft' },
      { id: 'paris-iron-lamps', name: '巴黎铁艺路灯', kind: 'lighting' },
    ],
  },
  missions: { ...PARIS_THEME_SAMPLE.missions, definitions: PARIS_MISSIONS },
  content: {
    zonePacks: PARIS_ZONES,
    decorations: PARIS_DECORATIONS,
    facilitySkins: PARIS_FACILITY_SKINS,
  },
  initialState: {
    ...PARIS_THEME_SAMPLE.initialState,
    layoutVersion: 2,
    decorations: [
      {
        id: 'paris-guide-easel',
        definitionId: 'artist-easel',
        gridPosition: { x: 18, y: 39 },
        rotation: 0,
      },
      {
        id: 'paris-guide-shrub',
        definitionId: 'trimmed-shrub',
        gridPosition: { x: 19, y: 39 },
        rotation: 0,
      },
    ],
  },
}
