import {
  MISSION_METRICS,
  type MissionDefinition,
} from '../../domain/missions/TutorialMissionSystem'

export const GUANGZHOU_INITIAL_UNLOCKED_FACILITY_IDS = ['carousel'] as const

export const GUANGZHOU_MISSIONS = [
  {
    id: 'guangzhou-welcome',
    title: '欢迎来到珠江两岸',
    rewardLabel: '奖励：80 金币，解锁基础服务设施',
    reward: {
      coins: 80,
      unlockFacilityIds: ['bench', 'ice-cream-shop', 'toilet'],
    },
    objectives: [
      {
        id: 'move-camera',
        label: '移动镜头观察广州塔',
        metric: MISSION_METRICS.cameraMoved,
        target: 1,
      },
      {
        id: 'zoom-camera',
        label: '缩放一次查看珠江两岸',
        metric: MISSION_METRICS.cameraZoomed,
        target: 1,
      },
      { id: 'reset-camera', label: '回到乐园中心', metric: MISSION_METRICS.cameraReset, target: 1 },
    ],
  },
  {
    id: 'guangzhou-first-experience',
    title: '启动岭南花车',
    rewardLabel: '奖励：120 金币、1 枚旅行星，解锁珠江观景设施',
    reward: {
      coins: 120,
      happyStars: 1,
      unlockFacilityIds: ['trash-bin', 'ferris-wheel'],
    },
    objectives: [
      {
        id: 'connect-starter-carousel',
        label: '确认预置岭南花车已连接入口道路',
        metric: MISSION_METRICS.facilityConnected('carousel'),
        target: 1,
      },
      {
        id: 'ride-starter-carousel',
        label: '让 3 位游客体验岭南花车',
        metric: MISSION_METRICS.facilityUsed('carousel'),
        target: 3,
        progress: 'fraction',
      },
    ],
  },
  {
    id: 'guangzhou-service-corner',
    title: '建设岭南休息角',
    rewardLabel: '奖励：解锁广州自由建造测试',
    reward: {
      coins: 150,
      happyStars: 1,
      unlockFacilityIds: [
        'roller-coaster',
        'drop-tower',
        'water-ride',
        'observation-tower',
        'harbour-cafe',
      ],
      unlockFreeBuild: true,
    },
    objectives: [
      {
        id: 'build-bench',
        label: '建造一张休息长椅',
        metric: MISSION_METRICS.facilityBuilt('bench'),
        target: 1,
      },
      {
        id: 'build-ice-cream-shop',
        label: '建造一座珠江雪糕亭',
        metric: MISSION_METRICS.facilityBuilt('ice-cream-shop'),
        target: 1,
      },
    ],
  },
] as const satisfies readonly MissionDefinition[]
