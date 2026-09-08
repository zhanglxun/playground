import {
  MISSION_METRICS,
  type MissionDefinition,
} from '../../domain/missions/TutorialMissionSystem'
import { GLACIER_AURORA_FACILITY_CATALOG } from './glacierAuroraFacilities'

/**
 * 冰川是开放式科考营地：18 个共享设施从第一天起即可建设。
 *
 * 这是主题体验的刻意例外，不走通用教程的逐项设施解锁；教程奖励因此只发放
 * 金币与快乐星星，绝不能再写成“解锁”已经可用的设施。
 */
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
    rewardLabel: '奖励：100 金币',
    category: 'tutorial',
    reward: { coins: 100 },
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
    rewardLabel: '奖励：120 金币、1 颗快乐星星',
    category: 'tutorial',
    reward: { coins: 120, happyStars: 1 },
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
    rewardLabel: '奖励：200 金币、1 颗快乐星星、完成科考营启程',
    category: 'tutorial',
    reward: {
      coins: 200,
      happyStars: 1,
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
