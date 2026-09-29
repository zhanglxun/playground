import type { FacilityInstance } from '../facilities/Facility'

export type TutorialMissionId = string
export type MissionMetric = string

export const MISSION_METRICS = {
  cameraMoved: 'camera:moved',
  cameraZoomed: 'camera:zoomed',
  cameraReset: 'camera:reset',
  cleanliness: 'park:cleanliness',
  parkLevel: 'park:level',
  happyStars: 'park:happy-stars',
  parkEventExperienced: 'park:event-experienced',
  repairCompleted: 'facility:repair-completed',
  facilityBuilt: (definitionId: string) => `facility:built:${definitionId}`,
  facilityConnected: (definitionId: string) => `facility:connected:${definitionId}`,
  facilityUsed: (definitionId: string) => `facility:used:${definitionId}`,
  decorationBuilt: (definitionId: string) => `decoration:built:${definitionId}`,
  zoneFormed: (zonePackId: string) => `zone:formed:${zonePackId}`,
  explorationDiscovered: (siteExtensionId: string, discoveryId: string) =>
    `exploration:discovered:${siteExtensionId}:${discoveryId}`,
} as const

export interface MissionObjectiveSnapshot {
  id: string
  label: string
  metric: MissionMetric
  completed: boolean
  progress?: string
}

export type TaskCategory = 'tutorial' | 'daily' | 'achievement' | 'collection'

export interface DailyTaskSnapshot {
  id: string
  title: string
  objectives: MissionObjectiveSnapshot[]
  rewardLabel: string
  completed: boolean
  category?: TaskCategory
}

export interface DailyStateSnapshot {
  dayIndex: number
  tasks: DailyTaskSnapshot[]
  completedIds: string[]
  allClearRewarded: boolean
}

export interface TutorialMissionSnapshot {
  currentMission: {
    id: TutorialMissionId
    title: string
    objectives: MissionObjectiveSnapshot[]
    rewardLabel: string
  } | null
  completedMissionIds: TutorialMissionId[]
  happyStars: number
  unlockedFacilityIds: string[]
  completedCarouselRides: number
  completedRests: number
  completedIceCreamSales: number
  cleanliness: number
  completedFerrisWheelRides: number
  completedCoasterRides: number
  experiencedEventCount: number
  completedRepairs: number
  parkLevel: number
  freeBuildUnlocked: boolean
  metrics?: Record<MissionMetric, number>
  daily?: DailyStateSnapshot
  achievements?: { completedIds: string[]; tasks: DailyTaskSnapshot[] }
}

export interface MissionReward {
  coins: number
  happyStars?: number
  unlockFacilityIds?: readonly string[]
  unlockFreeBuild?: boolean
  badgeId?: string
}

export interface MissionObjectiveDefinition {
  id: string
  label: string
  metric: MissionMetric
  target: number
  progress?: 'fraction' | 'level'
}

export interface MissionDefinition {
  id: TutorialMissionId
  title: string
  rewardLabel: string
  reward: MissionReward
  objectives: readonly MissionObjectiveDefinition[]
  category?: TaskCategory
}

export class TutorialMissionSystem {
  private readonly metrics = new Map<MissionMetric, number>([
    [MISSION_METRICS.cleanliness, 75],
    [MISSION_METRICS.parkLevel, 1],
    [MISSION_METRICS.happyStars, 0],
  ])
  private readonly completed = new Set<TutorialMissionId>()
  private readonly unlocked: Set<string>
  private happyStars = 0
  private freeBuildUnlocked = false
  private dailyTasks: readonly MissionDefinition[] = []
  private dailyDayIndex = -1
  private readonly completedDaily = new Set<TutorialMissionId>()
  private dailyAllClearRewarded = false
  private readonly completedAchievements = new Set<TutorialMissionId>()

  constructor(
    private readonly missionDefinitions: readonly MissionDefinition[],
    private readonly initialUnlockedFacilityIds: readonly string[],
    private readonly onReward: (mission: MissionDefinition) => void,
    private readonly onDailyReward: (task: MissionDefinition) => void = () => {},
    private readonly onDailyAllClear: () => void = () => {},
    private readonly getAccumulatedHappyStars?: () => number,
    private readonly achievementDefinitions: readonly MissionDefinition[] = [],
    private readonly onAchievementReward: (task: MissionDefinition) => void = () => {},
  ) {
    // 教程与一次性任务（成就/收集）合并校验：id 全局唯一，防止新主题的主题区或探索点撞车。
    validateMissionDefinitions([...missionDefinitions, ...achievementDefinitions])
    this.unlocked = new Set(initialUnlockedFacilityIds)
  }

