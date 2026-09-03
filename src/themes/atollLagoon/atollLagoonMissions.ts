import {
  MISSION_METRICS,
  type MissionDefinition,
} from '../../domain/missions/TutorialMissionSystem'

/**
 * 热带环礁乐园的引导任务链（M12 §9 的五段叙事，批次 D 展开）。
 *
 * 与新西兰/埃及的一处结构差异：本主题 `initialState.facilities` 是**空的**，没有预置
 * 旋转木马，所以第二条任务必须先 `facilityBuilt` 再 `facilityConnected`——直接照抄
 * 别的主题的「确认预置旋转木马已连接入口道路」会得到一条永远无法开始的任务。
 *
 * 只使用 `MISSION_METRICS` 里已有的语义指标（检查清单 §6）。M12 §9 的「修好入口到中央
 * 广场的道路」没有对应的道路指标，用 `facilityConnected` 表达：设施能连上入口，说明
 * 主岛核心动线已经通了，这是现有指标体系里最贴近的语义。
 */

/**
 * 奖励只发金币（50 → 300 递增），不发解锁——所以任务路径上用到的设施必须一开始就
 * 全部可建。`freeBuildUnlocked` 会绕过整个解锁门（见 `BuildMenu.tsx`），由第 4 条任务
 * 发放，剩下的设施在那之后一并开放。
 */
export const ATOLL_LAGOON_INITIAL_UNLOCKED_FACILITY_IDS = [
  'carousel',
  'bench',
  'toilet',
  'trash-bin',
  'ice-cream-shop',
  'water-ride',
  'drop-tower',
] as const

export const ATOLL_LAGOON_MISSIONS = [
  {
    // id 与两条目标沿用批次 A 的引导任务，避免已有存档的 completedMissionIds 失效。
    id: 'atoll-tutorial-1',
    title: '看看这片环礁',
    rewardLabel: '奖励：50 金币',
    reward: { coins: 50 },
    objectives: [
      {
        id: 'move-camera',
        label: '移动镜头环视礁湖、外岛与深蓝外海',
        metric: MISSION_METRICS.cameraMoved,
        target: 1,
      },
      {
        id: 'zoom-camera',
        label: '缩放一次看清海湾入口码头与主岛沙滩',
        metric: MISSION_METRICS.cameraZoomed,
        target: 1,
      },
    ],
  },
  {
    id: 'atoll-main-line',
    title: '打通入口到中央广场',
    rewardLabel: '奖励：100 金币',
    reward: { coins: 100 },
    objectives: [
      {
        id: 'build-carousel',
        label: '在主岛中央广场建起海龟旋转木马',
        metric: MISSION_METRICS.facilityBuilt('carousel'),
        target: 1,
      },
      {
        id: 'connect-carousel',
        label: '用道路把它接到海湾入口码头',
        metric: MISSION_METRICS.facilityConnected('carousel'),
        target: 1,
      },
    ],
  },
  {
    id: 'atoll-seaside-opening',
    title: '滨海设施开张',
    rewardLabel: '奖励：150 金币',
    reward: { coins: 150 },
    objectives: [
      {
        id: 'build-water-ride',
        label: '在浅海边建造一座礁湖激流',
        metric: MISSION_METRICS.facilityBuilt('water-ride'),
        target: 1,
      },
      {
        id: 'build-toilet',
        label: '配一处贝壳洗手间',
        metric: MISSION_METRICS.facilityBuilt('toilet'),
        target: 1,
      },
      {
        id: 'build-bench',
        label: '在沙滩边摆一张浮木长椅',
        metric: MISSION_METRICS.facilityBuilt('bench'),
        target: 1,
      },
    ],
  },
  {
    id: 'atoll-first-crowd',
    title: '让游客用上礁湖设施',
    rewardLabel: '奖励：200 金币，解锁自由建造',
    /**
     * 自由建造放在这里而不是最后一条，是因为第 5 条依赖批次 D 的珊瑚探秘区装饰包；
     * 装饰包合入前 `zone:formed:coral-discovery` 无法达成，若把自由建造挂在第 5 条，
     * 检查清单 §6「教程完成后可以继续自由建设」就会卡在一条完不成的任务后面。
     */
    reward: { coins: 200, unlockFreeBuild: true },
    objectives: [
      {
        id: 'ride-carousel',
        label: '让 5 位游客体验海龟旋转木马',
        metric: MISSION_METRICS.facilityUsed('carousel'),
        target: 5,
        progress: 'fraction',
      },
      {
        id: 'ride-water-ride',
        label: '让 3 位游客坐上礁湖激流',
        metric: MISSION_METRICS.facilityUsed('water-ride'),
        target: 3,
        progress: 'fraction',
      },
      {
        // 没有「营收」语义指标，用商店的使用次数当收入代理——这是现有指标体系里
        // 唯一能表达「客流转化成收入」的量。
        id: 'sell-coconut-smoothie',
        label: '在椰子冰沙屋卖出 3 份冰沙',
        metric: MISSION_METRICS.facilityUsed('ice-cream-shop'),
        target: 3,
        progress: 'fraction',
      },
    ],
  },
  {
    id: 'atoll-coral-discovery',
    title: '装点珊瑚探秘区',
    rewardLabel: '奖励：300 金币',
    reward: { coins: 300 },
    objectives: [
      {
        id: 'build-coral-drop-tower',
        label: '在浮潜湾立起珊瑚潜水跳楼塔',
        metric: MISSION_METRICS.facilityBuilt('drop-tower'),
        target: 1,
      },
      {
        // 依赖批次 D 的装饰包与 `coral-discovery` 主题区（M12 §6.1，`minCount: 4`）。
        // 装饰包合入前这条会停在未完成——这是刻意的目标，不是漏配。
        id: 'form-coral-zone',
        label: '在浮潜湾放 4 件珊瑚探秘装饰，让它们相邻成区',
        metric: MISSION_METRICS.zoneFormed('coral-discovery'),
        target: 1,
      },
    ],
  },
] as const satisfies readonly MissionDefinition[]
