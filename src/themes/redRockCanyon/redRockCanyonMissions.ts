import {
  MISSION_METRICS,
  type MissionDefinition,
} from '../../domain/missions/TutorialMissionSystem'

export const RED_ROCK_CANYON_INITIAL_UNLOCKED_FACILITY_IDS = ['carousel'] as const

/**
 * 第一课刻意是"看地形"而不是"造东西"：这个主题唯一的新东西就是**高度**，先让玩家
 * 把镜头绕到能看见崖与孤峰的角度，后面的建造才有参照。
 */
export const RED_ROCK_CANYON_MISSIONS = [
  {
    id: 'tutorial-1',
    title: '站到峡谷边上',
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
    title: '平原上的第一座设施',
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
    title: '迎来第一批访客',
    rewardLabel: '奖励：50 金币、解锁长椅与小店',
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
    title: '荒原上要有阴凉',
    rewardLabel: '奖励：80 金币、1 颗快乐星星',
    reward: { coins: 80, happyStars: 1, unlockFacilityIds: ['oasis-rest-stop'] },
    objectives: [
      {
        id: 'build-bench',
        label: '建造长椅',
        metric: MISSION_METRICS.facilityBuilt('bench'),
        target: 1,
      },
      {
        id: 'build-toilet',
        label: '建造洗手间',
        metric: MISSION_METRICS.facilityBuilt('toilet'),
        target: 1,
      },
    ],
  },
  {
    id: 'tutorial-5',
    title: '看看这片红土有多大',
    rewardLabel: '奖励：120 金币、解锁瞭望塔',
    reward: { coins: 120, unlockFacilityIds: ['observation-tower'] },
    objectives: [
      {
        id: 'earn-happy-stars',
        label: '攒到 3 颗快乐星星',
        metric: MISSION_METRICS.happyStars,
        target: 3,
        progress: 'fraction',
      },
    ],
  },
] as const satisfies readonly MissionDefinition[]