  recordMetric(metric: MissionMetric, amount = 1): void {
    if (!Number.isFinite(amount) || amount < 0) throw new RangeError('任务进度增量必须是非负有限数')
    this.metrics.set(metric, this.metric(metric) + amount)
    this.completeReadyMissions()
    this.completeReadyDailyTasks()
    this.completeReadyAchievements()
  }

  setMetric(metric: MissionMetric, value: number): void {
    if (!Number.isFinite(value) || value < 0) throw new RangeError('任务进度必须是非负有限数')
    this.metrics.set(metric, value)
    this.completeReadyMissions()
    this.completeReadyDailyTasks()
    this.completeReadyAchievements()
  }

  startNewDay(dayIndex: number, tasks: readonly MissionDefinition[]): void {
    this.dailyDayIndex = dayIndex
    this.dailyTasks = tasks
    this.completedDaily.clear()
    this.dailyAllClearRewarded = false
    // 清零当日任务引用到的 daily:* 指标
    for (const task of tasks) {
      for (const objective of task.objectives) {
        if (objective.metric.startsWith('daily:')) this.metrics.set(objective.metric, 0)
      }
    }
    // 非 daily:* 指标（如 park:happy-stars）在切换到新一天时不会被重置，
    // 需立即校验一次，使已达标的每日任务（例如累计快乐星目标）在当天开始时即可判定完成。
    // 依赖不变量：每日任务目标均为 daily:*（上方已清零），故此处不会在日初误发奖。
    this.completeReadyDailyTasks()
  }

  /** 读档后回填当日任务定义，保留已恢复的完成集与指标（不触发发奖回调）。 */
  restoreDailyTasks(tasks: readonly MissionDefinition[]): void {
    this.dailyTasks = tasks
  }

  recordCameraMoved(): void {
    this.setMetric(MISSION_METRICS.cameraMoved, 1)
  }

  recordCameraZoomed(): void {
    this.setMetric(MISSION_METRICS.cameraZoomed, 1)
  }

  recordCameraReset(): void {
    this.setMetric(MISSION_METRICS.cameraReset, 1)
  }

  updateFacilities(facilities: readonly FacilityInstance[]): void {
    const definitionIds = new Set([
      ...facilities.map(({ definitionId }) => definitionId),
      ...this.missionDefinitions.flatMap(({ objectives }) =>
        objectives
          .map(({ metric }) => /facility:(?:built|connected):(.+)/.exec(metric)?.[1])
          .filter((id): id is string => Boolean(id)),
      ),
    ])
    for (const definitionId of definitionIds) {
      const matching = facilities.filter((facility) => facility.definitionId === definitionId)
      this.metrics.set(MISSION_METRICS.facilityBuilt(definitionId), matching.length)
      this.metrics.set(
        MISSION_METRICS.facilityConnected(definitionId),
        matching.filter(
          ({ status, entranceNodeId }) => status !== 'closed' && Boolean(entranceNodeId),
        ).length,
      )
    }
    this.completeReadyMissions()
  }

  recordFacilityUses(definitionId: string, count: number): void {
    if (!Number.isInteger(count) || count < 0) throw new RangeError('设施服务次数必须是非负整数')
    this.recordMetric(MISSION_METRICS.facilityUsed(definitionId), count)
  }

  recordParkEvent(): void {
    this.recordMetric(MISSION_METRICS.parkEventExperienced)
  }

  recordRepairCompleted(): void {
    this.recordMetric(MISSION_METRICS.repairCompleted)
  }

  updateParkLevel(level: number): void {
    this.setMetric(MISSION_METRICS.parkLevel, Math.max(1, Math.floor(level)))
  }

  updateCleanliness(cleanliness: number): void {
    if (!Number.isFinite(cleanliness)) throw new RangeError('清洁度必须是有限数')
    this.setMetric(MISSION_METRICS.cleanliness, Math.min(Math.max(cleanliness, 0), 100))
  }

  isFreeBuildUnlocked(): boolean {
    return this.freeBuildUnlocked
  }

  isFacilityUnlocked(definitionId: string): boolean {
    return this.unlocked.has(definitionId)
  }

