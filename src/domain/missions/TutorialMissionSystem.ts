import type { FacilityInstance } from '../facilities/Facility'

export type TutorialMissionId =
  | 'tutorial-1'
  | 'tutorial-2'
  | 'tutorial-3'
  | 'tutorial-4'
  | 'tutorial-5'
  | 'tutorial-6'
  | 'tutorial-7'
  | 'tutorial-8'
  | 'tutorial-9'
  | 'tutorial-10'

export interface MissionObjectiveSnapshot {
  id: string
  label: string
  completed: boolean
  progress?: string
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
}

export interface MissionReward {
  coins: number
  happyStars?: number
  unlockFacilityIds?: string[]
  unlockFreeBuild?: boolean
}

export interface MissionDefinition {
  id: TutorialMissionId
  title: string
  rewardLabel: string
  reward: MissionReward
  objectives: () => MissionObjectiveSnapshot[]
}

export class TutorialMissionSystem {
  private cameraMoved = false
  private cameraZoomed = false
  private cameraReset = false
  private carouselBuilt = false
  private carouselConnected = false
  private completedCarouselRides = 0
  private completedRests = 0
  private completedIceCreamSales = 0
  private cleanliness = 75
  private benchCount = 0
  private iceCreamShopCount = 0
  private trashBinCount = 0
  private ferrisWheelBuilt = false
  private ferrisWheelConnected = false
  private rollerCoasterBuilt = false
  private rollerCoasterConnected = false
  private completedFerrisWheelRides = 0
  private completedCoasterRides = 0
  private experiencedEventCount = 0
  private completedRepairs = 0
  private parkLevel = 1
  private freeBuildUnlocked = false
  private happyStars = 0
  private readonly completed = new Set<TutorialMissionId>()
  private readonly unlocked = new Set<string>(['carousel'])

  constructor(private readonly onReward: (mission: MissionDefinition) => void) {}

  recordCameraMoved(): void {
    this.cameraMoved = true
    this.completeReadyMissions()
  }
  recordCameraZoomed(): void {
    this.cameraZoomed = true
    this.completeReadyMissions()
  }
  recordCameraReset(): void {
    this.cameraReset = true
    this.completeReadyMissions()
  }

  updateFacilities(facilities: readonly FacilityInstance[]): void {
    const carousels = facilities.filter(({ definitionId }) => definitionId === 'carousel')
    this.carouselBuilt = carousels.length > 0
    this.carouselConnected = carousels.some(
      ({ status, entranceNodeId }) => status !== 'closed' && Boolean(entranceNodeId),
    )
    this.benchCount = facilities.filter(({ definitionId }) => definitionId === 'bench').length
    this.iceCreamShopCount = facilities.filter(
      ({ definitionId }) => definitionId === 'ice-cream-shop',
    ).length
    this.trashBinCount = facilities.filter(
      ({ definitionId }) => definitionId === 'trash-bin',
    ).length
    const ferrisWheels = facilities.filter(({ definitionId }) => definitionId === 'ferris-wheel')
    this.ferrisWheelBuilt = ferrisWheels.length > 0
    this.ferrisWheelConnected = ferrisWheels.some(
      ({ status, entranceNodeId }) => status !== 'closed' && Boolean(entranceNodeId),
    )
    const coasters = facilities.filter(({ definitionId }) => definitionId === 'roller-coaster')
    this.rollerCoasterBuilt = coasters.length > 0
    this.rollerCoasterConnected = coasters.some(
      ({ status, entranceNodeId }) => status !== 'closed' && Boolean(entranceNodeId),
    )
    this.completeReadyMissions()
  }

  recordCarouselRides(count: number): void {
    if (!Number.isInteger(count) || count < 0)
      throw new RangeError('完成游玩的游客数必须是非负整数')
    this.completedCarouselRides += count
    this.completeReadyMissions()
  }

  recordFacilityUses(definitionId: string, count: number): void {
    if (!Number.isInteger(count) || count < 0) throw new RangeError('设施服务次数必须是非负整数')
    if (definitionId === 'bench') this.completedRests += count
    if (definitionId === 'ice-cream-shop') this.completedIceCreamSales += count
    if (definitionId === 'ferris-wheel') this.completedFerrisWheelRides += count
    if (definitionId === 'roller-coaster') this.completedCoasterRides += count
    this.completeReadyMissions()
  }

  recordParkEvent(): void {
    this.experiencedEventCount += 1
    this.completeReadyMissions()
  }

  recordRepairCompleted(): void {
    this.completedRepairs += 1
    this.completeReadyMissions()
  }

  updateParkLevel(level: number): void {
    this.parkLevel = Math.max(1, Math.floor(level))
    this.completeReadyMissions()
  }

  isFreeBuildUnlocked(): boolean {
    return this.freeBuildUnlocked
  }

