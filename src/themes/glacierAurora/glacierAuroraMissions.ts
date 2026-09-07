import {
  MISSION_METRICS,
  type MissionDefinition,
} from '../../domain/missions/TutorialMissionSystem'
import { GLACIER_AURORA_FACILITY_CATALOG } from './glacierAuroraFacilities'

export const GLACIER_AURORA_INITIAL_UNLOCKED_FACILITY_IDS = Object.keys(
  GLACIER_AURORA_FACILITY_CATALOG.definitions,
) as readonly string[]

export const GLACIER_AURORA_MISSIONS = [
  {
    id: 'glacier-welcome',
    title: '欢迎来到冰川科考营',
    rewardLabel: '奖励：60 金币',
    category: 'tutorial',
    reward: { coins: 60 },
    objectives: [
      {
        id: 'move-camera',
        label: '移动镜头，先看看营地与冰面边缘',
        metric: MISSION_METRICS.cameraMoved,
        target: 1,
      },
      {
        id: 'zoom-camera',
        label: '缩放一次，找到可建区域',
        metric: MISSION_METRICS.cameraZoomed,
        target: 1,
      },
      {
        id: 'reset-camera',
        label: '回到乐园中心',
        metric: MISSION_METRICS.cameraReset,
        target: 1,
      },
    ],
  },
  {
    id: 'glacier-first-ride',
    title: '点亮第一项体验',
    rewardLabel: '奖励：100 金币，解锁休闲长椅',
    category: 'tutorial',
    reward: { coins: 100, unlockFacilityIds: ['bench'] },
    objectives: [
      {
        id: 'build-carousel',
        label: '建造一台旋转木马',
        metric: MISSION_METRICS.facilityBuilt('carousel'),
        target: 1,
      },
      {
        id: 'connect-carousel',
        label: '把旋转木马连接到入口道路',
        metric: MISSION_METRICS.facilityConnected('carousel'),
        target: 1,
      },
    ],
  },
  {
    id: 'glacier-service-start',
    title: '先搭建基础服务',
    rewardLabel: '奖励：120 金币、1 颗快乐星星，解锁洗手间与垃圾桶',
    category: 'tutorial',
    reward: { coins: 120, happyStars: 1, unlockFacilityIds: ['toilet', 'trash-bin'] },
    objectives: [
      {
        id: 'build-ice-cream',
        label: '建造一座冰淇淋店',
        metric: MISSION_METRICS.facilityBuilt('ice-cream-shop'),
        target: 1,
      },
      {
        id: 'build-trash-bin',
        label: '建造一个垃圾桶',
        metric: MISSION_METRICS.facilityBuilt('trash-bin'),
        target: 1,
      },
    ],
  },
  {
    id: 'glacier-final-step',
    title: '开启全场景建设',
    rewardLabel: '奖励：200 金币、1 颗快乐星星、解锁空中航线与自由建造',
    category: 'tutorial',
    reward: {
      coins: 200,
      happyStars: 1,
      unlockFacilityIds: ['glacier-helicopter'],
      unlockFreeBuild: true,
    },
    objectives: [
      {
        id: 'ride-carousel',
        label: '让 3 位游客体验旋转木马',
        metric: MISSION_METRICS.facilityUsed('carousel'),
        target: 3,
        progress: 'fraction',
      },
    ],
  },
] as const satisfies readonly MissionDefinition[]
