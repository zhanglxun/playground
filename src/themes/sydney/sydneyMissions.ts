import {
  MISSION_METRICS,
  type MissionDefinition,
} from '../../domain/missions/TutorialMissionSystem'

export const SYDNEY_INITIAL_UNLOCKED_FACILITY_IDS = ['carousel'] as const

export const SYDNEY_MISSIONS = [
  {
    id: 'tutorial-1',
    title: '欢迎来到悉尼港',
    rewardLabel: '奖励：50 金币',
    reward: { coins: 50 },
    objectives: [
      { id: 'move-camera', label: '移动摄像机', metric: MISSION_METRICS.cameraMoved, target: 1 },
      { id: 'zoom-camera', label: '缩放一次', metric: MISSION_METRICS.cameraZoomed, target: 1 },
      { id: 'reset-camera', label: '回到公园中心', metric: MISSION_METRICS.cameraReset, target: 1 },
    ],
  },
  {
    id: 'tutorial-2',
    title: '第一座游乐设施',
    rewardLabel: '奖励：100 金币、1 颗快乐星星',
    reward: { coins: 100, happyStars: 1 },
    objectives: [
      {
        id: 'build-carousel',
        label: '建造旋转木马',
        metric: MISSION_METRICS.facilityBuilt('carousel'),
        target: 1,
      },
      {
        id: 'connect-carousel',
        label: '连接入口道路',
        metric: MISSION_METRICS.facilityConnected('carousel'),
        target: 1,
      },
    ],
  },
  {
    id: 'tutorial-3',
    title: '欢迎第一批游客',
    rewardLabel: '奖励：50 金币、解锁长椅',
    reward: { coins: 50, unlockFacilityIds: ['bench', 'ice-cream-shop', 'toilet'] },
    objectives: [
      {
        id: 'complete-rides',
        label: '让 5 位游客完成旋转木马体验',
        metric: MISSION_METRICS.facilityUsed('carousel'),
        target: 5,
        progress: 'fraction',
      },
    ],
  },
  {
    id: 'tutorial-4',
    title: '游客累了',
    rewardLabel: '奖励：80 金币、1 颗快乐星星',
    reward: { coins: 80, happyStars: 1 },
    objectives: [
      {
        id: 'build-benches',
        label: '建造两个长椅',
        metric: MISSION_METRICS.facilityBuilt('bench'),
        target: 2,
        progress: 'fraction',
      },
      {
        id: 'complete-rests',
        label: '让 3 位游客完成休息',
        metric: MISSION_METRICS.facilityUsed('bench'),
        target: 3,
        progress: 'fraction',
      },
    ],
  },
  {
    id: 'tutorial-5',
    title: '甜甜的冰淇淋',
    rewardLabel: '奖励：100 金币、解锁垃圾桶',
    reward: { coins: 100, unlockFacilityIds: ['trash-bin'] },
    objectives: [
      {
        id: 'build-ice-cream-shop',
        label: '建造冰淇淋店',
        metric: MISSION_METRICS.facilityBuilt('ice-cream-shop'),
        target: 1,
      },
      {
        id: 'complete-sales',
        label: '完成 5 次销售',
        metric: MISSION_METRICS.facilityUsed('ice-cream-shop'),
        target: 5,
        progress: 'fraction',
      },
    ],
  },
  {
    id: 'tutorial-6',
    title: '保持公园整洁',
    rewardLabel: '奖励：2 颗快乐星星',
    reward: { coins: 0, happyStars: 2, unlockFacilityIds: ['ferris-wheel'] },
    objectives: [
      {
        id: 'build-trash-bins',
        label: '建造两个垃圾桶',
        metric: MISSION_METRICS.facilityBuilt('trash-bin'),
        target: 2,
        progress: 'fraction',
      },
      {
        id: 'raise-cleanliness',
        label: '将清洁度提升到 80',
        metric: MISSION_METRICS.cleanliness,
        target: 80,
        progress: 'fraction',
      },
    ],
  },
  {
    id: 'tutorial-7',
    title: '点亮海港天际线',
    rewardLabel: '奖励：200 金币、2 颗快乐星星、解锁过山车',
    reward: {
      coins: 200,
      happyStars: 2,
      unlockFacilityIds: ['roller-coaster', 'harbour-cafe'],
    },
    objectives: [
      {
        id: 'build-ferris-wheel',
        label: '建造摩天轮',
        metric: MISSION_METRICS.facilityBuilt('ferris-wheel'),
        target: 1,
      },
      {
        id: 'connect-ferris-wheel',
        label: '连接摩天轮入口',
        metric: MISSION_METRICS.facilityConnected('ferris-wheel'),
        target: 1,
      },
      {
        id: 'ride-ferris-wheel',
        label: '让 12 位游客乘坐摩天轮',
        metric: MISSION_METRICS.facilityUsed('ferris-wheel'),
        target: 12,
        progress: 'fraction',
      },
    ],
  },
  {
    id: 'tutorial-8',
    title: '海港速度与激情',
    rewardLabel: '奖励：300 金币、2 颗快乐星星',
    reward: { coins: 300, happyStars: 2, unlockFacilityIds: ['drop-tower'] },
    objectives: [
      {
        id: 'build-coaster',
        label: '建造固定轨道过山车',
        metric: MISSION_METRICS.facilityBuilt('roller-coaster'),
        target: 1,
      },
      {
        id: 'connect-coaster',
        label: '连接过山车入口',
        metric: MISSION_METRICS.facilityConnected('roller-coaster'),
        target: 1,
      },
      {
        id: 'ride-coaster',
        label: '让 8 位游客乘坐过山车',
        metric: MISSION_METRICS.facilityUsed('roller-coaster'),
        target: 8,
        progress: 'fraction',
      },
    ],
  },
  {
    id: 'tutorial-9',
    title: '沉着应对突发状况',
    rewardLabel: '奖励：250 金币、1 颗快乐星星',
    reward: {
      coins: 250,
      happyStars: 1,
      unlockFacilityIds: ['water-ride', 'observation-tower'],
    },
    objectives: [
      {
        id: 'experience-event',
        label: '经历一次公园事件',
        metric: MISSION_METRICS.parkEventExperienced,
        target: 1,
        progress: 'fraction',
      },
      {
        id: 'complete-repair',
        label: '完成一次设施维修',
        metric: MISSION_METRICS.repairCompleted,
        target: 1,
        progress: 'fraction',
      },
    ],
  },
  {
    id: 'tutorial-10',
    title: '三星海港乐园',
    rewardLabel: '奖励：解锁自由建造模式',
    reward: { coins: 0, unlockFreeBuild: true },
    objectives: [
      {
        id: 'reach-level-3',
        label: '公园达到 3 级',
        metric: MISSION_METRICS.parkLevel,
        target: 3,
        progress: 'level',
      },
      {
        id: 'earn-eight-stars',
        label: '累计获得 8 颗快乐星星',
        metric: MISSION_METRICS.happyStars,
        target: 8,
        progress: 'fraction',
      },
    ],
  },
] as const satisfies readonly MissionDefinition[]
