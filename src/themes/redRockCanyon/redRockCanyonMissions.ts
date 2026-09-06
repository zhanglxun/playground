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
  /**
   * 收尾任务——**必须带 `unlockFreeBuild`**。
   *
   * 建造菜单的解锁完全由这条任务链决定：它从 `initialUnlockedFacilityIds` 起步，只靠
   * `unlockFacilityIds` 增长，最后由 `unlockFreeBuild` 一次放开全部。
   * `ProgressionSystem` 里那张「摩天轮 3 星、过山车 6 星…」的表**没有接到建造菜单上**，
   * 指望不上。
   *
   * 这条第一版漏了 `unlockFreeBuild`，于是摩天轮、过山车、跳楼机、激流勇进、滑翔伞、
   * 热气球、直升机、双翼机、咖啡厅、垃圾桶、钟楼、小屋组在红岩里**永远建不了**——
   * 教程走完也解不开，而主题文案还写着「继续在红土平原上自由建设」。
   *
   * 目标也换掉了：第一版要求「攒到 3 颗快乐星星」，而这条链自己只给 2 颗
   * （tutorial-2 与 tutorial-4 各 1 颗），第 3 颗只能等每日任务刷新——教程会卡在那儿。
   * 现在两个目标都用手上已解锁的设施就能完成。两条毛病都由
   * `missionChainCompleteness.test.ts` 钉住。
   */
  {
    id: 'tutorial-5',
    title: '让峡谷有人气',
    rewardLabel: '奖励：200 金币、1 颗快乐星星、解锁全部设施',
    reward: {
      coins: 200,
      happyStars: 1,
      unlockFacilityIds: [
        'observation-tower',
        'ferris-wheel',
        'roller-coaster',
        'drop-tower',
        'water-ride',
        'paragliding',
        'hot-air-balloon',
        'harbour-cafe',
      ],
      unlockFreeBuild: true,
    },
    objectives: [
      {
        id: 'build-ice-cream-shop',
        label: '建造一间雪糕亭',
        metric: MISSION_METRICS.facilityBuilt('ice-cream-shop'),
        target: 1,
      },
      {
        id: 'ride-carousel-eight',
        label: '让 8 位游客完成旋转木马体验',
        metric: MISSION_METRICS.facilityUsed('carousel'),
        target: 8,
        progress: 'fraction',
      },
    ],
  },
] as const satisfies readonly MissionDefinition[]