  getSnapshot(): TutorialMissionSnapshot {
    const current = this.missionDefinitions.find(({ id }) => !this.completed.has(id)) ?? null
    return {
      currentMission: current
        ? {
            id: current.id,
            title: current.title,
            objectives: current.objectives.map((objective) => this.objectiveSnapshot(objective)),
            rewardLabel: current.rewardLabel,
          }
        : null,
      completedMissionIds: [...this.completed],
      happyStars: this.happyStars,
      unlockedFacilityIds: [...this.unlocked],
      completedCarouselRides: this.metric(MISSION_METRICS.facilityUsed('carousel')),
      completedRests: this.metric(MISSION_METRICS.facilityUsed('bench')),
      completedIceCreamSales: this.metric(MISSION_METRICS.facilityUsed('ice-cream-shop')),
      cleanliness: this.metric(MISSION_METRICS.cleanliness),
      completedFerrisWheelRides: this.metric(MISSION_METRICS.facilityUsed('ferris-wheel')),
      completedCoasterRides: this.metric(MISSION_METRICS.facilityUsed('roller-coaster')),
      experiencedEventCount: this.metric(MISSION_METRICS.parkEventExperienced),
      completedRepairs: this.metric(MISSION_METRICS.repairCompleted),
      parkLevel: this.metric(MISSION_METRICS.parkLevel),
      freeBuildUnlocked: this.freeBuildUnlocked,
      metrics: Object.fromEntries(this.metrics),
      daily: {
        dayIndex: this.dailyDayIndex,
        tasks: this.dailyTasks.map((task) => ({
          id: task.id,
          title: task.title,
          rewardLabel: task.rewardLabel,
          completed: this.completedDaily.has(task.id),
          objectives: task.objectives.map((objective) => this.objectiveSnapshot(objective)),
          category: task.category,
        })),
        completedIds: [...this.completedDaily],
        allClearRewarded: this.dailyAllClearRewarded,
      },
      achievements: {
        completedIds: [...this.completedAchievements],
        tasks: this.achievementDefinitions.map((task) => ({
          id: task.id,
          title: task.title,
          rewardLabel: task.rewardLabel,
          completed: this.completedAchievements.has(task.id),
          objectives: task.objectives.map((objective) => this.objectiveSnapshot(objective)),
          category: task.category,
        })),
      },
    }
  }

  restore(snapshot: TutorialMissionSnapshot): void {
    this.completed.clear()
    snapshot.completedMissionIds.forEach((id) => this.completed.add(id))
    this.happyStars = snapshot.happyStars
    this.freeBuildUnlocked = snapshot.freeBuildUnlocked ?? false
    this.unlocked.clear()
    this.initialUnlockedFacilityIds.forEach((id) => this.unlocked.add(id))
    snapshot.unlockedFacilityIds.forEach((id) => this.unlocked.add(id))
    for (const mission of this.missionDefinitions) {
      if (!this.completed.has(mission.id)) continue
      mission.reward.unlockFacilityIds?.forEach((id) => this.unlocked.add(id))
      if (mission.reward.unlockFreeBuild) this.freeBuildUnlocked = true
    }
    this.metrics.clear()
    if (snapshot.metrics) {
      Object.entries(snapshot.metrics).forEach(([metric, value]) => this.metrics.set(metric, value))
    } else {
      this.restoreLegacyMetrics(snapshot)
    }
    this.metrics.set(MISSION_METRICS.happyStars, this.happyStars)
    this.dailyDayIndex = snapshot.daily?.dayIndex ?? -1
    this.dailyAllClearRewarded = snapshot.daily?.allClearRewarded ?? false
    this.completedDaily.clear()
    snapshot.daily?.completedIds?.forEach((id) => this.completedDaily.add(id))
    // 注意：dailyTasks 定义不入存档；Game 读档后按当前 dayIndex 重新生成/校准（见 Task 4）。
    this.dailyTasks = []
    this.completedAchievements.clear()
    snapshot.achievements?.completedIds?.forEach((id) => this.completedAchievements.add(id))
  }

  /** 玩家主动跳过教程：不看目标是否达成，按顺序发放全部剩余教程奖励并标记完成。 */
  skipTutorial(): void {
    for (const mission of this.missionDefinitions) {
      if (this.completed.has(mission.id)) continue
      this.completed.add(mission.id)
      this.happyStars += mission.reward.happyStars ?? 0
      this.metrics.set(MISSION_METRICS.happyStars, this.happyStars)
      mission.reward.unlockFacilityIds?.forEach((definitionId) => this.unlocked.add(definitionId))
      if (mission.reward.unlockFreeBuild) this.freeBuildUnlocked = true
      this.onReward(mission)
    }
  }

  /**
   * 按顺序扫描定义，把目标已达成、尚未完成的逐条标记完成并回调。
   *
   * - `sequential`：遇到第一条未达标就停（教程按序解锁）；否则跳过未达标的继续看后面（每日、成就并行）。
   * - **必须逐条惰性判断**：教程奖励会改写 `park:happy-stars`，同一轮里后一条可能因此才达标，
   *   所以不能先算出"待完成列表"再统一发奖。
   */
  private completeReady(
    definitions: readonly MissionDefinition[],
    completed: Set<TutorialMissionId>,
    onComplete: (definition: MissionDefinition) => void,
    sequential: boolean,
  ): void {
    for (const definition of definitions) {
      if (completed.has(definition.id)) continue
      if (definition.objectives.some(({ metric, target }) => this.metric(metric) < target)) {
        if (sequential) break
        continue
      }
      completed.add(definition.id)
      onComplete(definition)
    }
  }

