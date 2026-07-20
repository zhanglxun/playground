import type { FacilityInstance } from '../facilities/Facility'

export type TutorialMissionId = 'tutorial-1' | 'tutorial-2' | 'tutorial-3'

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
}

export interface MissionReward {
  coins: number
  happyStars?: number
  unlockFacilityIds?: string[]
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
    this.completeReadyMissions()
  }

  recordCarouselRides(count: number): void {
    if (!Number.isInteger(count) || count < 0)
      throw new RangeError('完成游玩的游客数必须是非负整数')
    this.completedCarouselRides += count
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
    }
  }

  restore(snapshot: TutorialMissionSnapshot): void {
    this.completed.clear()
    snapshot.completedMissionIds.forEach((id) => this.completed.add(id))
    this.happyStars = snapshot.happyStars
    this.completedCarouselRides = snapshot.completedCarouselRides
    this.unlocked.clear()
    snapshot.unlockedFacilityIds.forEach((id) => this.unlocked.add(id))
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
          unlockFacilityIds: ['bench', 'ice-cream-shop', 'toilet', 'trash-bin'],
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
    ]
  }
}