  updateCleanliness(cleanliness: number): void {
    if (!Number.isFinite(cleanliness)) throw new RangeError('清洁度必须是有限数')
    this.cleanliness = Math.min(Math.max(cleanliness, 0), 100)
    this.completeReadyMissions()
  }

  isFacilityUnlocked(definitionId: string): boolean {
    return this.unlocked.has(definitionId)
  }

  getSnapshot(): TutorialMissionSnapshot {
    const current = this.definitions().find(({ id }) => !this.completed.has(id)) ?? null
    return {
      currentMission: current
        ? {
            id: current.id,
            title: current.title,
            objectives: current.objectives(),
            rewardLabel: current.rewardLabel,
          }
        : null,
      completedMissionIds: [...this.completed],
      happyStars: this.happyStars,
      unlockedFacilityIds: [...this.unlocked],
      completedCarouselRides: this.completedCarouselRides,
      completedRests: this.completedRests,
      completedIceCreamSales: this.completedIceCreamSales,
      cleanliness: this.cleanliness,
      completedFerrisWheelRides: this.completedFerrisWheelRides,
      completedCoasterRides: this.completedCoasterRides,
      experiencedEventCount: this.experiencedEventCount,
      completedRepairs: this.completedRepairs,
      parkLevel: this.parkLevel,
      freeBuildUnlocked: this.freeBuildUnlocked,
    }
  }

  restore(snapshot: TutorialMissionSnapshot): void {
    this.completed.clear()
    snapshot.completedMissionIds.forEach((id) => this.completed.add(id))
    this.happyStars = snapshot.happyStars
    this.completedCarouselRides = snapshot.completedCarouselRides
    this.completedRests = snapshot.completedRests ?? 0
    this.completedIceCreamSales = snapshot.completedIceCreamSales ?? 0
    this.cleanliness = snapshot.cleanliness ?? 75
    this.completedFerrisWheelRides = snapshot.completedFerrisWheelRides ?? 0
    this.completedCoasterRides = snapshot.completedCoasterRides ?? 0
    this.experiencedEventCount = snapshot.experiencedEventCount ?? 0
    this.completedRepairs = snapshot.completedRepairs ?? 0
    this.parkLevel = snapshot.parkLevel ?? 1
    this.freeBuildUnlocked = snapshot.freeBuildUnlocked ?? false
    this.unlocked.clear()
    snapshot.unlockedFacilityIds.forEach((id) => this.unlocked.add(id))
    if (this.completed.has('tutorial-6')) this.unlocked.add('ferris-wheel')
    if (this.completed.has('tutorial-7')) this.unlocked.add('roller-coaster')
    if (this.completed.has('tutorial-10')) this.freeBuildUnlocked = true
    const objectives = snapshot.currentMission?.objectives ?? []
    this.cameraMoved =
      objectives.find(({ id }) => id === 'move-camera')?.completed ??
      this.completed.has('tutorial-1')
    this.cameraZoomed =
      objectives.find(({ id }) => id === 'zoom-camera')?.completed ??
      this.completed.has('tutorial-1')
    this.cameraReset =
      objectives.find(({ id }) => id === 'reset-camera')?.completed ??
      this.completed.has('tutorial-1')
  }

  private completeReadyMissions(): void {
    for (const mission of this.definitions()) {
      if (this.completed.has(mission.id)) continue
      if (mission.objectives().some(({ completed }) => !completed)) break
      this.completed.add(mission.id)
      this.happyStars += mission.reward.happyStars ?? 0
      mission.reward.unlockFacilityIds?.forEach((definitionId) => this.unlocked.add(definitionId))
      if (mission.reward.unlockFreeBuild) this.freeBuildUnlocked = true
      this.onReward(mission)
    }
  }