  private completeReadyMissions(): void {
    this.completeReady(
      this.missionDefinitions,
      this.completed,
      (mission) => {
        this.happyStars += mission.reward.happyStars ?? 0
        this.metrics.set(MISSION_METRICS.happyStars, this.happyStars)
        mission.reward.unlockFacilityIds?.forEach((definitionId) => this.unlocked.add(definitionId))
        if (mission.reward.unlockFreeBuild) this.freeBuildUnlocked = true
        this.onReward(mission)
      },
      true,
    )
  }

  private completeReadyDailyTasks(): void {
    this.completeReady(this.dailyTasks, this.completedDaily, this.onDailyReward, false)
    if (
      !this.dailyAllClearRewarded &&
      this.dailyTasks.length > 0 &&
      this.completedDaily.size === this.dailyTasks.length
    ) {
      this.dailyAllClearRewarded = true
      this.onDailyAllClear()
    }
  }

  private completeReadyAchievements(): void {
    this.completeReady(
      this.achievementDefinitions,
      this.completedAchievements,
      this.onAchievementReward,
      false,
    )
  }

  private objectiveSnapshot(objective: MissionObjectiveDefinition): MissionObjectiveSnapshot {
    const value = this.metric(objective.metric)
    return {
      id: objective.id,
      label: objective.label,
      metric: objective.metric,
      completed: value >= objective.target,
      ...(objective.progress
        ? {
            progress:
              objective.progress === 'level'
                ? `Lv.${Math.floor(value)}/${objective.target}`
                : `${Math.min(Math.floor(value), objective.target)}/${objective.target}`,
          }
        : {}),
    }
  }

  private restoreLegacyMetrics(snapshot: TutorialMissionSnapshot): void {
    this.metrics.set(MISSION_METRICS.facilityUsed('carousel'), snapshot.completedCarouselRides)
    this.metrics.set(MISSION_METRICS.facilityUsed('bench'), snapshot.completedRests ?? 0)
    this.metrics.set(
      MISSION_METRICS.facilityUsed('ice-cream-shop'),
      snapshot.completedIceCreamSales ?? 0,
    )
    this.metrics.set(
      MISSION_METRICS.facilityUsed('ferris-wheel'),
      snapshot.completedFerrisWheelRides ?? 0,
    )
    this.metrics.set(
      MISSION_METRICS.facilityUsed('roller-coaster'),
      snapshot.completedCoasterRides ?? 0,
    )
    this.metrics.set(MISSION_METRICS.cleanliness, snapshot.cleanliness ?? 75)
    this.metrics.set(MISSION_METRICS.parkLevel, snapshot.parkLevel ?? 1)
    this.metrics.set(MISSION_METRICS.parkEventExperienced, snapshot.experiencedEventCount ?? 0)
    this.metrics.set(MISSION_METRICS.repairCompleted, snapshot.completedRepairs ?? 0)
    const objectives = snapshot.currentMission?.objectives ?? []
    for (const [metric, objectiveId] of [
      [MISSION_METRICS.cameraMoved, 'move-camera'],
      [MISSION_METRICS.cameraZoomed, 'zoom-camera'],
      [MISSION_METRICS.cameraReset, 'reset-camera'],
    ] as const) {
      const completed = objectives.find(({ id }) => id === objectiveId)?.completed
      this.metrics.set(metric, completed || this.completed.has('tutorial-1') ? 1 : 0)
    }
  }

  private metric(metric: MissionMetric): number {
    if (metric === MISSION_METRICS.happyStars && this.getAccumulatedHappyStars) {
      return this.getAccumulatedHappyStars()
    }
    return this.metrics.get(metric) ?? 0
  }
}

export function validateMissionDefinitions(definitions: readonly MissionDefinition[]): void {
  const ids = new Set<string>()
  for (const definition of definitions) {
    if (!definition.id.trim() || ids.has(definition.id)) throw new Error('任务 id 无效或重复')
    ids.add(definition.id)
    if (definition.objectives.length === 0) throw new Error(`任务 ${definition.id} 缺少目标`)
    const objectiveIds = new Set<string>()
    for (const objective of definition.objectives) {
      if (
        !objective.id.trim() ||
        objectiveIds.has(objective.id) ||
        !objective.metric.trim() ||
        !Number.isFinite(objective.target) ||
        objective.target <= 0
      ) {
        throw new Error(`任务 ${definition.id} 的目标无效`)
      }
      objectiveIds.add(objective.id)
    }
  }
}
