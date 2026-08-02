import {
  MISSION_METRICS,
  type MissionDefinition,
} from '../../domain/missions/TutorialMissionSystem'

export const NEW_ZEALAND_INITIAL_UNLOCKED_FACILITY_IDS = ['carousel'] as const

export const NEW_ZEALAND_MISSIONS = [
  {
    id: 'nz-welcome',
    title: '欢迎来到南北岛乐园',
    rewardLabel: '奖励：80 金币，解锁基础服务设施',
    reward: {
      coins: 80,
      unlockFacilityIds: ['bench', 'ice-cream-shop', 'toilet'],
    },
    objectives: [
      {
        id: 'move-camera',
        label: '移动镜头看看库克山与海峡对岸',
        metric: MISSION_METRICS.cameraMoved,
        target: 1,
      },
      {
        id: 'zoom-camera',
        label: '缩放一次查看牧场草甸',
        metric: MISSION_METRICS.cameraZoomed,
        target: 1,
      },
      { id: 'reset-camera', label: '回到乐园中心', metric: MISSION_METRICS.cameraReset, target: 1 },
    ],
  },
  {
    id: 'nz-first-experience',
    title: '启动羊毛卷旋转木马',
    rewardLabel: '奖励：120 金币、1 枚旅行星，解锁观景设施',
    reward: {
      coins: 120,
      happyStars: 1,
      unlockFacilityIds: ['trash-bin', 'ferris-wheel'],
    },
    objectives: [
      {
        id: 'connect-starter-carousel',
        label: '确认预置旋转木马已连接入口道路',
        metric: MISSION_METRICS.facilityConnected('carousel'),
        target: 1,
      },
      {
        id: 'ride-starter-carousel',
        label: '让 3 位游客体验旋转木马',
        metric: MISSION_METRICS.facilityUsed('carousel'),
        target: 3,
        progress: 'fraction',
      },
    ],
  },
  {
    id: 'nz-pasture-corner',
    title: '建设牧场休息角',
    rewardLabel: '奖励：解锁新西兰自由建造',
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
        label: '建造一座湖畔奶品屋',
        metric: MISSION_METRICS.facilityBuilt('ice-cream-shop'),
        target: 1,
      },
    ],
  },
] as const satisfies readonly MissionDefinition[]