  private definitions(): MissionDefinition[] {
    return [
      {
        id: 'tutorial-1',
        title: '欢迎来到悉尼港',
        rewardLabel: '奖励：50 金币',
        reward: { coins: 50 },
        objectives: () => [
          { id: 'move-camera', label: '移动摄像机', completed: this.cameraMoved },
          { id: 'zoom-camera', label: '缩放一次', completed: this.cameraZoomed },
          { id: 'reset-camera', label: '回到公园中心', completed: this.cameraReset },
        ],
      },
      {
        id: 'tutorial-2',
        title: '第一座游乐设施',
        rewardLabel: '奖励：100 金币、1 颗快乐星星',
        reward: { coins: 100, happyStars: 1 },
        objectives: () => [
          { id: 'build-carousel', label: '建造旋转木马', completed: this.carouselBuilt },
          { id: 'connect-carousel', label: '连接入口道路', completed: this.carouselConnected },
        ],
      },
      {
        id: 'tutorial-3',
        title: '欢迎第一批游客',
        rewardLabel: '奖励：50 金币、解锁长椅',
        reward: {
          coins: 50,
          unlockFacilityIds: ['bench', 'ice-cream-shop', 'toilet'],
        },
        objectives: () => [
          {
            id: 'complete-rides',
            label: '让 5 位游客完成旋转木马体验',
            completed: this.completedCarouselRides >= 5,
            progress: `${Math.min(this.completedCarouselRides, 5)}/5`,
          },
        ],
      },
      {
        id: 'tutorial-4',
        title: '游客累了',
        rewardLabel: '奖励：80 金币、1 颗快乐星星',
        reward: { coins: 80, happyStars: 1 },
        objectives: () => [
          {
            id: 'build-benches',
            label: '建造两个长椅',
            completed: this.benchCount >= 2,
            progress: `${Math.min(this.benchCount, 2)}/2`,
          },
          {
            id: 'complete-rests',
            label: '让 3 位游客完成休息',
            completed: this.completedRests >= 3,
            progress: `${Math.min(this.completedRests, 3)}/3`,
          },
        ],
      },
      {
        id: 'tutorial-5',
        title: '甜甜的冰淇淋',
        rewardLabel: '奖励：100 金币、解锁垃圾桶',
        reward: { coins: 100, unlockFacilityIds: ['trash-bin'] },
        objectives: () => [
          {
            id: 'build-ice-cream-shop',
            label: '建造冰淇淋店',
            completed: this.iceCreamShopCount >= 1,
          },
          {
            id: 'complete-sales',
            label: '完成 5 次销售',
            completed: this.completedIceCreamSales >= 5,
            progress: `${Math.min(this.completedIceCreamSales, 5)}/5`,
          },
        ],
      },
      {
        id: 'tutorial-6',
        title: '保持公园整洁',
        rewardLabel: '奖励：2 颗快乐星星',
        reward: { coins: 0, happyStars: 2, unlockFacilityIds: ['ferris-wheel'] },
        objectives: () => [
          {
            id: 'build-trash-bins',
            label: '建造两个垃圾桶',
            completed: this.trashBinCount >= 2,
            progress: `${Math.min(this.trashBinCount, 2)}/2`,
          },
          {
            id: 'raise-cleanliness',
            label: '将清洁度提升到 80',
            completed: this.cleanliness >= 80,
            progress: `${Math.floor(this.cleanliness)}/80`,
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
        objectives: () => [
          { id: 'build-ferris-wheel', label: '建造摩天轮', completed: this.ferrisWheelBuilt },
          {
            id: 'connect-ferris-wheel',
            label: '连接摩天轮入口',
            completed: this.ferrisWheelConnected,
          },
          {
            id: 'ride-ferris-wheel',
            label: '让 12 位游客乘坐摩天轮',
            completed: this.completedFerrisWheelRides >= 12,
            progress: `${Math.min(this.completedFerrisWheelRides, 12)}/12`,
          },
        ],
      },
      {
        id: 'tutorial-8',
        title: '海港速度与激情',
        rewardLabel: '奖励：300 金币、2 颗快乐星星',
        reward: { coins: 300, happyStars: 2, unlockFacilityIds: ['drop-tower'] },
        objectives: () => [
          { id: 'build-coaster', label: '建造固定轨道过山车', completed: this.rollerCoasterBuilt },
          {
            id: 'connect-coaster',
            label: '连接过山车入口',
            completed: this.rollerCoasterConnected,
          },
          {
            id: 'ride-coaster',
            label: '让 8 位游客乘坐过山车',
            completed: this.completedCoasterRides >= 8,
            progress: `${Math.min(this.completedCoasterRides, 8)}/8`,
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
        objectives: () => [
          {
            id: 'experience-event',
            label: '经历一次公园事件',
            completed: this.experiencedEventCount >= 1,
            progress: `${Math.min(this.experiencedEventCount, 1)}/1`,
          },
          {
            id: 'complete-repair',
            label: '完成一次设施维修',
            completed: this.completedRepairs >= 1,
            progress: `${Math.min(this.completedRepairs, 1)}/1`,
          },
        ],
      },
      {
        id: 'tutorial-10',
        title: '三星海港乐园',
        rewardLabel: '奖励：解锁自由建造模式',
        reward: { coins: 0, unlockFreeBuild: true },
        objectives: () => [
          {
            id: 'reach-level-3',
            label: '公园达到 3 级',
            completed: this.parkLevel >= 3,
            progress: `Lv.${this.parkLevel}/3`,
          },
          {
            id: 'earn-eight-stars',
            label: '累计获得 8 颗快乐星星',
            completed: this.happyStars >= 8,
            progress: `${Math.min(this.happyStars, 8)}/8`,
          },
        ],
      },
    ]
  }
}
