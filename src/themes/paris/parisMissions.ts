import {
  MISSION_METRICS,
  type MissionDefinition,
} from '../../domain/missions/TutorialMissionSystem'

export const PARIS_MISSIONS = [
  {
    id: 'paris-welcome',
    title: '第一眼卢浮宫',
    rewardLabel: '奖励：80 金币，解锁河畔服务设施',
    reward: { coins: 80, unlockFacilityIds: ['bench', 'ice-cream-shop', 'toilet'] },
    objectives: [
      {
        id: 'move-camera',
        label: '移动镜头观察卢浮宫',
        metric: MISSION_METRICS.cameraMoved,
        target: 1,
      },
      {
        id: 'zoom-camera',
        label: '缩放查看玻璃金字塔',
        metric: MISSION_METRICS.cameraZoomed,
        target: 1,
      },
      {
        id: 'reset-camera',
        label: '回到塞纳河畔乐园中心',
        metric: MISSION_METRICS.cameraReset,
        target: 1,
      },
    ],
  },
  {
    id: 'paris-art-carousel',
    title: '启动艺术旋转木马',
    rewardLabel: '奖励：120 金币、1 颗艺术星星',
    reward: { coins: 120, happyStars: 1, unlockFacilityIds: ['trash-bin', 'ferris-wheel'] },
    objectives: [
      {
        id: 'connect-carousel',
        label: '确认预置旋转木马连接入口道路',
        metric: MISSION_METRICS.facilityConnected('carousel'),
        target: 1,
      },
      {
        id: 'use-carousel',
        label: '让 3 位游客体验艺术旋转木马',
        metric: MISSION_METRICS.facilityUsed('carousel'),
        target: 3,
        progress: 'fraction',
      },
    ],
  },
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
] as const satisfies readonly MissionDefinition[]
