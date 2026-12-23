import { ParadeRenderer } from '../rendering/parade/ParadeRenderer'
import { extractParadeRoute, type ParadeRouteResult } from '../domain/parade/ParadeRoute'
import {
  getFacilityEntranceCoordinate,
  getFacilityOccupiedCells,
} from '../domain/facilities/Facility'
import type { TimeOfDayLabel } from '../domain/weather/dayCycle'
import { ParkCameraController } from '../camera/ParkCameraController'
import { ParkBuildSystem, type BuildFailureReason } from '../domain/build/ParkBuildSystem'
import { DecorationBuildSystem } from '../domain/decorations/DecorationBuildSystem'
import { MapGrid, type GridCoordinate } from '../domain/world/MapGrid'
import { MapOccupancy } from '../domain/world/MapOccupancy'
import { RoadNetwork } from '../domain/world/RoadNetwork'
import { DEFAULT_ROAD_STYLE_ID, getRoadStyle, type RoadStyleId } from '../domain/world/RoadStyle'
import { CharmField } from '../domain/world/CharmField'
import { detectZones, type FormedZone } from '../domain/world/ZoneDetector'
import type { CreateVisitorOptions, VisitorInstance } from '../domain/visitors/Visitor'
import { VisitorPool } from '../domain/visitors/VisitorPool'
import {
  TutorialMissionSystem,
  MISSION_METRICS,
  type MissionDefinition,
} from '../domain/missions/TutorialMissionSystem'
import { generateDailyTasks } from '../domain/missions/DailyTaskGenerator'
import { buildOneTimeTaskDefinitions } from '../domain/missions/oneTimeTasks'
import { AnimalPopulationSystem } from '../domain/extensions/AnimalPopulationSystem'
import { detectEnclosedHabitats } from '../domain/extensions/EnclosedHabitatDetector'
import { EnvironmentalModifierSystem } from '../domain/extensions/EnvironmentalModifierSystem'
import {
  ExplorationSiteSystem,
  type ExplorationDiscoverResult,
} from '../domain/extensions/ExplorationSiteSystem'
import { resolveSceneElementAnchors } from '../domain/extensions/resolveSceneElementAnchors'
import type {
  AnimalPopulationExtension,
  EnvironmentalModifierExtension,
  ExplorationSiteExtension,
} from '../themes/types'
import { BuildPreviewController, type BuildPreviewSnapshot } from '../input/BuildPreviewController'
import { DecorationPreviewController } from '../input/DecorationPreviewController'
import { RoadDrawController, type RoadPreviewSnapshot } from '../input/RoadDrawController'
import { PlacedFacilityRenderer } from '../rendering/facilities/PlacedFacilityRenderer'
import { PlacedDecorationRenderer } from '../rendering/decorations/PlacedDecorationRenderer'
import { ZoneGroundOverlayRenderer } from '../rendering/decorations/ZoneGroundOverlayRenderer'
import { RoadRenderer } from '../rendering/roads/RoadRenderer'
import { VisitorRenderer } from '../rendering/visitors/VisitorRenderer'
import { ParkEntranceRenderer } from '../rendering/visitors/ParkEntranceRenderer'
import {
  AnimalPopulationRenderer,
  type AnimalHabitatRuntime,
} from '../rendering/animals/AnimalPopulationRenderer'
import { SceneManager } from '../rendering/SceneManager'
import { useGameStore } from '../store/gameStore'
import {
  createGameSave,
  getThemeAutosaveSlot,
  hashGameSaveContent,
  IndexedDbGameSaveRepository,
  loadSaveForTheme,
  type GameSave,
  type GameSaveRepository,
} from '../save'
import { RoadPathfinder, type PathfindingResult } from '../systems/pathfinding/RoadPathfinder'
import { VisitorSystem } from '../systems/visitors/VisitorSystem'
import { FacilitySystem } from '../systems/facilities/FacilitySystem'
import { ProgressionSystem } from '../systems/progression/ProgressionSystem'
import { ParkRatingSystem } from '../systems/progression/ParkRatingSystem'
import { FacilityMaintenanceSystem } from '../domain/events/FacilityMaintenance'
import { ParkEventSystem } from '../systems/events/ParkEventSystem'
import { WeatherSystem } from '../systems/weather/WeatherSystem'
import { SEASONS, type BaseWeather, type Season, type WindLevel } from '../domain/weather/Weather'
import type { ThemePack } from '../themes/types'
import { describeSkippedRestore } from '../domain/world/describeSkippedRestore'
import { createInitialParkSnapshot } from '../themes/createInitialParkSnapshot'
import { isInitialFacilityActionAllowed } from '../themes/initialFacilityPolicy'
import { validateThemePack } from '../themes/validateThemePack'
import { EventBus } from './EventBus'
import { GameClock, type GameSpeed } from './GameClock'
import type { GameEvents } from './gameEvents'
import { GameLoop } from './GameLoop'
import { percentile } from './frameStats'

/**
 * Time of day a brand-new park opens at, on the 0–24 clock the daylight curve
 * uses (`sin(((hour - 5) / 14) * PI)`, so daylight peaks at noon). 9am puts the
 * first frame in bright morning light rather than at midnight.
 */
const NEW_PARK_OPENING_HOUR = 9

export class Game {
  private readonly clock = new GameClock()
  private readonly events = new EventBus<GameEvents>()
  private readonly mapGrid: MapGrid
  private readonly mapOccupancy: MapOccupancy
  private readonly parkBuildSystem: ParkBuildSystem
  private readonly decorationBuildSystem: DecorationBuildSystem
  private readonly charmField = new CharmField(30)
  private readonly animalPopulationSystem: AnimalPopulationSystem
  private readonly animalExtensions: readonly AnimalPopulationExtension[]
  private readonly animalHabitats = new Map<string, AnimalHabitatRuntime>()
  private readonly environmentalModifierSystem: EnvironmentalModifierSystem
  private readonly explorationSiteSystem: ExplorationSiteSystem
  private readonly sceneElementAnchors: Readonly<Record<string, GridCoordinate>>
  private readonly explorationSiteAnchors = new Map<string, GridCoordinate>()
  private lastRoadVersionForExploration = -1
  private readonly paradeRenderer: ParadeRenderer
  private paradeRouteCache: { key: string; result: ParadeRouteResult } | null = null
  private paradeUiKey = ''
  private readonly roadNetwork: RoadNetwork
  private readonly roadPathfinder: RoadPathfinder
  private readonly visitorPool = new VisitorPool({ initialSize: 20, maxSize: 80 })
  private readonly visitorSystem: VisitorSystem
  private readonly facilitySystem: FacilitySystem
  private readonly progressionSystem = new ProgressionSystem()
  private readonly parkRating: ParkRatingSystem
  private readonly maintenanceSystem: FacilityMaintenanceSystem
  private readonly parkEventSystem: ParkEventSystem
  private readonly weatherSystem: WeatherSystem
  private readonly tutorialMissions: TutorialMissionSystem
  private readonly oneTimeTaskDefinitions: readonly MissionDefinition[]
  private readonly saveRepository: GameSaveRepository
  private readonly saveSlotId: string
  private readonly loadExistingSave: boolean
  private readonly sceneManager: SceneManager
  private readonly cameraController: ParkCameraController
  /** 进入观赏模式前网格是否开着，退出时还原。 */
  private viewingGridWasVisible = false
  private readonly boatDriving?: BoatDrivingBinding
  private readonly boatNavigation?: BoatNavigation
  /** 海防塔防主题（崖岛要塞）的控制器；其他主题为空。 */
  private readonly defense?: DefenseController
  private defenseUnsubscribe?: () => void
  private defenseDetach?: () => void
  /** 镜头此刻是否由小艇驱动（与玩家主动跟随游客/设施互斥）。 */
  private boatFollowing = false
  private boatHudKey = ''
  private lastGuidePulse = 0
  private readonly boatFishing?: BoatFishing
  private readonly boatFishingInput?: BoatFishingBinding
  /** 手柄（规划 1.13.0 T9）：开船、钓鱼、菜单键开图鉴；只在有小艇的主题里接。 */
  private readonly gamepad = createGamepadInput({
    layout: () => useGameStore.getState().gamepadPreferences.layout,
  })
  private gamepadFrame: GamepadFrame | null = null
  private boatInputFree: () => boolean = () => false
  private readonly fishingHaptics = createFishingHaptics()
  private hapticSnapshot: FishingSnapshot | null = null
  /** 上一帧还允许振动：一旦不允许（暂停、开图鉴、关掉振动、换回键盘）就立刻停一次。 */
  private rumbleAllowed = false
  private readonly markKeyboardInput = (): void =>
    useGameStore.getState().setInputDevice('keyboard')
  private lastFishingPhase: string | null = null
  private readonly fishingViewRight = new Vector3()
  /** 钓上鱼时的镜头推近；`set` 是上一帧设的缩放，用来发现玩家自己动了镜头。 */
  /** 钓上鱼推近时，镜头焦点从船心移向钓鱼人（0～1，跟着推近的缓动走）。 */
  private catchFocus = 0
  private catchZoom: { from: number; peak: number; elapsed: number; set: number } | null = null
  private readonly buildPreviewController: BuildPreviewController
  private readonly decorationPreviewController: DecorationPreviewController
  private readonly placedFacilityRenderer: PlacedFacilityRenderer
  private readonly placedDecorationRenderer: PlacedDecorationRenderer
  private readonly zoneGroundOverlayRenderer: ZoneGroundOverlayRenderer
  private readonly roadRenderer: RoadRenderer
  private readonly roadDrawController: RoadDrawController
  private readonly visitorRenderer: VisitorRenderer
  private readonly parkEntranceRenderer: ParkEntranceRenderer
  private readonly animalPopulationRenderer: AnimalPopulationRenderer
  private readonly loop: GameLoop
  private pointerDownPosition: { x: number; y: number } | null = null
  private hiddenMovingFacilityId: string | null = null
  private elapsedSinceDebugUpdate = 0
  private frameCountSinceDebugUpdate = 0
  /** 本帧内所有 `fixedUpdate` 的累计耗时；每帧在 `render()` 里读走并清零。
   * 固定步长循环一帧可能跑 0~8 次 update，所以必须累加而不是取单次。 */
  private updateMsThisFrame = 0
  /** 当前采样窗口内的逐帧耗时（毫秒），窗口结束时算 p95 与峰值后清空。 */
  private readonly frameMsSamples: number[] = []
  private updateMsInWindow = 0
  private renderMsInWindow = 0
  private lastFacilityProjectionKey = ''
  private autosaveElapsed = 0
  private autosaveSuspended = false
  private uiPublishElapsed = 0
  private lastPublishedCleanliness = -1
  private cleanliness: number
  private savePromise: Promise<boolean> | null = null
  private startPromise: Promise<void> | null = null
  private lastPersistedContentHash: string | null = null
  private readonly onEntitySelected: () => void
  private readonly onSavePersisted: (save: GameSave) => void | Promise<void>
  private readonly onFishCaught: (fish: FishingCatch) => void
  private readonly onFishingCast: (record: FishingCastRecord) => void
  private readonly defenseCloud: { port: DefenseCloudPort; saveId: string } | null
  private readonly onTreasureFound: (treasureId: string) => void
  private readonly onBoxOpened: (reveal: BoxReveal) => void
  private readonly onThemeFind: (collectionId: string, entryId: string) => void
  private themeInteractable?: ThemeInteractable
  private themeStory?: ThemeStory
  private storyPickDetach?: () => void
  private themePickDetach?: () => void
  private readonly persistSave: (save: GameSave) => Promise<void>
  private saveAgainRequested = false
  private disposed = false
  private readonly activeEventTypes = new Set<string>()
  private readonly completedZonePackIds = new Set<string>()
  private continuousBuilding = false
  private movingDecorationId: string | null = null
  private readonly facilitySkinSelections = new Map<string, string>()
  private readonly resizeObserver = new ResizeObserver(() => this.resize())
  private currentDayIndex = -1
  private dailyCleanlinessPeak = 0

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly theme: ThemePack,
    options: {
      saveRepository?: GameSaveRepository
      saveSlotId?: string
      loadExistingSave?: boolean
      onEntitySelected?: () => void
      onSavePersisted?: (save: GameSave) => void | Promise<void>
      persistSave?: (save: GameSave) => Promise<void>
      /** 钓上一条鱼（记进图鉴由外面做：图鉴按乐园存档槽归属，`Game` 不知道槽）。 */
      onFishCaught?: (fish: FishingCatch) => void
      /** 一竿结束（挥杆日志，规划 1.13.0 T0）：存哪里、传不传云端由外面决定。 */
      onFishingCast?: (record: FishingCastRecord) => void
      /** 开船找到漂流瓶指的宝物（记进「怪东西」那一页由外面做）。 */
      onTreasureFound?: (treasureId: string) => void
      /** 海防云存档网关（登录账号才有；游客为空，只存本机）。 */
      defenseCloud?: { port: DefenseCloudPort; saveId: string } | null
      /** 开了一只盲盒（规划 1.15.0）：玩具记进 `toys`、彩蛋记进 `boxeggs`，由外面做。 */
      onBoxOpened?: (reveal: BoxReveal) => void
      /** 点中主题里的可拾取物（潮汐滩涂的赶海）：记进对应图鉴由外面做。 */
      onThemeFind?: (collectionId: string, entryId: string) => void
      /** 玩家经营过的主题（鲸屿航行时会路过它们）。 */
      visitedThemes?: readonly { id: string; name: string }[]
    } = {},
  ) {
    validateThemePack(theme)
    this.saveRepository = options.saveRepository ?? new IndexedDbGameSaveRepository()
    this.saveSlotId = options.saveSlotId ?? getThemeAutosaveSlot(theme.id)
    this.parkRating = new ParkRatingSystem(theme.id, this.progressionSystem)
    this.loadExistingSave = options.loadExistingSave ?? true
    this.onEntitySelected = options.onEntitySelected ?? (() => undefined)
    this.onSavePersisted = options.onSavePersisted ?? (() => undefined)
    this.onFishCaught = options.onFishCaught ?? (() => undefined)
    this.onFishingCast = options.onFishingCast ?? (() => undefined)
    this.defenseCloud = options.defenseCloud ?? null
    this.onTreasureFound = options.onTreasureFound ?? (() => undefined)
    this.onBoxOpened = options.onBoxOpened ?? (() => undefined)
    this.onThemeFind = options.onThemeFind ?? (() => undefined)
    this.persistSave =
      options.persistSave ?? ((save) => this.saveRepository.save(this.saveSlotId, save))
    const { world, initialState } = theme
    const facilities = theme.facilities.definitions
    const initialPark = createInitialParkSnapshot(theme)
    const groundSurfaceY = world.environment.groundSurfaceY
    this.mapGrid = new MapGrid(world.mapGrid)
    this.mapOccupancy = new MapOccupancy(this.mapGrid)
    const themeExtensions = theme.extensions ?? []
    const animalExtensions = themeExtensions.filter(
      (extension): extension is AnimalPopulationExtension => extension.kind === 'animal-population',
    )
    this.animalExtensions = animalExtensions
    const environmentalExtensions = themeExtensions.filter(
      (extension): extension is EnvironmentalModifierExtension =>
        extension.kind === 'environmental-modifier',
    )
    const explorationExtensions = themeExtensions.filter(
      (extension): extension is ExplorationSiteExtension => extension.kind === 'exploration-site',
    )
    this.animalPopulationSystem = new AnimalPopulationSystem(animalExtensions)
    this.environmentalModifierSystem = new EnvironmentalModifierSystem(environmentalExtensions)
    this.explorationSiteSystem = new ExplorationSiteSystem(explorationExtensions)
    this.sceneElementAnchors = resolveSceneElementAnchors(theme.scene, theme.world, this.mapGrid)
    for (const extension of explorationExtensions) {
      const anchor = this.sceneElementAnchors[extension.siteElementId]
      if (anchor) this.explorationSiteAnchors.set(extension.id, anchor)
    }
    this.parkBuildSystem = new ParkBuildSystem(this.mapOccupancy, facilities, {
      initialCoins: initialState.coins,
    })
    this.decorationBuildSystem = new DecorationBuildSystem(
      this.mapOccupancy,
      theme.content?.decorations ?? {},
      this.parkBuildSystem,
    )
    this.roadNetwork = new RoadNetwork(this.mapGrid, this.mapOccupancy)
    this.roadNetwork.setFerryLinks(theme.world.ferryLinks ?? [])
    this.roadPathfinder = new RoadPathfinder(this.roadNetwork)
    this.parkBuildSystem.restore({
      coins: initialPark.coins,
      facilities: initialPark.facilities,
    })
    this.decorationBuildSystem.restore(initialPark.decorations)
    this.cleanliness = initialPark.cleanliness
    const oneTimeTaskDefinitions = buildOneTimeTaskDefinitions(
      theme.content?.zonePacks ?? [],
      explorationExtensions,
    )
    this.oneTimeTaskDefinitions = oneTimeTaskDefinitions
    this.tutorialMissions = new TutorialMissionSystem(
      theme.missions.definitions,
      theme.missions.initialUnlockedFacilityIds,
      (mission) => {
        this.parkBuildSystem.grantCoins(mission.reward.coins)
        this.progressionSystem.claimReward(mission.id, {
          happyStars: mission.reward.happyStars,
          experience: 100,
        })
        this.publishProgression()
        this.tutorialMissions.updateParkLevel(this.progressionSystem.getParkLevel())
        this.setActionMessage(`任务完成：${mission.title}，${mission.rewardLabel}`)
        this.syncMissionState()
        this.syncFacilityRuntimeState()
      },
      (task) => {
        if (task.reward.coins) this.parkBuildSystem.grantCoins(task.reward.coins)
        if (task.reward.happyStars) this.progressionSystem.grantHappyStars(task.reward.happyStars)
        this.publishProgression()
        this.setActionMessage(`每日任务完成：${task.title}，${task.rewardLabel}`)
        this.syncMissionState()
      },
      () => {
        this.progressionSystem.grantHappyStars(1)
        this.publishProgression()
        this.setActionMessage('今日每日任务全部完成，额外 ⭐×1！')
        this.syncMissionState()
      },
      () => this.progressionSystem.getSnapshot().happyStars,
      oneTimeTaskDefinitions,
      (task) => {
        if (task.reward.happyStars) this.progressionSystem.grantHappyStars(task.reward.happyStars)
        if (task.reward.badgeId) this.progressionSystem.grantBadge(task.reward.badgeId)
        this.publishProgression()
        this.setActionMessage(
          `${task.category === 'collection' ? '收集完成' : '成就达成'}：${task.title}，${task.rewardLabel}`,
        )
        this.syncMissionState()
      },
    )
    this.sceneManager = new SceneManager(
      canvas,
      this.mapGrid,
      world,
      theme.createWorld,
      theme.weatherPalette,
    )
    this.cameraController = new ParkCameraController(canvas, world.camera, {
      onMove: () => {
        this.tutorialMissions.recordCameraMoved()
        this.syncMissionState()
      },
      onZoom: () => {
        this.tutorialMissions.recordCameraZoomed()
        this.syncMissionState()
      },
      onFollowLost: () => useGameStore.getState().setFollowTarget(null),
    })
    // 海防塔防：世界根上挂着控制器；它的数据推给界面，点击炮位走它自己的拾取。
    const defense = this.sceneManager.scene.children.map(getDefense).find(Boolean)
    if (defense) {
      this.defense = defense
      if (typeof localStorage !== 'undefined')
        defense.configurePersistence(localStorage, this.saveSlotId)
      // 云端海防存档按乐园存档槽的 id（= game_saves.id）存取。
      if (this.defenseCloud)
        defense.configureCloud(this.defenseCloud.port, this.defenseCloud.saveId)
      this.defenseUnsubscribe = defense.subscribe((view) =>
        useGameStore.getState().setDefense(view),
      )
      this.defenseDetach = bindDefensePicking(
        canvas,
        () => this.cameraController.camera,
        defense,
        () => !this.clock.getSnapshot().isPaused,
        (id) => this.defenseCommand({ type: 'collectPack', id }),
        (id) => this.defenseCommand({ type: 'collectCrate', id }),
      )
    }
    // 主题里能点的小东西（潮汐滩涂的赶海）：世界只答"点中了哪个"，收集与记分在这里。
    const interactable = this.sceneManager.scene.children.map(getThemeInteractable).find(Boolean)
    if (interactable) {
      this.themeInteractable = interactable
      useGameStore.getState().setThemeBook({
        title: interactable.bookTitle,
        collectionId: interactable.collectionId,
        entries: interactable.entries,
        groups: interactable.bookGroups,
        eyebrow: interactable.bookEyebrow,
        hint: interactable.bookHint,
      })
      this.themePickDetach = bindThemePicking(
        canvas,
        () => this.cameraController.camera,
        interactable,
        () =>
          !this.clock.getSnapshot().isPaused &&
          !useGameStore.getState().themeBookOpen &&
          !this.buildPreviewController.getSnapshot().activeDefinitionId &&
          !this.roadDrawController.isActive() &&
          !this.decorationPreviewController.getSnapshot().activeDecorationDefinitionId,
        (id) => this.collectThemeFind(id),
      )
    }
    // 主题剧情线（鲸屿）：世界里挂着控制器，它要动世界以外的东西都经过这里的宿主。
    this.themeStory = this.sceneManager.scene.children.map(getThemeStory).find(Boolean)
    if (this.themeStory) {
      const story = this.themeStory
      story.start(this.createStoryHost(), { visitedThemes: options.visitedThemes ?? [] })
      this.storyPickDetach = bindThemePicking(
        canvas,
        () => this.cameraController.camera,
        story,
        () =>
          !this.clock.getSnapshot().isPaused &&
          !this.cameraController.isViewing() &&
          !this.buildPreviewController.getSnapshot().activeDefinitionId &&
          !this.roadDrawController.isActive() &&
          !this.decorationPreviewController.getSnapshot().activeDecorationDefinitionId,
        (id) => {
          story.touch(id)
          this.syncMissionState()
        },
      )
    }
    const boatNavigation = this.sceneManager.scene.children.map(getBoatNavigation).find(Boolean)
    if (boatNavigation) {
      this.boatNavigation = boatNavigation
      const free = () =>
        !this.clock.getSnapshot().isPaused &&
        !useGameStore.getState().fishBookOpen &&
        !this.buildPreviewController.getSnapshot().activeDefinitionId &&
        !this.roadDrawController.isActive() &&
        !this.decorationPreviewController.getSnapshot().activeDecorationDefinitionId
      this.boatInputFree = free
      // 键盘、鼠标一动，界面上的按键提示切回键盘。
      window.addEventListener('keydown', this.markKeyboardInput)
      window.addEventListener('pointerdown', this.markKeyboardInput)
      this.boatFishing = this.sceneManager.scene.children.map(getBoatFishing).find(Boolean)
      if (this.boatFishing) {
        this.boatFishingInput = bindBoatFishing(canvas, free)
        useGameStore.getState().setFishCatalog(this.boatFishing.catalog)
        if (import.meta.env.DEV) {
          // 开发模式：在浏览器控制台里敲 `__openFishingGrounds()`，把宝物、海图碎片都当成找到过，
          // 钓场立刻全部开放（只在内存里，刷新就恢复）。夜里才开放的发光湾要等天黑。
          const fishing = this.boatFishing
          ;(window as unknown as Record<string, unknown>).__openFishingGrounds = () => {
            const ids = [fishing.catalog.extras, fishing.catalog.charts].flatMap(
              (page) => page?.entries.map((entry) => entry.id) ?? [],
            )
            fishing.setTreasureProgress?.(99, ids)
            return `已开放：${ids.length} 项`
          }
        }
      }
      this.boatDriving = bindBoatDriving(
        canvas,
        this.cameraController.camera,
        boatNavigation,
        // 抛竿到出结果之间小艇刹停，右键与 WASD 不驾驶。
        () => free() && !this.boatFishing?.engaged,
        (metric) => {
          this.tutorialMissions.recordMetric(metric, 1)
          this.syncMissionState()
        },
        () => this.gamepadFrame?.boat ?? null,
      )
    }
    this.placedFacilityRenderer = new PlacedFacilityRenderer(
      this.sceneManager.scene,
      this.mapGrid,
      facilities,
      groundSurfaceY,
      theme.content?.facilitySkins,
      world.environment.waterLevel,
      false,
      world.waterMarkers,
      world.terrainHeightAt,
    )
    this.placedDecorationRenderer = new PlacedDecorationRenderer(
      this.sceneManager.scene,
      this.mapGrid,
      theme.content?.decorations ?? {},
      groundSurfaceY,
    )
    this.zoneGroundOverlayRenderer = new ZoneGroundOverlayRenderer(
      this.sceneManager.scene,
      this.mapGrid,
      groundSurfaceY,
    )
    this.paradeRenderer = new ParadeRenderer(this.mapGrid, this.sceneManager.scene, groundSurfaceY)
    useGameStore.getState().setParade(this.paradeRenderer.snapshot())
    this.roadRenderer = new RoadRenderer(this.mapGrid, this.sceneManager.scene, groundSurfaceY)
    this.visitorRenderer = new VisitorRenderer(
      this.sceneManager.scene,
      this.mapGrid,
      groundSurfaceY,
      20,
    )
    this.parkEntranceRenderer = new ParkEntranceRenderer(
      this.sceneManager.scene,
      this.mapGrid,
      world.entrance,
      groundSurfaceY,
      this.theme.id,
    )
    this.animalPopulationRenderer = new AnimalPopulationRenderer(
      this.sceneManager.scene,
      this.mapGrid,
      groundSurfaceY,
      this.animalPopulationSystem,
      animalExtensions,
      // 水生物种（热带鱼）挂在水面而不是地面上；不涉及水的主题传了也不影响
      world.environment.waterLevel,
    )
    this.roadNetwork.restore(initialPark.roads)
    this.roadRenderer.sync(this.roadNetwork.getSnapshot().cells)
    this.visitorSystem = new VisitorSystem(
      this.visitorPool,
      this.roadPathfinder,
      () => this.parkBuildSystem.getSnapshot().facilities,
      {
        entrance: world.entrance,
        targetVisitorCount: 20,
        definitions: facilities,
        getFacilityCharmBonus: (_facility, entrance) =>
          this.charmField.getCharmAt(
            entrance,
            this.decorationBuildSystem.getSnapshot(),
            this.theme.content?.decorations ?? {},
            this.animalPopulationSystem.getCharmSources(this.getAnimalHabitatAnchors()),
          ),
      },
    )
    this.facilitySystem = new FacilitySystem(
      this.parkBuildSystem,
      facilities,
      {
        getActiveVisitors: () => this.visitorSystem.getActiveVisitors(),
        beginRide: (visitorId, definition) => this.visitorSystem.beginRide(visitorId, definition),
        chargeAndFinishRide: (visitorId, ticketPrice, definition) =>
          this.visitorSystem.chargeAndFinishRide(visitorId, ticketPrice, definition),
        releaseRide: (visitorId) => this.visitorSystem.releaseRide(visitorId),
      },
      {
        onRevenue: (_facilityId, amount, visitorCount) => {
          useGameStore.getState().showIncomeFeedback(amount, visitorCount)
          this.tutorialMissions.recordMetric('daily:coins', amount)
          this.tutorialMissions.recordMetric('achv:coins', amount)
          this.syncFacilityRuntimeState()
        },
        onRideCompleted: (facilityId, visitorCount) => {
          const definitionId = this.parkBuildSystem.getFacility(facilityId)?.definitionId
          if (!definitionId) return
          this.tutorialMissions.recordFacilityUses(definitionId, visitorCount)
          this.tutorialMissions.recordMetric('daily:rides', visitorCount)
          this.tutorialMissions.recordMetric('achv:rides', visitorCount)
          if (definitionId === 'ice-cream-shop') this.cleanliness -= visitorCount * 1.5
          this.updateCleanliness(true)
        },
      },
    )
    this.maintenanceSystem = new FacilityMaintenanceSystem({
      setFacilityBroken: (id) => this.parkBuildSystem.setFacilityStatus(id, 'broken'),
      setFacilityRepairing: (id) => this.parkBuildSystem.setFacilityStatus(id, 'repairing'),
      setFacilityRepaired: (id) => {
        const repaired = this.parkBuildSystem.setFacilityStatus(id, 'idle')
        if (repaired) this.tutorialMissions.recordRepairCompleted()
        return repaired
      },
    })
    this.parkEventSystem = new ParkEventSystem(theme.events, this.maintenanceSystem, {
      getBreakdownCandidateIds: () =>
        this.parkBuildSystem
          .getSnapshot()
          .facilities.filter(
            (facility) => !['closed', 'broken', 'repairing'].includes(facility.status),
          )
          .map(({ id }) => id),
      onEventStarted: (event) => {
        this.activeEventTypes.add(event.type)
        this.tutorialMissions.recordParkEvent()
        this.refreshEventEffects()
        if (event.facilityId) {
          this.setActionMessage('设施发生故障！选择故障设施并点击“开始维修”。')
        }
      },
      onEventEnded: (event) => {
        this.activeEventTypes.delete(event.type)
        this.refreshEventEffects()
      },
    })
    this.weatherSystem = new WeatherSystem(theme.weatherPalette)
    // A fresh park used to open at elapsed time 0, which the daylight curve
    // reads as midnight — every new park's very first frame was a night scene.
    // Start new parks at mid-morning instead. Restoring a save overwrites this
    // from `save.statistics.elapsedGameSeconds`, so continued parks keep their
    // own time of day.
    this.clock.restoreElapsedGameSeconds(
      (NEW_PARK_OPENING_HOUR / 24) * this.weatherSystem.dayLengthSeconds,
    )
    this.buildPreviewController = new BuildPreviewController(
      canvas,
      this.cameraController.camera,
      this.mapGrid,
      this.mapOccupancy,
      this.sceneManager.scene,
      groundSurfaceY,
      this.handleBuildPreviewChange,
      theme.content?.facilitySkins,
      world.environment.waterLevel,
    )
    this.decorationPreviewController = new DecorationPreviewController(
      canvas,
      this.cameraController.camera,
      this.mapGrid,
      this.mapOccupancy,
      this.sceneManager.scene,
      groundSurfaceY,
      (snapshot) => {
        if (!snapshot.activeDecorationDefinitionId && this.movingDecorationId) {
          this.placedDecorationRenderer.setVisible(this.movingDecorationId, true)
          this.movingDecorationId = null
        }
        const isPlacingDecoration = snapshot.activeDecorationDefinitionId !== null
        if (!isPlacingDecoration) this.setActionMessage(null)
        useGameStore.getState().setDecorationPreview(snapshot)
        this.sceneManager.setGridVisible(isPlacingDecoration)
        useGameStore.getState().setGridVisible(isPlacingDecoration)
        this.cameraController.setInputEnabled(!isPlacingDecoration)
      },
    )
    this.roadDrawController = new RoadDrawController(
      canvas,
      this.cameraController.camera,
      this.mapGrid,
      this.roadNetwork,
      this.roadRenderer,
      groundSurfaceY,
      (cost) => this.parkBuildSystem.canAfford(cost),
      this.handleRoadPreviewChange,
      this.commitRoadPath,
    )
    this.loop = new GameLoop(
      this.clock,
      {
        // 在回调这一层计时，而不是改 `fixedUpdate` 的函数体——这样 CPU 模拟耗时的
        // 度量点和被度量的逻辑保持解耦，往 fixedUpdate 里加系统不用动计时代码。
        fixedUpdate: (deltaSeconds) => {
          const startedAt = performance.now()
          this.fixedUpdate(deltaSeconds)
          this.updateMsThisFrame += performance.now() - startedAt
        },
        render: (_alpha, realDeltaSeconds) => this.render(realDeltaSeconds),
      },
      {
        maxFixedUpdatesPerFrame: 8,
        onError: (error) => {
          console.error('游戏循环已从异常中恢复', error)
          this.setActionMessage('运行中出现异常，游戏已自动恢复。')
        },
      },
    )

    // Observing the canvas box (rather than window resize) also catches
    // layout-only changes, e.g. the build drawer opening/closing narrows the
    // canvas without the window itself resizing.
    this.resizeObserver.observe(canvas)
    canvas.addEventListener('pointerdown', this.handlePointerDown)
    canvas.addEventListener('click', this.handleCanvasClick)
    this.resize()
    this.publishClock()
    this.syncPlacedFacilities()
    this.syncPlacedDecorations()
    useGameStore.getState().setCleanliness(this.cleanliness)
    this.publishProgression()
    const initialRoads = this.roadNetwork.getSnapshot()
    useGameStore.getState().setRoadState(initialRoads.cells.length, initialRoads.version)
    useGameStore.getState().setGridInfo(this.mapGrid.cellSize, this.mapGrid.countBuildableCells())
  }

  start(): Promise<void> {
    if (this.startPromise) return this.startPromise
    this.events.emit('game:started', undefined)
    this.startPromise = (async () => {
      if (this.loadExistingSave) {
        const loaded = await this.loadGame()
        if (!loaded && !this.disposed) {
          throw new Error('无法读取已有乐园存档，已停止启动以保护原有进度。')
        }
      } else {
        // A newly-created slot must receive its first local payload before it
        // is exposed to autosave/sync. Otherwise a slot can exist for up to
        // one autosave interval with metadata only, and sync has nothing to
        // upload.
        await this.saveGame()
      }
      if (!this.disposed) this.loop.start()
    })()
    return this.startPromise
  }

  setPaused(paused: boolean): void {
    this.clock.setPaused(paused)
    this.publishClock()
  }

  setSpeed(speed: GameSpeed): void {
    this.clock.setSpeed(speed)
    this.publishClock()
  }

  setAutosaveSuspended(suspended: boolean): void {
    this.autosaveSuspended = suspended
  }

  /**
   * 开发调试专用：立即强制天气/风力/季节，跳过渐变过渡。
   * 仅用于开发环境下的调试面板，生产环境下调用无效果。
   */
  debugForceWeather(overrides: {
    baseWeather?: BaseWeather
    windLevel?: WindLevel
    season?: Season
  }): void {
    if (!import.meta.env.DEV) return
    const snapshot = this.weatherSystem.getSnapshot()
    this.weatherSystem.restore({
      ...snapshot,
      baseWeather: overrides.baseWeather ?? snapshot.baseWeather,
      windLevel: overrides.windLevel ?? snapshot.windLevel,
      seasonIndex: overrides.season ? SEASONS.indexOf(overrides.season) : snapshot.seasonIndex,
    })
  }

  /**
   * 开发调试专用：将游戏时钟跳转到当前游戏日的指定小时（0~24），用于快速预览昼夜光照。
   * 仅用于开发环境下的调试面板，生产环境下调用无效果。
   */
  debugSetHourOfDay(hour: number): void {
    if (!import.meta.env.DEV) return
    this.applyHourOfDay(hour)
  }

  private applyHourOfDay(hour: number): void {
    if (!Number.isFinite(hour) || hour < 0 || hour >= 24) return
    const dayLengthSeconds = this.weatherSystem.dayLengthSeconds
    const currentElapsedSeconds = this.clock.getSnapshot().elapsedGameSeconds
    const currentDay = Math.floor(currentElapsedSeconds / dayLengthSeconds)
    this.clock.restoreElapsedGameSeconds(
      currentDay * dayLengthSeconds + (hour / 24) * dayLengthSeconds,
    )
    this.publishClock()
  }

  /**
   * 正式玩法「天气魔法」。chargeStars 为 true 时扣 1 快乐星（余额不足则不施法返回 false）；
   * debug 面板传 chargeStars:false 表示不扣星、无限制。
   */
  castWeatherMagic(
    overrides: {
      baseWeather?: BaseWeather
      windLevel?: WindLevel
      season?: Season
      rainbow?: boolean
      /**
       * 把昼夜观感钉在某个时段，`null` 表示恢复跟随时钟。
       *
       * 取代了旧的 `hourOfDay`。旧做法是回拨全局游戏时钟
       * （`applyHourOfDay` → `clock.restoreElapsedGameSeconds`），而
       * `elapsedGameSeconds` 还喂着每日任务的 dayIndex 与存档里的总时长
       * 统计；做成常驻控件后玩家会频繁触发，那两处都会被污染。钉选只改
       * 渲染用的 dayFraction，时钟一秒不动。
       */
      pinnedTimeOfDay?: TimeOfDayLabel | null
    },
    options: { chargeStars?: boolean } = {},
  ): boolean {
    const chargeStars = options.chargeStars ?? true
    if (chargeStars && !this.progressionSystem.spendHappyStars(1)) {
      return false
    }
    if (
      overrides.baseWeather !== undefined ||
      overrides.windLevel !== undefined ||
      overrides.season !== undefined ||
      overrides.pinnedTimeOfDay !== undefined
    ) {
      this.weatherSystem.forceWeather(
        {
          baseWeather: overrides.baseWeather,
          windLevel: overrides.windLevel,
          season: overrides.season,
        },
        this.weatherSystem.dayLengthSeconds,
      )
    }
    if (overrides.rainbow) this.weatherSystem.showRainbow()
    if (overrides.pinnedTimeOfDay !== undefined) {
      this.weatherSystem.setPinnedTimeOfDay(overrides.pinnedTimeOfDay)
    }
    if (chargeStars) this.publishProgression()
    this.tutorialMissions.recordMetric('achv:weather-magic', 1)
    return true
  }

  resetCamera(): void {
    this.boatDriving?.detach()
    this.boatFollowing = false
    this.cameraController.reset()
    useGameStore.getState().setFollowTarget(null)
    this.tutorialMissions.recordCameraReset()
    this.syncMissionState()
  }

  /**
   * 观赏 / 拍照模式（`玩法深度与长线目标-评估方案.md` §5）。纯观感：不动建造状态以外的
   * 任何玩法数据。进入时取消正在进行的放置、收起选中与网格，相机改成左键环绕。
   */
  enterViewingMode(): void {
    if (this.cameraController.isViewing()) return
    this.cancelBuilding()
    this.selectFacility(null)
    this.selectVisitor(null)
    useGameStore.getState().setSelectedDecoration(null)
    this.viewingGridWasVisible = useGameStore.getState().isGridVisible
    this.setGridVisible(false)
    this.cameraController.setViewingMode(true)
  }

  exitViewingMode(): void {
    if (!this.cameraController.isViewing()) return
    this.cameraController.setViewingMode(false)
    this.weatherSystem.setViewingDayFraction(null)
    if (this.viewingGridWasVisible) this.setGridVisible(true)
    this.viewingGridWasVisible = false
  }

  /** 观赏模式下把光照临时放到某个钟点（0~24），`null` 跟随时钟。不进存档。 */
  setViewingHour(hour: number | null): void {
    this.weatherSystem.setViewingDayFraction(hour === null ? null : hour / 24)
  }

  /**
   * 截下当前画面。渲染器没开 `preserveDrawingBuffer`（开了全程掉性能），所以这里先同步
   * 渲染一帧、紧接着在同一个任务里取像素——浏览器合成之前缓冲区还在。
   */
  capturePhoto(): Promise<Blob | null> {
    this.sceneManager.render(this.cameraController.camera)
    return new Promise((resolve) => {
      try {
        this.canvas.toBlob((blob) => resolve(blob), 'image/png')
      } catch {
        resolve(null)
      }
    })
  }

  /** 玩家主动跳过引导教程：一次性发放剩余教程奖励（金币/星/设施解锁/自由建造），直接进入自由建造。 */
  skipTutorial(): void {
    if (!this.tutorialMissions.getSnapshot().currentMission) return
    this.tutorialMissions.skipTutorial()
    this.setActionMessage('已跳过教程，尽情建造你的乐园吧！')
    this.syncMissionState()
    this.syncFacilityRuntimeState()
  }

  startFollowingFacility(facilityId: string): void {
    if (this.paradeRenderer.active && this.paradeRenderer.snapshot().gateId === facilityId) {
      if (this.cameraController.startFollow(() => this.paradeRenderer.getFollowWorldPosition()))
        useGameStore.getState().setFollowTarget({ type: 'facility', id: facilityId })
      return
    }
    const started = this.cameraController.startFollow(() =>
      this.placedFacilityRenderer.getFollowWorldPosition(facilityId),
    )
    if (started) useGameStore.getState().setFollowTarget({ type: 'facility', id: facilityId })
  }

  startFollowingVisitor(visitorId: string): void {
    const started = this.cameraController.startFollow(() =>
      this.visitorRenderer.getFollowWorldPosition(visitorId),
    )
    if (started) useGameStore.getState().setFollowTarget({ type: 'visitor', id: visitorId })
  }

  /**
   * 「回到小艇」：镜头重新跟上小艇并拉近到驾驶档。只有开了镜头跟船的主题才有这个按钮。
   * 驾驶档 2.0：画幅 75 下 1.5 倍船身也只有四十来个像素；钓鱼要看清浮标和钓点圈，
   * 2.0（可见高度约 37）比珊瑚秘湾默认镜头（60）还近一些。
   */
  /** 海防塔防的界面指令（建造 / 重建 / 拆除 / 提前出击 / 重开）。 */
  defenseCommand(command: DefenseCommand): void {
    this.defense?.command(command)
  }

  recallBoat(): void {
    const navigation = this.boatNavigation
    if (!navigation?.followCamera || !this.boatDriving) return
    useGameStore.getState().setFollowTarget(null)
    this.boatDriving.recall()
    this.boatFollowing = this.cameraController.startFollow(() =>
      boatFollowPosition(navigation, this.catchFocus),
    )
    const camera = this.cameraController.camera
    if (camera.zoom < BOAT_FOLLOW_ZOOM) {
      camera.zoom = BOAT_FOLLOW_ZOOM
      camera.updateProjectionMatrix()
    }
    this.updateBoatCamera()
  }

  /** 面板按钮：按下 F（抛竿、提竿、开始收线）、松开 F、按 Q。 */
  /** 图鉴里已有的鱼（进乐园时读一次）：钓鱼会话据此让没钓到过的鱼更容易咬钩。 */
  /** 捞到过几个漂流瓶、找到过哪些宝物：决定哪些宝物点显形。 */
  setTreasureProgress(bottles: number, found: Iterable<string>): void {
    this.boatFishing?.setTreasureProgress?.(bottles, found)
  }

  setCollectedFish(ids: Iterable<string>): void {
    this.boatFishing?.setCollected?.(ids)
  }
  /** 图鉴里已有的玩具和彩蛋（进乐园时读一次）：没拿过的更容易开到。 */
  setCollectedToys(ids: Iterable<string>): void {
    this.boatFishing?.setCollectedToys?.(ids)
  }
  /** 盲盒的本机存档（货轮库存、水里的箱子、保底、冷却）：刷新接着走。 */
  saveBlindBox(): unknown {
    return this.boatFishing?.saveBlindBox?.() ?? null
  }
  restoreBlindBox(state: unknown): void {
    if (state) this.boatFishing?.restoreBlindBox?.(state)
  }
  /** 面板上的「开箱」按钮（同键盘空格、手柄 Y）。 */
  openBoxAction(): void {
    this.boatFishingInput?.open()
  }
  pressFishingAction(): void {
    this.boatFishingInput?.press()
  }
  releaseFishingAction(): void {
    this.boatFishingInput?.release()
  }
  steerFishing(direction: -1 | 1, active: boolean): void {
    this.boatFishingInput?.steer(direction, active)
  }
  cancelFishing(): void {
    this.boatFishingInput?.cancel()
  }

  /**
   * 钓鱼用**真实时间**推进：力度条、咬钩窗口、张力不随游戏倍速变快；暂停时停。
   * 第一次抛竿、第一条鱼记成任务指标（前缀与开船相同）。
   */
  /**
   * 手柄每帧轮询一次（规划 1.13.0 T9）：开船和钓鱼读 `gamepadFrame`。页面在后台、没有焦点、
   * 暂停、在建造时输入归零（键盘要画布焦点，手柄不需要，但不能在后台误响应）。
   * 菜单键开关图鉴。
   */
  private pollGamepad(): void {
    if (!this.boatNavigation) return
    const focused =
      typeof document === 'undefined' ||
      (!document.hidden && (typeof document.hasFocus !== 'function' || document.hasFocus()))
    const frame = this.gamepad.poll(focused && this.boatInputFree())
    this.gamepadFrame = frame
    const store = useGameStore.getState()
    store.setGamepadState(frame.status, frame.layout)
    if (frame.active) store.setInputDevice('gamepad')
    if (frame.helpPressed && focused) store.setControlsHelpOpen()
    if (frame.menuPressed && focused) {
      if (store.fishBookOpen) store.setFishBookOpen(false)
      else if (store.fishCatalog && !this.clock.getSnapshot().isPaused) store.setFishBookOpen(true)
    }
  }

  /** 钓鱼的手柄振动：只在用手柄玩、振动开着的时候；暂停、看图鉴时立刻停。 */
  private updateFishingRumble(snapshot: FishingSnapshot | null, running: boolean): void {
    const store = useGameStore.getState()
    const pad = this.gamepadFrame?.pad ?? null
    const wanted =
      running && store.gamepadPreferences.vibration && store.lastInputDevice === 'gamepad'
    const { effects, stop } = this.fishingHaptics.step(
      this.hapticSnapshot,
      snapshot,
      performance.now(),
    )
    this.hapticSnapshot = snapshot
    const wasAllowed = this.rumbleAllowed
    this.rumbleAllowed = wanted
    if (!pad) return
    if (wanted) playRumble(pad, effects, stop)
    else if (wasAllowed) stopRumble(pad)
  }

  /**
   * 寻宝指路（规划 1.14.0 N2）：把目标变成箭头和远近档，写进 store 给小艇浮层画；
   * 近处按档位响提示音和手柄轻震（声音在 `AudioControls`，震动在这里）。
   */
  private updateGuide(
    fishing: BoatFishing,
    pose: { x: number; z: number },
    view: { rightX: number; rightZ: number },
  ): void {
    const target = fishing.guideTarget?.() ?? null
    const arrow = target ? guideArrow(target, pose, view) : null
    const store = useGameStore.getState()
    if (!sameGuide(store.guide, arrow)) store.setGuide(arrow)
    // 火箭倒计时：秒数向上取整，每秒才变一次。
    const raw = fishing.launchStatus?.() ?? null
    const launch = raw && {
      phase: raw.phase,
      seconds: raw.seconds === null ? null : Math.ceil(raw.seconds),
    }
    const was = store.launch
    if (was?.phase !== launch?.phase || was?.seconds !== launch?.seconds) store.setLaunch(launch)
    const interval = arrow ? GUIDE_PING_SECONDS[arrow.band] : null
    const now = performance.now()
    if (
      interval !== null &&
      now - this.lastGuidePulse >= interval * 1000 &&
      store.lastInputDevice === 'gamepad' &&
      store.gamepadPreferences.vibration &&
      !this.boatFishing?.engaged &&
      !store.fishBookOpen
    ) {
      this.lastGuidePulse = now
      // 越近越强一点点：只是「热了」的暗示，不吓人。
      const pad = this.gamepadFrame?.pad ?? null
      const strength = arrow!.band === 'here' ? 0.35 : arrow!.band === 'close' ? 0.25 : 0.15
      playRumble(pad, [{ delay: 0, duration: 90, weak: strength, strong: strength * 0.5 }], false)
    }
  }

  /** 剧情控制器能动用的东西：金币、天气、格子、镜头、界面、声音。 */
  private createStoryHost(): StoryHost {
    return {
      setMetric: (metric, value) => {
        this.tutorialMissions.setMetric(metric, value)
        this.syncMissionState()
      },
      message: (text) => this.setActionMessage(text),
      grantCoins: (amount) => {
        this.parkBuildSystem.grantCoins(amount)
        this.syncFacilityRuntimeState()
      },
      lockWeather: (baseWeather, seconds, keep) => {
        if (keep && this.weatherSystem.getState().baseWeather !== baseWeather) return
        this.weatherSystem.forceWeather({ baseWeather }, seconds)
      },
      setLongNight: (on) => this.weatherSystem.setLongNight(on),
      openCells: (cells) => {
        if (this.mapGrid.openCells(cells) === 0) return
        this.sceneManager.rebuildGrid(this.mapGrid, this.theme.world.environment.groundSurfaceY)
        useGameStore
          .getState()
          .setGridInfo(this.mapGrid.cellSize, this.mapGrid.countBuildableCells())
      },
      setVisitorTaste: (taste) => this.visitorSystem.setTaste(taste),
      shoot: (shot) => {
        // 玩家正在取景或摆东西时不抢镜头。
        if (
          this.cameraController.isViewing() ||
          this.buildPreviewController.getSnapshot().activeDefinitionId ||
          this.roadDrawController.isActive() ||
          this.decorationPreviewController.getSnapshot().activeDecorationDefinitionId
        )
          return
        this.cameraController.playShot(shot)
        useGameStore.getState().setFollowTarget(null)
      },
      endShot: () => this.cameraController.endShot(),
      normalSpeed: () => this.setSpeed(1),
      publish: (view) => useGameStore.getState().setStory(view),
      sound: (id) => useGameStore.getState().playStorySound(id),
    }
  }

  storyCommand(id: string): void {
    this.themeStory?.command(id)
    this.syncMissionState()
  }

  private updateThemeStory(): void {
    if (!this.themeStory) return
    const facilities = this.parkBuildSystem.getSnapshot().facilities
    const definitions = this.theme.facilities.definitions
    const visitors = this.visitorPool.getActiveVisitors()
    const record = (metric: string, value: number) => {
      const best = this.tutorialMissions.getSnapshot().metrics?.[metric] ?? 0
      if (value > best) this.tutorialMissions.setMetric(metric, value)
    }
    // 剧情主题的引导任务用到的几个通用指标，都只记最好成绩。
    record(
      'park:roads-built',
      this.roadNetwork.getSnapshot().cells.length - this.theme.initialState.roads.length,
    )
    record(
      'park:connected-rides',
      facilities.filter(
        ({ definitionId, entranceNodeId, status }) =>
          definitions[definitionId]?.category === 'ride' &&
          Boolean(entranceNodeId) &&
          status !== 'closed',
      ).length,
    )
    record('park:happy-visitors', visitors.filter(({ happiness }) => happiness >= 85).length)
    const missions = this.tutorialMissions.getSnapshot()
    this.themeStory.tick({
      time: this.clock.getSnapshot().elapsedGameSeconds,
      dayLength: this.weatherSystem.dayLengthSeconds,
      metrics: missions.metrics ?? {},
      completedMissionIds: missions.completedMissionIds,
      stars: this.parkRating.getEarnedStars(),
      happiness: visitors.length
        ? visitors.reduce((sum, { happiness }) => sum + happiness, 0) / visitors.length
        : null,
      cleanliness: this.cleanliness,
      facilities: facilities.flatMap(({ definitionId, gridPosition, rotation }) => {
        const footprint = definitions[definitionId]?.footprint
        if (!footprint) return []
        const turned = rotation === 90 || rotation === 270
        const width = turned ? footprint.height : footprint.width
        const height = turned ? footprint.width : footprint.height
        const { x, z } = this.mapGrid.gridToWorld(gridPosition)
        const half = this.mapGrid.cellSize / 2
        return [{ x: x + (width - 1) * half, z: z + (height - 1) * half, cells: width * height }]
      }),
    })
  }

  /** 收下一样主题里的可拾取物：记任务指标（总数、这一种、种类数）、提示、记图鉴。 */
  private collectThemeFind(id: string): void {
    const interactable = this.themeInteractable
    const find = interactable?.collect(id)
    if (!interactable || !find) return
    const prefix = interactable.metricPrefix
    const foundKey = `${prefix}:found:${find.entryId}`
    const before = this.tutorialMissions.getSnapshot().metrics ?? {}
    const firstTime = !(before[foundKey]! > 0)
    // 先给提示，再推任务：任务完成的提示会盖掉它（更重要）。
    this.setActionMessage(
      firstTime
        ? `新发现！${find.emoji} ${find.name}，已收进${interactable.bookTitle}`
        : `${find.emoji} ${find.name} +1`,
    )
    this.tutorialMissions.recordMetric(`${prefix}:collected`, 1)
    this.tutorialMissions.recordMetric(foundKey, 1)
    const metrics = this.tutorialMissions.getSnapshot().metrics ?? {}
    const kinds = Object.keys(metrics).filter(
      (key) => key.startsWith(`${prefix}:found:`) && metrics[key]! > 0,
    ).length
    this.tutorialMissions.setMetric(`${prefix}:species`, kinds)
    this.syncMissionState()
    this.onThemeFind(interactable.collectionId, find.entryId)
  }

  private updateBoatFishing(realSeconds: number): void {
    const fishing = this.boatFishing
    const navigation = this.boatNavigation
    if (!fishing || !navigation || !this.boatFishingInput) return
    const keyboard = this.boatFishingInput.consume()
    const input = this.gamepadFrame
      ? mergeFishingInput(keyboard, this.gamepadFrame.fishing)
      : keyboard
    // 画面右方投到水平面：鱼「往左冲」的左右是玩家看到的左右，镜头转了也对。
    const right = this.fishingViewRight.setFromMatrixColumn(
      this.cameraController.camera.matrixWorld,
      0,
    )
    const length = Math.hypot(right.x, right.z) || 1
    if (realSeconds > 0)
      fishing.update(realSeconds, navigation.pose, input, {
        rightX: right.x / length,
        rightZ: right.z / length,
      })
    for (const record of fishing.takeCastRecords?.() ?? []) this.onFishingCast(record)
    for (const treasureId of fishing.takeDiscoveries?.() ?? []) this.onTreasureFound(treasureId)
    for (const reveal of fishing.takeBoxOpenings?.() ?? []) {
      useGameStore.getState().setBoxNote(null)
      this.onBoxOpened(reveal)
    }
    // 货轮的汽笛（到了 / 卸完货走了）：声音在 `AudioControls`。
    for (const horn of fishing.takeHorns?.() ?? []) useGameStore.getState().blowHorn(horn)
    this.updateGuide(fishing, navigation.pose, {
      rightX: right.x / length,
      rightZ: right.z / length,
    })
    const snapshot = fishing.snapshot()
    this.updateFishingRumble(snapshot, realSeconds > 0)
    const phase = snapshot
      ? snapshot.phase === 'result'
        ? `result:${snapshot.outcome}`
        : snapshot.phase
      : null
    if (phase !== this.lastFishingPhase) {
      if (phase === 'waiting') this.recordBoatMetric('cast')
      if (phase === 'result:caught') {
        this.recordBoatMetric('caught')
        useGameStore.getState().setCatchNote(null)
        if (snapshot?.phase === 'result' && snapshot.catch) this.onFishCaught(snapshot.catch)
        // 镜头正跟着小艇时，推近看钓鱼人把鱼举起来。
        if (this.boatFollowing) {
          const zoom = this.cameraController.camera.zoom
          this.catchZoom = {
            from: zoom,
            peak:
              snapshot?.phase === 'result' && snapshot.catch?.look.shape === 'shark'
                ? Math.min(zoom, 2.6)
                : Math.max(zoom, CATCH_ZOOM),
            elapsed: 0,
            set: zoom,
          }
        }
      }
      this.lastFishingPhase = phase
    }
    if (this.catchZoom && snapshot?.phase === 'result' && snapshot.outcome === 'caught')
      this.catchZoom.elapsed = Math.max(0, (snapshot.elapsed ?? 0) - realSeconds)
    this.updateCatchZoom(realSeconds)
    useGameStore.getState().setFishing(snapshot)
  }

  /**
   * 钓上鱼的镜头推近：0.6 秒推到 `CATCH_ZOOM`，停到钓鱼人举完鱼，再用 1 秒退回原来的缩放。
   * 玩家中途自己缩放了（镜头缩放不再是上一帧设的值）就立刻放手，不和玩家抢。
   */
  private updateCatchZoom(realSeconds: number): void {
    const push = this.catchZoom
    if (!push) {
      this.catchFocus = 0
      return
    }
    const camera = this.cameraController.camera
    if (Math.abs(camera.zoom - push.set) > 0.001 || !this.boatFollowing) {
      this.catchZoom = null
      this.catchFocus = 0
      return
    }
    push.elapsed += realSeconds
    const t = push.elapsed
    const envelope =
      t < 0.6
        ? smoothstep01(t / 0.6)
        : t < CATCH_HOLD_SECONDS
          ? 1
          : 1 - smoothstep01(Math.min(1, (t - CATCH_HOLD_SECONDS) / 1))
    push.set = push.from + (push.peak - push.from) * envelope
    this.catchFocus = envelope
    camera.zoom = push.set
    camera.updateProjectionMatrix()
    if (t >= CATCH_HOLD_SECONDS + 1) {
      this.catchZoom = null
      this.catchFocus = 0
    }
  }

  private recordBoatMetric(name: string): void {
    if (!this.boatNavigation) return
    this.tutorialMissions.recordMetric(`${this.boatNavigation.metricPrefix}:${name}`, 1)
    this.syncMissionState()
  }

  /** 开船时镜头跟上、拖走镜头或回到巡游时放开，并把浮层状态发给界面。 */
  private updateBoatCamera(): void {
    const navigation = this.boatNavigation
    const driving = this.boatDriving
    if (!navigation?.followCamera || !driving) return
    // 玩家主动跟随了游客或设施：那条跟随优先，小艇不抢镜头。
    const userFollow = useGameStore.getState().followTarget !== null
    const wanted = driving.wantsCameraFollow() && !userFollow
    if (wanted && !this.boatFollowing)
      this.boatFollowing = this.cameraController.startFollow(() =>
        boatFollowPosition(navigation, this.catchFocus),
      )
    else if (!wanted && this.boatFollowing) {
      if (!userFollow) this.cameraController.stopFollow()
      this.boatFollowing = false
    }
    const hud = {
      following: this.boatFollowing,
      dockPrompt: navigation.nearbyBerth?.name ?? null,
      dockedAt: navigation.dockedBerth?.name ?? null,
    }
    const key = `${hud.following}|${hud.dockPrompt}|${hud.dockedAt}`
    if (key === this.boatHudKey) return
    this.boatHudKey = key
    useGameStore.getState().setBoatHud(hud)
  }

  stopFollowing(): void {
    this.cameraController.stopFollow()
    useGameStore.getState().setFollowTarget(null)
  }

  setGridVisible(visible: boolean): void {
    this.sceneManager.setGridVisible(visible)
    useGameStore.getState().setGridVisible(visible)
  }

  findRoadPath(start: { x: number; y: number }, end: { x: number; y: number }): PathfindingResult {
    return this.roadPathfinder.findPath(start, end)
  }

  acquireVisitor(options: CreateVisitorOptions): VisitorInstance | null {
    const visitor = this.visitorPool.acquire(options)
    this.syncVisitors()
    return visitor
  }

  releaseVisitor(visitorId: string): boolean {
    const released = this.visitorPool.release(visitorId)
    if (released) this.syncVisitors()
    return released
  }

  async saveGame(): Promise<boolean> {
    if (this.disposed) return false
    if (this.savePromise) {
      this.saveAgainRequested = true
      return this.savePromise
    }
    this.savePromise = (async () => {
      let saved = false
      do {
        this.saveAgainRequested = false
        saved = (await this.persistCurrentGame()) || saved
      } while (this.saveAgainRequested && !this.disposed)
      return saved
    })()
    try {
      return await this.savePromise
    } finally {
      this.savePromise = null
    }
  }

  /** Waits for an in-flight save and then persists one final, freshly captured snapshot. */
  /** 页面切到后台时调用：海防存档落盘并立即推云端（来不及等下一次节流）。 */
  flushDefenseSave(): void {
    this.defense?.flushSave()
  }

  async flushSaveGame(): Promise<boolean> {
    if (this.disposed) return false
    this.saveAgainRequested = true
    const active = this.savePromise
    if (active) return active
    return this.saveGame()
  }

  async requestSaveGame(): Promise<void> {
    if (this.startPromise) await this.startPromise
    if (this.disposed) return
    await this.flushSaveGame()
    this.setActionMessage('游戏已保存。')
  }

  async loadGame(): Promise<boolean> {
    const save = await loadSaveForTheme(this.saveRepository, this.saveSlotId, this.theme)
    if (!save || this.disposed) return false
    this.parkBuildSystem.restore({ coins: save.resources.coins, facilities: [] })
    this.decorationBuildSystem.restore([])
    this.paradeRenderer.stop(false)
    this.paradeRenderer.clearProblems()
    this.paradeRouteCache = null
    // 剧情里长出来的地要先放开，建在上面的道路和设施才放得回去。
    this.themeStory?.restore({
      metrics: save.missions.metrics ?? {},
      stars: earnedParkStars(this.theme.id, save.progression.badgeIds ?? []),
      completedMissionIds: save.missions.completedMissionIds,
    })
    const skippedRoads = this.roadNetwork.restore(
      save.roads.length > 0
        ? save.roads
        : [{ coordinate: { ...this.theme.world.entrance }, visitorCount: 0 }],
    )
    const skippedOnLoad = [
      ...skippedRoads,
      ...this.parkBuildSystem.restore({
        coins: save.resources.coins,
        facilities: save.facilities,
      }),
      ...this.decorationBuildSystem.restore(save.decorations),
    ]
    this.completedZonePackIds.clear()
    save.completedZonePackIds.forEach((id) => this.completedZonePackIds.add(id))
    this.facilitySkinSelections.clear()
    Object.entries(save.facilitySkinSelections).forEach(([id, skinId]) =>
      this.facilitySkinSelections.set(id, skinId),
    )
    this.tutorialMissions.restore(save.missions)
    this.dailyCleanlinessPeak = save.missions.metrics?.['daily:cleanliness-peak'] ?? 0
    this.progressionSystem.restore(save.progression)
    const completedOneTime = new Set(
      this.tutorialMissions.getSnapshot().achievements?.completedIds ?? [],
    )
    for (const def of this.oneTimeTaskDefinitions) {
      if (def.reward.badgeId && completedOneTime.has(def.id)) {
        this.progressionSystem.grantBadge(def.reward.badgeId)
      }
    }
    this.publishProgression()
    useGameStore.getState().setParkRating({
      ...useGameStore.getState().parkRating,
      stars: this.parkRating.getEarnedStars(),
    })
    this.maintenanceSystem.restore(save.maintenance)
    this.parkEventSystem.restore(save.events)
    this.weatherSystem.restore(save.weather)
    this.animalPopulationSystem.restore(save.extensions.animalPopulations)
    this.explorationSiteSystem.restore(save.extensions.explorationSites)
    this.lastRoadVersionForExploration = -1
    this.refreshExplorationConnectivity()
    this.activeEventTypes.clear()
    save.events.activeEvents.forEach(({ type }) => this.activeEventTypes.add(type))
    this.refreshEventEffects()
    this.tutorialMissions.updateParkLevel(this.progressionSystem.getParkLevel())
    this.publishProgression()
    this.cleanliness = Math.min(
      Math.max(
        save.resources.cleanliness ??
          save.missions.cleanliness ??
          this.theme.initialState.cleanliness,
        0,
      ),
      100,
    )
    this.updateCleanliness(true)
    this.visitorPool.restore(this.defense ? [] : save.visitors)
    this.clock.restoreElapsedGameSeconds(save.statistics.elapsedGameSeconds)
    const storedDayIndex = save.missions.daily?.dayIndex ?? -1
    const nowDayIndex = Math.floor(
      this.clock.getSnapshot().elapsedGameSeconds / this.weatherSystem.dayLengthSeconds,
    )
    if (storedDayIndex === nowDayIndex && storedDayIndex >= 0) {
      // 同一游戏日：回填定义、沿用存档完成集（restore 已恢复 completedDaily 与 daily:* 指标）
      this.currentDayIndex = storedDayIndex
      this.tutorialMissions.restoreDailyTasks(generateDailyTasks(storedDayIndex, this.theme.id))
      this.syncMissionState()
    } else {
      // 跨日或无每日存档：生成新一天的任务（会清空完成集）
      this.currentDayIndex = -1
      this.ensureDailyTasks(this.clock.getSnapshot().elapsedGameSeconds)
    }
    this.roadRenderer.sync(this.roadNetwork.getSnapshot().cells)
    this.syncPlacedFacilities()
    this.syncPlacedDecorations()
    this.syncVisitors()
    this.publishClock()
    this.lastPersistedContentHash = await hashGameSaveContent(save)
    this.setActionMessage(
      skippedOnLoad.length > 0
        ? `自动存档已恢复，但有 ${skippedOnLoad.length} 项放不回原位：${describeSkippedRestore(skippedOnLoad)}`
        : '自动存档已恢复。',
    )
    if (skippedOnLoad.length > 0) {
      // 同时打到控制台：这条消息几秒后就被别的提示挤掉，而这是排查存档为什么变脏的
      // 唯一线索——哪个实体、在哪一格、因为什么。
      console.warn('存档恢复时跳过了以下实体', skippedOnLoad)
    }
    return true
  }

  private async persistCurrentGame(): Promise<boolean> {
    this.defense?.flushSave()
    const build = this.parkBuildSystem.getSnapshot()
    const missions = this.tutorialMissions.getSnapshot()
    const save = createGameSave({
      themeId: this.theme.id,
      themeVersion: this.theme.version,
      initialSceneVersion: this.theme.initialState.layoutVersion,
      resources: {
        coins: build.coins,
        happyStars: missions.happyStars,
        cleanliness: this.cleanliness,
      },
      facilities: build.facilities,
      roads: this.roadNetwork.getSnapshot().cells,
      missions,
      visitors: this.visitorPool.getSnapshot(),
      statistics: {
        elapsedGameSeconds: this.clock.getSnapshot().elapsedGameSeconds,
        totalVisitors: this.visitorPool.getStats().active,
        completedRides: missions.completedCarouselRides,
        totalRevenue: build.facilities.reduce((sum, facility) => sum + facility.totalRevenue, 0),
      },
      progression: this.progressionSystem.serialize(),
      events: this.parkEventSystem.getSnapshot(),
      weather: this.weatherSystem.getSnapshot(),
      maintenance: this.maintenanceSystem.getSnapshot(),
      decorations: this.decorationBuildSystem.getSnapshot(),
      facilitySkinSelections: Object.fromEntries(this.facilitySkinSelections),
      completedZonePackIds: [...this.completedZonePackIds],
      extensions: {
        animalPopulations: this.animalPopulationSystem.getSnapshot(),
        explorationSites: this.explorationSiteSystem.getSnapshot(),
      },
    })
    const contentHash = await hashGameSaveContent(save)
    if (contentHash === this.lastPersistedContentHash) return false
    await this.persistSave(save)
    await this.onSavePersisted(save)
    this.lastPersistedContentHash = contentHash
    return true
  }

  startParade(facilityId: string, reverse = false): void {
    const facility = this.parkBuildSystem.getFacility(facilityId)
    if (!facility || facility.definitionId !== 'carnival-parade-base') return
    if (this.paradeRenderer.active) {
      this.setActionMessage('请先停止当前巡游。')
      return
    }
    if (this.paradeRenderer.snapshot().remaining > 0) {
      this.setActionMessage('花车正在准备，请等待冷却结束。')
      return
    }
    const definition = this.theme.facilities.definitions[facility.definitionId]!
    const entrance = getFacilityEntranceCoordinate(facility, definition)
    const key = `${this.roadNetwork.getVersion()}:${entrance.x}:${entrance.y}:${reverse}`
    if (this.paradeRouteCache?.key !== key)
      this.paradeRouteCache = {
        key,
        result: extractParadeRoute(this.roadNetwork.getSnapshot().cells, entrance, reverse),
      }
    const route = this.paradeRouteCache.result
    if (!route.valid) {
      this.paradeRenderer.showProblems(route.cells)
      this.setActionMessage(route.message)
      return
    }
    if (this.progressionSystem.getAvailableHappyStars() < 1) {
      this.setActionMessage('快乐星不足，需要 ⭐×1 才能启动花仙子花车。')
      return
    }
    this.cancelBuilding()
    const plazas = this.parkBuildSystem
      .getSnapshot()
      .facilities.filter((f) => f.definitionId === 'carnival-celebration-plaza')
      .map((f) => ({
        id: f.id,
        entrance: getFacilityEntranceCoordinate(
          f,
          this.theme.facilities.definitions[f.definitionId]!,
        ),
      }))
    if (this.paradeRenderer.start(facilityId, route.cells, plazas)) {
      if (!this.progressionSystem.spendHappyStars(1)) {
        this.paradeRenderer.stop(false)
        this.setActionMessage('快乐星不足，需要 ⭐×1 才能启动花仙子花车。')
        this.publishParadeState()
        return
      }
      this.parkBuildSystem.setParadeReverse(facilityId, reverse)
      this.syncPlacedFacilities()
      this.publishProgression()
      this.setActionMessage(
        `${route.message} 花仙子花车开始${reverse ? '反向' : '正向'}巡游，消耗 ⭐×1；完成一圈可获得 ⭐×2。`,
      )
      this.publishParadeState()
    } else if (this.paradeRenderer.lastStartError) {
      this.setActionMessage(this.paradeRenderer.lastStartError)
    }
  }
  stopParade(): void {
    this.paradeRenderer.stop()
    this.paradeRenderer.clearProblems()
    this.publishParadeState()
    this.setActionMessage('巡游已停止，可继续编辑道路和起点门。')
  }
  private publishParadeState(): void {
    const state = this.paradeRenderer.snapshot(),
      key = JSON.stringify(state)
    if (key !== this.paradeUiKey) {
      this.paradeUiKey = key
      useGameStore.getState().setParade(state)
    }
  }
  private settleCompletedParades(): void {
    const completedRuns = this.paradeRenderer.consumeCompletedRuns()
    if (!completedRuns) return
    const reward = completedRuns * 2
    this.progressionSystem.grantHappyStars(reward)
    this.publishProgression()
    this.syncMissionState()
    this.setActionMessage(`花仙子花车完成巡游，获得 ⭐×${reward}。`)
  }

  setFacilitySkin(facilityId: string, skinId: string | null): void {
    const facility = this.parkBuildSystem.getFacility(facilityId)
    if (!facility) return
    const skin = skinId ? this.theme.content?.facilitySkins[skinId] : undefined
    if (
      skinId &&
      (!skin || skin.activation !== 'manual' || skin.baseFacilityType !== facility.definitionId)
    )
      return
    if (skinId) this.facilitySkinSelections.set(facilityId, skinId)
    else this.facilitySkinSelections.delete(facilityId)
    this.syncPlacedFacilities()
    this.setActionMessage(skin ? `已使用${skin.name}，夜间更明亮。` : '已恢复设施原版外观。')
  }

  startBuilding(definitionId: string): void {
    if (
      !this.tutorialMissions.isFreeBuildUnlocked() &&
      !this.tutorialMissions.isFacilityUnlocked(definitionId)
    ) {
      this.setActionMessage('完成当前教程任务后解锁该设施。')
      return
    }
    this.cancelBuilding()
    this.selectFacility(null)
    useGameStore.getState().setSelectedDecoration(null)
    const definition = this.theme.facilities.definitions[definitionId]
    if (!definition) {
      this.setActionMessage('找不到设施配置。')
      return
    }
    this.buildPreviewController.start(definition)
    this.setActionMessage('移动鼠标选择位置，点击公园完成建造。')
  }

  startBuildingDecoration(definitionId: string): void {
    this.cancelBuilding()
    this.selectFacility(null)
    useGameStore.getState().setSelectedDecoration(null)
    const definition = this.theme.content?.decorations[definitionId]
    if (!definition) {
      this.setActionMessage('找不到装饰配置。')
      return
    }
    this.decorationPreviewController.start(definition)
    this.setActionMessage('移动鼠标选择位置，点击公园放置装饰。')
  }

  /** @param styleId 要铺的道路样式；不传按默认的步行道。 */
  startBuildingRoad(styleId: RoadStyleId = DEFAULT_ROAD_STYLE_ID): void {
    this.cancelBuilding()
    this.selectFacility(null)
    const style = getRoadStyle(styleId)
    this.roadDrawController.start('build', style.id)
    this.cameraController.setInputEnabled(false)
    this.sceneManager.setGridVisible(true)
    useGameStore.getState().setGridVisible(true)
    this.setActionMessage(
      `在地图上按住并拖动鼠标铺设${style.label}，每格需要 ${style.costPerCell} 金币。`,
    )
  }

  startRemovingRoad(): void {
    this.cancelBuilding()
    this.selectFacility(null)
    this.roadDrawController.start('remove')
    this.cameraController.setInputEnabled(false)
    this.sceneManager.setGridVisible(true)
    useGameStore.getState().setGridVisible(true)
    this.setActionMessage('拖动选择要拆除的道路，入口道路会自动保留。')
  }

  setContinuousBuilding(enabled: boolean): void {
    this.continuousBuilding = enabled
  }

  rotateBuildPreview(direction = 1): void {
    if (this.decorationPreviewController.getSnapshot().activeDecorationDefinitionId)
      this.decorationPreviewController.rotate(direction)
    else this.buildPreviewController.rotate(direction)
  }

  cancelBuilding(): void {
    this.buildPreviewController.cancel()
    this.decorationPreviewController.cancel()
    this.roadDrawController?.cancel()
    this.setActionMessage(null)
  }

  undoLastBuild(): void {
    if (this.paradeRenderer.active) {
      this.setActionMessage('请先停止巡游，再撤销建造。')
      return
    }
    const result = this.parkBuildSystem.undoLastBuild()
    if (!result.success) {
      this.setActionMessage('当前没有可以撤销的建造。')
      return
    }

    if (useGameStore.getState().selectedFacilityId === result.value.facilityId) {
      this.selectFacility(null)
    }
    this.syncPlacedFacilities()
    this.setActionMessage(`已撤销建造，返还 ${result.value.refund} 金币。`)
  }

  selectFacility(facilityId: string | null): void {
    if (this.cameraController.isFollowing()) this.stopFollowing()
    if (facilityId) useGameStore.getState().setSelectedDecoration(null)
    this.placedFacilityRenderer.setSelected(facilityId)
    useGameStore.getState().setSelectedFacility(facilityId)
  }

  selectVisitor(visitorId: string | null): void {
    if (this.cameraController.isFollowing()) this.stopFollowing()
    this.selectFacility(null)
    this.visitorRenderer.setSelected(visitorId)
    useGameStore.getState().setSelectedVisitor(visitorId)
  }

  startMovingFacility(facilityId: string): void {
    if (this.paradeRenderer.blocksFacilityEdit(facilityId)) {
      this.setActionMessage('请先停止巡游，再移动起点门或沿线广场。')
      return
    }
    if (!isInitialFacilityActionAllowed(this.theme, facilityId, 'move')) {
      this.setActionMessage('这是主题初始引导设施，当前不能移动。')
      return
    }
    const facility = this.parkBuildSystem.getFacility(facilityId)
    if (!facility) return
    const definition = this.theme.facilities.definitions[facility.definitionId]
    if (!definition) return

    if (
      facility.status === 'repairing' ||
      facility.ridingVisitorIds.length ||
      facility.queueVisitorIds.length
    ) {
      this.setActionMessage('请等待游客离开或维修完成，再移动设施。')
      return
    }
    this.cancelBuilding()
    if (this.cameraController.isFollowing()) this.stopFollowing()
    this.hiddenMovingFacilityId = facilityId
    this.placedFacilityRenderer.setVisible(facilityId, false)
    this.buildPreviewController.start(definition, {
      movingFacilityId: facilityId,
      skinId: this.facilitySkinSelections.get(facilityId),
      rotation: facility.rotation,
    })
    this.setActionMessage('选择新位置并点击确认；取消后设施会回到原位。')
  }

  rotateFacility(facilityId: string, direction = 1): void {
    const facility = this.parkBuildSystem.getFacility(facilityId)
    if (!facility) return
    if (
      this.paradeRenderer.blocksFacilityEdit(facilityId) ||
      !isInitialFacilityActionAllowed(this.theme, facilityId, 'move') ||
      facility.status === 'repairing' ||
      facility.ridingVisitorIds.length ||
      facility.queueVisitorIds.length
    ) {
      this.setActionMessage('当前设施正在使用、维修或受保护，请稍后旋转。')
      return
    }
    const rotation = ((facility.rotation + direction * 90 + 360) % 360) as typeof facility.rotation
    const definition = this.theme.facilities.definitions[facility.definitionId]!
    if (
      this.paradeRenderer.blocksRoadEdit(
        getFacilityOccupiedCells({ gridPosition: facility.gridPosition, rotation }, definition),
      )
    ) {
      this.setActionMessage('请先停止巡游，再旋转设施。')
      return
    }
    const result = this.parkBuildSystem.move(facilityId, facility.gridPosition, rotation)
    if (!result.success) {
      this.setActionMessage(this.getBuildFailureMessage(result.reason))
      return
    }
    this.syncPlacedFacilities()
    this.setActionMessage('设施已原地旋转。')
  }

  startMovingDecoration(id: string): void {
    const item = this.decorationBuildSystem.getSnapshot().find((item) => item.id === id)
    const definition = item && this.theme.content?.decorations[item.definitionId]
    if (!item || !definition) return
    if (this.paradeRenderer.blocksRoadEdit(getFacilityOccupiedCells(item, definition))) {
      this.setActionMessage('请先停止巡游。')
      return
    }
    this.cancelBuilding()
    if (this.cameraController.isFollowing()) this.stopFollowing()
    this.movingDecorationId = id
    this.placedDecorationRenderer.setVisible(id, false)
    this.decorationPreviewController.start(definition, id, item.rotation)
  }

  rotateDecoration(id: string, direction = 1): void {
    const item = this.decorationBuildSystem.getSnapshot().find((item) => item.id === id)
    if (!item) return
    const rotation = ((item.rotation + direction * 90 + 360) % 360) as typeof item.rotation
    const definition = this.theme.content!.decorations[item.definitionId]!
    if (
      this.paradeRenderer.blocksRoadEdit(
        getFacilityOccupiedCells({ ...item, rotation }, definition),
      )
    ) {
      this.setActionMessage('请先停止巡游。')
      return
    }
    const result = this.decorationBuildSystem.move(id, item.gridPosition, rotation)
    if (!result.success) {
      this.setActionMessage('这里不能旋转装饰，已保留原状。')
      return
    }
    this.syncPlacedDecorations()
    this.setActionMessage('装饰已原地旋转。')
  }

  demolishFacility(facilityId: string): void {
    if (this.paradeRenderer.blocksFacilityEdit(facilityId)) {
      this.setActionMessage('请先停止巡游，再拆除起点门或沿线广场。')
      return
    }
    if (!isInitialFacilityActionAllowed(this.theme, facilityId, 'demolish')) {
      this.setActionMessage('这是主题初始引导设施，当前不能拆除。')
      return
    }
    if (this.hiddenMovingFacilityId === facilityId) this.cancelBuilding()

    const result = this.parkBuildSystem.demolish(facilityId)
    if (!result.success) {
      this.setActionMessage('设施已经不存在，无法拆除。')
      return
    }

    this.selectFacility(null)
    this.syncPlacedFacilities()
    this.setActionMessage(`设施已拆除，返还 ${result.value.refund} 金币。`)
  }

  repairFacility(facilityId: string): void {
    if (this.maintenanceSystem.startRepair(facilityId)) {
      this.syncPlacedFacilities()
      this.setActionMessage('维修已经开始，设施会在游戏时间推进后恢复营业。')
      return
    }
    this.setActionMessage('该设施当前不需要维修。')
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true

    this.loop.stop()
    this.cancelBuilding()
    this.boatDriving?.dispose()
    this.defenseDetach?.()
    this.themePickDetach?.()
    this.storyPickDetach?.()
    if (this.themeStory) useGameStore.getState().setStory(null)
    if (this.themeInteractable) useGameStore.getState().setThemeBook(null)
    this.defenseUnsubscribe?.()
    if (this.defense) useGameStore.getState().setDefense(null)
    this.boatFishingInput?.dispose()
    stopRumble(this.gamepadFrame?.pad ?? null)
    window.removeEventListener('keydown', this.markKeyboardInput)
    window.removeEventListener('pointerdown', this.markKeyboardInput)
    this.boatFishing?.cancel()
    // 钓到一半离开乐园：这一竿记成 cancelled，别漏掉。
    for (const record of this.boatFishing?.takeCastRecords?.() ?? []) this.onFishingCast(record)
    useGameStore.getState().setBoatHud(null)
    useGameStore.getState().setGuide(null)
    useGameStore.getState().setLaunch(null)
    if (import.meta.env.DEV)
      delete (window as unknown as Record<string, unknown>).__openFishingGrounds
    useGameStore.getState().setFishing(null)
    useGameStore.getState().setFishCatalog(null)
    this.resizeObserver.disconnect()
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown)
    this.canvas.removeEventListener('click', this.handleCanvasClick)
    this.buildPreviewController.dispose()
    this.decorationPreviewController.dispose()
    this.roadDrawController.dispose()
    this.paradeRenderer.dispose()
    this.roadRenderer.dispose()
    this.visitorRenderer.dispose()
    this.parkEntranceRenderer.dispose()
    this.animalPopulationRenderer.dispose()
    this.placedFacilityRenderer.dispose()
    this.placedDecorationRenderer.dispose()
    this.zoneGroundOverlayRenderer.dispose()
    this.cameraController.dispose()
    this.sceneManager.dispose()
    this.events.emit('game:stopped', undefined)
    this.events.clear()
  }

  private ensureDailyTasks(elapsedGameSeconds: number): void {
    const dayIndex = Math.floor(elapsedGameSeconds / this.weatherSystem.dayLengthSeconds)
    if (dayIndex === this.currentDayIndex) return
    this.currentDayIndex = dayIndex
    this.dailyCleanlinessPeak = 0
    this.tutorialMissions.startNewDay(dayIndex, generateDailyTasks(dayIndex, this.theme.id))
    this.syncMissionState()
  }

  /** 道路网络变化后才重算探索点连通性，`extensions` 为空时 isActive 恒为 false，零成本。 */
  private refreshExplorationConnectivity(): void {
    if (!this.explorationSiteSystem.isActive) return
    const roadVersion = this.roadNetwork.getVersion()
    if (roadVersion === this.lastRoadVersionForExploration) return
    this.lastRoadVersionForExploration = roadVersion
    for (const [extensionId, anchor] of this.explorationSiteAnchors) {
      const connected =
        this.roadNetwork.hasRoad(anchor) || this.roadNetwork.getNeighbors(anchor).length > 0
      this.explorationSiteSystem.setConnected(extensionId, connected)
    }
  }

  /**
   * 生态季节响应表：由已有 WeatherSystem 的四季时钟驱动（不自带时钟），供渲染层
   * 按 elementId 查询该季节下的响应强度。`extensions` 为空时返回空数组。
   */
  getEnvironmentalElementResponses() {
    return this.environmentalModifierSystem.getElementResponses(
      this.weatherSystem.getState().season,
    )
  }

  /** 玩家触发的探索点发现交互：无失败、无计时，成功时接上收集任务与快乐星奖励经济。 */
  discoverExplorationSite(extensionId: string): ExplorationDiscoverResult {
    const result = this.explorationSiteSystem.discoverNext(extensionId)
    if (result.success) {
      this.tutorialMissions.recordMetric(
        MISSION_METRICS.explorationDiscovered(extensionId, result.discoveryId),
        1,
      )
      this.syncMissionState()
    }
    return result
  }

  private fixedUpdate(deltaSeconds: number): void {
    const elapsedGameSeconds = this.clock.getSnapshot().elapsedGameSeconds
    this.weatherSystem.update(deltaSeconds, elapsedGameSeconds)
    this.ensureDailyTasks(elapsedGameSeconds)
    if (this.animalPopulationSystem.isActive) {
      this.animalPopulationSystem.update(deltaSeconds, 1, new Set(this.animalHabitats.keys()))
    }
    this.refreshExplorationConnectivity()
    const weatherState = this.weatherSystem.getState()
    this.sceneManager.update(
      elapsedGameSeconds,
      deltaSeconds,
      weatherState,
      this.weatherSystem.dayLengthSeconds,
      this.cameraController.getTarget(),
      this.cameraController.camera,
    )
    this.placedDecorationRenderer.update(elapsedGameSeconds, weatherState.daylight)
    this.animalPopulationRenderer.update(
      elapsedGameSeconds,
      weatherState.daylight,
      this.animalHabitats,
    )
    if (!this.defense) this.visitorSystem.update(deltaSeconds, elapsedGameSeconds)
    this.facilitySystem.update(deltaSeconds)
    this.maintenanceSystem.update(deltaSeconds)
    this.parkEventSystem.update(deltaSeconds)
    this.updateParkRating(deltaSeconds)
    const trashBinCount = this.parkBuildSystem
      .getSnapshot()
      .facilities.filter((facility) => facility.definitionId === 'trash-bin').length
    this.cleanliness = Math.min(100, this.cleanliness + trashBinCount * deltaSeconds * 0.35)
    this.uiPublishElapsed += deltaSeconds
    const publishUi = this.uiPublishElapsed >= 0.25
    if (publishUi) this.uiPublishElapsed %= 0.25
    if (publishUi) this.publishAnimalState()
    if (publishUi) this.updateThemeStory()
    this.updateCleanliness(publishUi)
    this.syncVisitors(publishUi)
    this.syncFacilityRuntimeState()
    this.autosaveElapsed += deltaSeconds
    if (!this.autosaveSuspended && this.autosaveElapsed >= 10) {
      this.autosaveElapsed = 0
      void this.saveGame().catch(() => this.setActionMessage('自动存档失败，将稍后重试。'))
    }
  }

  private render(realDeltaSeconds: number): void {
    // The modal keeps the last island frame behind it; only its single specimen renders.
    // This also prevents two WebGL scenes competing while the player inspects a fish.
    this.pollGamepad()
    if (useGameStore.getState().fishBookOpen) {
      this.boatDriving?.update()
      this.updateBoatFishing(0)
      return
    }
    const startedAt = performance.now()
    // 设施模型的每帧推进放在渲染阶段，不在 `fixedUpdate` 里。
    //
    // `fixedUpdate` 的步长是固定的 1/20 秒，而旋翼、螺旋桨这类高速旋转件的角度是按
    // 时间直接求值的（`tickFacilityModel` 里 `rotation = animationTime * speed`）。
    // 一秒只写 20 次角度，叶片每步要跨过 0.4~1.3 弧度，接近甚至越过叶片自身的旋转
    // 对称周期，于是螺旋桨在游戏里频闪、看着像慢转或倒转；而模型画廊是挂在 rAF 上
    // 按显示帧推进的，同一个转速常量在那边转得干净。**同一份模型在两处观感不一致，
    // 画廊作为审核工作台就失效了**，所以这里改成和画廊同源：按渲染帧推进。
    //
    // 传进去的是**游戏时间**而不是墙钟时间——暂停要停住、2x/4x 要跟着快，这是玩家对
    // 倍速的既有预期；只是采样点从 20Hz 变成显示帧率。
    //
    // 必须排在 `cameraController.update()` **之前**：相机跟随会在 update 里回调
    // `getFollowWorldPosition()` 读设施动画件的世界坐标，先更新才不会跟丢一帧。
    //
    // 副作用一条，留给性能分支：这份耗时从此计入 `renderMs` 而不是 `updateMsThisFrame`，
    // 调试 HUD 上会看到「更新」降、「渲染」升。是账目搬家，不是真的变慢。
    const { isPaused, speed } = this.clock.getSnapshot()
    const weatherState = this.weatherSystem.getState()
    this.placedFacilityRenderer.update(
      isPaused ? 0 : realDeltaSeconds * speed,
      weatherState.daylight,
      weatherState.dayFraction,
    )
    this.paradeRenderer.update(isPaused ? 0 : realDeltaSeconds * speed, weatherState.daylight)
    this.settleCompletedParades()
    this.visitorRenderer.updateParadeAudience(this.paradeRenderer.getAudienceContext())
    this.publishParadeState()
    this.defense?.frame(isPaused ? 0 : realDeltaSeconds * speed, this.cameraController.camera)
    this.boatDriving?.update()
    this.updateBoatFishing(isPaused || useGameStore.getState().fishBookOpen ? 0 : realDeltaSeconds)
    this.updateBoatCamera()
    this.cameraController.update(realDeltaSeconds)
    this.sceneManager.advanceRealtimeEffects(realDeltaSeconds)
    this.sceneManager.render(this.cameraController.camera)
    this.updateDebugState(realDeltaSeconds, performance.now() - startedAt)
  }

  private readonly resize = (): void => {
    const width = Math.max(this.canvas.clientWidth, 1)
    const height = Math.max(this.canvas.clientHeight, 1)
    const pixelRatio = Math.min(window.devicePixelRatio, 2)

    this.sceneManager.resize(width, height, pixelRatio)
    this.cameraController.resize(width, height)
    this.events.emit('game:resized', { width, height, pixelRatio })
  }

  private publishClock(): void {
    const snapshot = this.clock.getSnapshot()
    useGameStore.getState().setClock(snapshot)
    this.events.emit('clock:changed', snapshot)
  }

  private readonly handleBuildPreviewChange = (snapshot: BuildPreviewSnapshot): void => {
    const isBuilding = snapshot.activeDefinitionId !== null
    if (!isBuilding) this.setActionMessage(null)
    this.sceneManager.setGridVisible(isBuilding)
    useGameStore.getState().setGridVisible(isBuilding)
    const definition = snapshot.activeDefinitionId
      ? this.theme.facilities.definitions[snapshot.activeDefinitionId]
      : null
    const entranceConnected = Boolean(
      definition &&
      snapshot.anchor &&
      this.roadNetwork.hasRoad(
        getFacilityEntranceCoordinate(
          { gridPosition: snapshot.anchor, rotation: snapshot.rotation },
          definition,
        ),
      ),
    )
    useGameStore.getState().setBuildPreview({ ...snapshot, entranceConnected })
    // OrbitControls treats a single-finger drag as a camera pan (touches.ONE
    // = PAN), which otherwise fights the same touchmove stream a touch user
    // drags across to position the build preview.
    this.cameraController.setInputEnabled(!isBuilding)

    if (snapshot.activeDefinitionId === null && this.hiddenMovingFacilityId) {
      this.placedFacilityRenderer.setVisible(this.hiddenMovingFacilityId, true)
      this.hiddenMovingFacilityId = null
    }
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (this.roadDrawController.isActive()) return
    this.pointerDownPosition = { x: event.clientX, y: event.clientY }
  }

  private readonly handleCanvasClick = (event: MouseEvent): void => {
    if (this.roadDrawController.isActive()) return
    // 观赏模式是只读镜头：点画面不选中设施 / 游客，也不触发互动。
    if (this.cameraController.isViewing()) return
    if (this.pointerDownPosition) {
      const movedDistance = Math.hypot(
        event.clientX - this.pointerDownPosition.x,
        event.clientY - this.pointerDownPosition.y,
      )
      this.pointerDownPosition = null
      if (movedDistance > 6) return
    }

    const preview = this.buildPreviewController.getSnapshot()
    if (preview.activeDefinitionId) {
      this.confirmBuildPreview(preview)
      return
    }
    const decorationPreview = this.decorationPreviewController.getSnapshot()
    if (decorationPreview.activeDecorationDefinitionId) {
      if (!decorationPreview.isValid || !decorationPreview.anchor) {
        this.setActionMessage('这里不能放置装饰。')
        return
      }
      const cells = getFacilityOccupiedCells(
        { gridPosition: decorationPreview.anchor, rotation: decorationPreview.rotation },
        this.theme.content!.decorations[decorationPreview.activeDecorationDefinitionId]!,
      )
      if (this.paradeRenderer.blocksRoadEdit(cells)) {
        this.setActionMessage('请先停止巡游，再在车道旁放置装饰。')
        return
      }
      const movingId = this.movingDecorationId
      const movingDecoration = movingId
        ? this.decorationBuildSystem.getSnapshot().find((item) => item.id === movingId)
        : null
      if (
        movingDecoration &&
        this.paradeRenderer.blocksRoadEdit(
          getFacilityOccupiedCells(
            movingDecoration,
            this.theme.content!.decorations[movingDecoration.definitionId]!,
          ),
        )
      ) {
        this.cancelBuilding()
        this.setActionMessage('装饰所在位置已用于巡游，移动已取消。')
        return
      }
      const result = movingId
        ? this.decorationBuildSystem.move(
            movingId,
            decorationPreview.anchor,
            decorationPreview.rotation,
          )
        : this.decorationBuildSystem.place(
            decorationPreview.activeDecorationDefinitionId,
            decorationPreview.anchor,
            decorationPreview.rotation,
          )
      if (!result.success) {
        this.setActionMessage(
          result.reason === 'insufficient-funds'
            ? '金币不足，无法建造这个装饰。'
            : '这里不能放置装饰。',
        )
        return
      }
      if (!movingId)
        this.tutorialMissions.recordMetric(`decoration:built:${result.value.definitionId}`)
      if (!movingId) {
        this.tutorialMissions.recordMetric('daily:decorations-built', 1)
        this.tutorialMissions.recordMetric('achv:decorations', 1)
      }
      this.syncPlacedDecorations()
      if (movingId || !this.continuousBuilding) this.decorationPreviewController.cancel()
      else this.decorationPreviewController.refresh()
      useGameStore.getState().setSelectedDecoration(result.value.id)
      this.setActionMessage('装饰放置成功！')
      return
    }

    const facilityId = this.placedFacilityRenderer.pickFacility(
      event,
      this.cameraController.camera,
      this.canvas,
    )
    if (facilityId) {
      this.onEntitySelected()
      this.selectVisitor(null)
      this.selectFacility(facilityId)
      this.setActionMessage('已选择设施，可以移动、旋转或拆除。')
      return
    }
    const decorationId = this.placedDecorationRenderer.pick(
      event,
      this.cameraController.camera,
      this.canvas,
    )
    useGameStore.getState().setSelectedDecoration(decorationId)
    if (decorationId) {
      this.onEntitySelected()
      this.selectFacility(null)
      this.setActionMessage('已选择装饰。')
      return
    }
    const visitorId = this.visitorRenderer.pickVisitor(
      event,
      this.cameraController.camera,
      this.canvas,
    )
    this.selectVisitor(visitorId)
    if (visitorId) {
      this.onEntitySelected()
      this.setActionMessage('已查看游客详情。')
    }
  }

  private confirmBuildPreview(preview: BuildPreviewSnapshot): void {
    if (!preview.isValid || !preview.anchor || !preview.activeDefinitionId) {
      this.setActionMessage(this.getBuildFailureMessage(preview.failureReason ?? 'not-buildable'))
      return
    }

    if (preview.movingFacilityId) {
      const current = this.parkBuildSystem.getFacility(preview.movingFacilityId)
      if (
        current &&
        (current.status === 'repairing' ||
          current.ridingVisitorIds.length ||
          current.queueVisitorIds.length ||
          this.paradeRenderer.blocksFacilityEdit(current.id))
      ) {
        this.cancelBuilding()
        this.selectFacility(current.id)
        this.setActionMessage('设施已开始接待游客、维修或巡游，移动已取消。')
        return
      }
    }

    const cells = getFacilityOccupiedCells(
      { gridPosition: preview.anchor, rotation: preview.rotation },
      this.theme.facilities.definitions[preview.activeDefinitionId]!,
    )
    if (this.paradeRenderer.blocksRoadEdit(cells)) {
      this.setActionMessage('请先停止巡游，再在车道旁建造或移动设施。')
      return
    }
    const result = preview.movingFacilityId
      ? this.parkBuildSystem.move(preview.movingFacilityId, preview.anchor, preview.rotation)
      : this.parkBuildSystem.place(preview.activeDefinitionId, preview.anchor, preview.rotation)

    if (!result.success) {
      this.setActionMessage(this.getBuildFailureMessage(result.reason))
      this.buildPreviewController.refresh()
      return
    }

    this.syncPlacedFacilities()
    if (preview.movingFacilityId) {
      const movedId = preview.movingFacilityId
      this.buildPreviewController.cancel()
      this.selectFacility(movedId)
      this.setActionMessage('设施已移动到新位置。')
    } else {
      this.tutorialMissions.recordMetric('daily:facilities-built', 1)
      if (!this.continuousBuilding) {
        this.buildPreviewController.cancel()
        this.selectFacility(result.value.id)
      } else this.buildPreviewController.refresh()
      this.setActionMessage('建造成功！')
    }
  }

  private syncPlacedFacilities(): void {
    this.parkBuildSystem.refreshRoadConnections(this.roadNetwork)
    const snapshot = this.parkBuildSystem.getSnapshot()
    this.placedFacilityRenderer.sync(
      snapshot.facilities,
      Object.fromEntries(this.facilitySkinSelections),
    )
    useGameStore.getState().setParkBuildState(snapshot.coins, snapshot.facilities, snapshot.canUndo)
    this.lastFacilityProjectionKey = this.createFacilityProjectionKey(snapshot)
    this.tutorialMissions.updateFacilities(snapshot.facilities)
    this.tutorialMissions.setMetric('achv:facilities', snapshot.facilities.length)
    this.syncMissionState()
  }

  demolishDecoration(id: string): void {
    const result = this.decorationBuildSystem.demolish(id)
    if (!result.success) return
    useGameStore.getState().setSelectedDecoration(null)
    this.syncPlacedDecorations()
    this.setActionMessage(`装饰已拆除，返还 ${result.value.refund} 金币。`)
  }

  interactWithDecoration(id: string): void {
    const instance = this.decorationBuildSystem.getSnapshot().find((item) => item.id === id)
    if (!instance) return
    const definition = this.theme.content?.decorations[instance.definitionId]
    if (!definition?.interaction || definition.interaction === 'none') return
    this.setActionMessage(
      definition.interaction === 'photo'
        ? `📷 和${definition.name}合影留念！`
        : `✨ 向${definition.name}许下一个心愿！`,
    )
  }

  private syncPlacedDecorations(): void {
    const decorations = this.decorationBuildSystem.getSnapshot()
    this.placedDecorationRenderer.sync(decorations)
    this.refreshAnimalHabitats(decorations)
    const formedZones = this.computeFormedZones()
    formedZones.forEach(({ zonePackId }) => this.completedZonePackIds.add(zonePackId))
    this.applyAvailableFacilitySkins(formedZones)
    this.placedFacilityRenderer.sync(
      this.parkBuildSystem.getSnapshot().facilities,
      Object.fromEntries(this.facilitySkinSelections),
    )
    this.zoneGroundOverlayRenderer.sync(formedZones, this.theme.content?.zonePacks ?? [])
    useGameStore.getState().setDecorations(decorations)
    useGameStore
      .getState()
      .setThemeZoneState(
        [...new Set(formedZones.map(({ zonePackId }) => zonePackId))],
        [...new Set(this.facilitySkinSelections.values())],
      )
    for (const zoneId of formedZones.map(({ zonePackId }) => zonePackId))
      this.tutorialMissions.setMetric(`zone:formed:${zoneId}`, 1)
    this.tutorialMissions.setMetric('achv:zones', this.completedZonePackIds.size)
    this.syncMissionState()
  }

  private refreshAnimalHabitats(decorations = this.decorationBuildSystem.getSnapshot()): void {
    this.animalHabitats.clear()
    const definitions = this.theme.content?.decorations ?? {}
    for (const extension of this.animalExtensions) {
      if (extension.habitatDecorationId) {
        const habitat = detectEnclosedHabitats(
          this.mapGrid,
          decorations,
          definitions,
          extension.habitatDecorationId,
          extension.minimumHabitatCells ?? 1,
        )[0]
        if (habitat) {
          this.animalHabitats.set(extension.id, {
            anchor: habitat.anchor,
            movementRadius: habitat.movementRadius,
          })
        }
        continue
      }
      const anchor = this.sceneElementAnchors[extension.habitatElementId]
      if (anchor) {
        this.animalHabitats.set(extension.id, {
          anchor,
          movementRadius: extension.movementRadius,
        })
      }
    }
    this.publishAnimalState()
  }

  private getAnimalHabitatAnchors(): Record<string, GridCoordinate> {
    const anchors: Record<string, GridCoordinate> = {}
    for (const extension of this.animalExtensions) {
      const habitat = this.animalHabitats.get(extension.id)
      if (habitat) anchors[extension.habitatElementId] = habitat.anchor
    }
    return anchors
  }

  private publishAnimalState(): void {
    useGameStore.getState().setAnimalState(
      Object.fromEntries(
        this.animalExtensions.map((extension) => [
          extension.speciesId,
          this.animalHabitats.has(extension.id)
            ? this.animalPopulationSystem.getCount(extension.id)
            : 0,
        ]),
      ),
      this.animalExtensions.some(
        (extension) =>
          extension.habitatDecorationId !== undefined && this.animalHabitats.has(extension.id),
      ),
    )
  }

  private computeFormedZones(): FormedZone[] {
    const content = this.theme.content
    if (!content) return []
    const decorations = this.decorationBuildSystem.getSnapshot()
    return content.zonePacks.flatMap((zone) => detectZones(zone, decorations, content.decorations))
  }

  private applyAvailableFacilitySkins(formedZones: readonly FormedZone[]): void {
    const content = this.theme.content
    if (!content) return
    const formedIds = new Set(formedZones.map(({ zonePackId }) => zonePackId))
    const facilities = this.parkBuildSystem.getSnapshot().facilities
    for (const skin of Object.values(content.facilitySkins)) {
      if (!skin.zonePackId || !formedIds.has(skin.zonePackId)) continue
      const target = facilities.find((facility) => facility.definitionId === skin.baseFacilityType)
      if (target && !this.facilitySkinSelections.has(target.id))
        this.facilitySkinSelections.set(target.id, skin.id)
    }
  }

  private readonly handleRoadPreviewChange = (snapshot: RoadPreviewSnapshot): void => {
    useGameStore.getState().setRoadPreview(snapshot)
    if (!snapshot.active) {
      this.cameraController.setInputEnabled(true)
      const facilityBuildActive =
        this.buildPreviewController.getSnapshot().activeDefinitionId !== null
      this.sceneManager.setGridVisible(facilityBuildActive)
      useGameStore.getState().setGridVisible(facilityBuildActive)
    }
  }

  private readonly commitRoadPath = (
    path: { x: number; y: number }[],
    mode: 'build' | 'remove',
    style: RoadStyleId,
  ): void => {
    if (this.paradeRenderer.blocksRoadEdit(path)) {
      this.setActionMessage('请先停止巡游，再修改绑定车道及相邻道路。')
      return
    }
    this.paradeRenderer.clearProblems()
    if (mode === 'remove') {
      const removed = this.roadNetwork.removePath(path, [this.theme.world.entrance])
      if (removed.length === 0) {
        this.setActionMessage('选中区域没有可拆除的道路。')
        return
      }
      // 逐格按它自己的样式返还——木栈道拆了不该只按步行道返。
      const refund = this.roadNetwork.refundFor(removed)
      this.parkBuildSystem.grantCoins(refund)
      this.roadRenderer.sync(this.roadNetwork.getSnapshot().cells)
      const snapshot = this.roadNetwork.getSnapshot()
      useGameStore.getState().setRoadState(snapshot.cells.length, snapshot.version)
      this.syncPlacedFacilities()
      this.setActionMessage(`已拆除 ${removed.length} 格道路，返还 ${refund} 金币。`)
      return
    }
    const validation = this.roadNetwork.validatePath(path, style)
    if (!validation.success) {
      this.setActionMessage(this.getBuildFailureMessage(validation.reason))
      return
    }
    if (validation.added.length === 0) {
      this.setActionMessage('这段道路已经铺设完成。')
      return
    }
    if (!this.parkBuildSystem.spend(validation.cost)) {
      this.setActionMessage('金币不足，无法铺设这段道路。')
      return
    }
    const result = this.roadNetwork.addPath(path, style)
    if (!result.success) return
    this.roadRenderer.sync(this.roadNetwork.getSnapshot().cells)
    const roadSnapshot = this.roadNetwork.getSnapshot()
    useGameStore.getState().setRoadState(roadSnapshot.cells.length, roadSnapshot.version)
    this.syncPlacedFacilities()
    this.setActionMessage(
      `${getRoadStyle(style).label}铺设完成：${result.added.length} 格，花费 ${result.cost} 金币。`,
    )
  }

  private syncVisitors(publishUi = true): void {
    const activeVisitors = this.visitorPool.getActiveVisitors()
    this.visitorRenderer.sync(activeVisitors)
    if (publishUi) {
      useGameStore.getState().setVisitors(activeVisitors.map((visitor) => structuredClone(visitor)))
    }
    const selectedVisitorId = useGameStore.getState().selectedVisitorId
    if (selectedVisitorId && !activeVisitors.some((visitor) => visitor.id === selectedVisitorId)) {
      useGameStore.getState().setSelectedVisitor(null)
      this.visitorRenderer.setSelected(null)
    }
    if (useGameStore.getState().visitorCount !== activeVisitors.length) {
      useGameStore.getState().setVisitorCount(activeVisitors.length)
    }
  }

  private syncFacilityRuntimeState(): void {
    const snapshot = this.parkBuildSystem.getSnapshot()
    const key = this.createFacilityProjectionKey(snapshot)
    if (key === this.lastFacilityProjectionKey) return
    this.lastFacilityProjectionKey = key
    // The projection key covers status, so this fires on every ride phase
    // change — which is what tells the renderer to start and stop its ride
    // animations. `sync()` alone can't: it only runs on build/demolish/move.
    this.placedFacilityRenderer.refreshRuntimeState(snapshot.facilities)
    useGameStore.getState().setParkBuildState(snapshot.coins, snapshot.facilities, snapshot.canUndo)
  }

  private createFacilityProjectionKey(
    snapshot: ReturnType<ParkBuildSystem['getSnapshot']>,
  ): string {
    return `${snapshot.coins}|${snapshot.canUndo}|${snapshot.facilities
      .map(
        (facility) =>
          `${facility.id}:${facility.status}:${facility.queueVisitorIds.join(',')}:${facility.ridingVisitorIds.join(',')}:${facility.totalRevenue}`,
      )
      .join('|')}`
  }

  private syncMissionState(): void {
    const missions = this.tutorialMissions.getSnapshot()
    this.parkBuildSystem.setFreeBuildEnabled(missions.freeBuildUnlocked)
    useGameStore.getState().setMissions(missions)
  }

  private updateCleanliness(forcePublish = false): void {
    this.cleanliness = Math.min(Math.max(this.cleanliness, 0), 100)
    if (this.cleanliness > this.dailyCleanlinessPeak) {
      this.dailyCleanlinessPeak = this.cleanliness
      this.tutorialMissions.setMetric('daily:cleanliness-peak', this.dailyCleanlinessPeak)
    }
    if (!forcePublish && Math.abs(this.cleanliness - this.lastPublishedCleanliness) < 0.1) return
    this.lastPublishedCleanliness = this.cleanliness
    this.tutorialMissions.updateCleanliness(this.cleanliness)
    useGameStore.getState().setCleanliness(this.cleanliness)
    this.syncMissionState()
  }

  /**
   * 乐园星级认证：定时采满意度样本并评分，新达成的星级结算成奖励。
   * 读取现场数据放在闭包里，评分间隔没到时不会遍历游客。
   */
  private updateParkRating(deltaSeconds: number): void {
    const update = this.parkRating.update(deltaSeconds, () => ({
      visitorHappiness: this.visitorPool.getActiveVisitors().map((visitor) => visitor.happiness),
      facilityTypeCount: new Set(
        this.parkBuildSystem.getSnapshot().facilities.map((facility) => facility.definitionId),
      ).size,
      zonesFormed: this.completedZonePackIds.size,
      zonesTotal: this.theme.content?.zonePacks.length ?? 0,
    }))
    if (!update) return
    useGameStore.getState().setParkRating(update.view)
    if (update.newlyEarned.length > 0) {
      this.publishProgression()
      const stars = update.newlyEarned[update.newlyEarned.length - 1]!
      this.setActionMessage(`🌟 乐园升到 ${stars} 星！获得 ⭐ 奖励和星级徽章`)
    }
  }

  private publishProgression(): void {
    const progression = this.progressionSystem.getSnapshot()
    useGameStore
      .getState()
      .setProgression(
        progression.parkLevel,
        progression.experience,
        this.progressionSystem.getAvailableHappyStars(),
      )
    useGameStore.getState().setBadges(progression.badgeIds ?? [])
  }

  private refreshEventEffects(): void {
    let visitorTargetBonus = 0
    let walkingSpeedMultiplier = 1
    const labels: string[] = []
    for (const eventType of this.activeEventTypes) {
      const definition = this.theme.events[eventType as keyof typeof this.theme.events]
      if (!definition) continue
      visitorTargetBonus += definition.effects.visitorTargetBonus ?? 0
      walkingSpeedMultiplier *= definition.effects.walkingSpeedMultiplier ?? 1
      labels.push(`${definition.name}：${definition.activeLabel}`)
    }
    this.visitorSystem.setEventModifiers(visitorTargetBonus, walkingSpeedMultiplier)
    useGameStore.getState().setActiveEventLabel(labels.join(' · ') || null)
    this.syncMissionState()
  }

  private setActionMessage(message: string | null): void {
    useGameStore.getState().setActionMessage(message)
  }

  private getBuildFailureMessage(reason: BuildFailureReason): string {
    const messages: Record<BuildFailureReason, string> = {
      'out-of-bounds': '设施超出了地图边界。',
      'not-buildable': '这里不是可建造区域。',
      'needs-waterfront': '水上设施要贴着海岸建：码头要能越过沙滩伸进开阔水面。',
      occupied: '这里已经有其他设施。',
      'insufficient-funds': '金币不足，无法建造这个设施。',
      'facility-not-found': '设施已经不存在。',
      'definition-not-found': '找不到设施配置。',
    }
    return messages[reason]
  }

  private updateDebugState(realDeltaSeconds: number, renderMs: number): void {
    this.elapsedSinceDebugUpdate += realDeltaSeconds
    this.frameCountSinceDebugUpdate += 1
    this.frameMsSamples.push(realDeltaSeconds * 1_000)
    this.updateMsInWindow += this.updateMsThisFrame
    this.renderMsInWindow += renderMs
    this.updateMsThisFrame = 0

    if (this.elapsedSinceDebugUpdate < 0.5) return

    const position = this.cameraController.getPosition()
    const frames = this.frameCountSinceDebugUpdate
    // `getRenderStats()` 读的是刚画完那一帧的 `renderer.info`（每帧自动清零），所以
    // 这里拿到的是窗口末帧的快照，不是窗口平均——draw call 帧间几乎不变，快照够用，
    // 而且比累加再平均更容易和浏览器 profiler 对上。
    const renderStats = this.sceneManager.getRenderStats()
    useGameStore.getState().setDebug({
      fps: Math.round(frames / this.elapsedSinceDebugUpdate),
      frameMsP95: percentile(this.frameMsSamples, 0.95),
      frameMsMax: percentile(this.frameMsSamples, 1),
      updateMs: this.updateMsInWindow / frames,
      renderMs: this.renderMsInWindow / frames,
      drawCalls: renderStats.drawCalls,
      triangles: renderStats.triangles,
      geometries: renderStats.geometries,
      textures: renderStats.textures,
      camera: { x: position.x, y: position.y, z: position.z },
    })
    this.frameMsSamples.length = 0
    this.updateMsInWindow = 0
    this.renderMsInWindow = 0
    useGameStore.getState().setClock(this.clock.getSnapshot())
    const dayCycle = this.weatherSystem.getState()
    useGameStore.getState().setDayCycle({
      dayFraction: dayCycle.dayFraction,
      clockDayFraction: dayCycle.clockDayFraction,
      pinnedTimeOfDay: dayCycle.pinnedTimeOfDay,
    })
    this.elapsedSinceDebugUpdate = 0
    this.frameCountSinceDebugUpdate = 0
  }
}
import { bindBoatDriving, type BoatDrivingBinding } from '../themes/shared/bindBoatDriving'
import { getBoatNavigation, type BoatNavigation } from '../themes/shared/boatNavigation'
import {
  getDefense,
  type DefenseCommand,
  type DefenseController,
} from '../themes/cliffFortress/defense/defenseController'
import type { DefenseCloudPort } from '../themes/cliffFortress/defense/defenseCloud'
import { bindDefensePicking } from '../themes/cliffFortress/defense/bindDefensePicking'
import {
  bindThemePicking,
  getThemeInteractable,
  type ThemeInteractable,
} from '../themes/shared/themeInteractable'
import {
  CATCH_PRESENTATION,
  getBoatFishing,
  type BoatFishing,
  type FishingCastRecord,
  type BoxReveal,
  type FishingCatch,
  type FishingSnapshot,
} from '../themes/shared/boatFishing'
import { bindBoatFishing, type BoatFishingBinding } from '../themes/shared/bindBoatFishing'
import { GUIDE_PING_SECONDS, guideArrow, sameGuide } from '../themes/shared/guideArrow'
import {
  createGamepadInput,
  mergeFishingInput,
  type GamepadFrame,
} from '../themes/shared/bindGamepad'
import { createFishingHaptics, playRumble, stopRumble } from '../themes/shared/fishingHaptics'
import { Vector3 } from 'three'

const BOAT_FOLLOW_ZOOM = 2
/** 钓上鱼时推近到这一档，停留到钓鱼人举完鱼（与 `fishingVisuals.ts` 的跃出 + 举鱼时长一致）。 */
const CATCH_ZOOM = 3.4
const CATCH_HOLD_SECONDS = CATCH_PRESENTATION.duration
/** 0～1 的 smoothstep。 */
function smoothstep01(x: number): number {
  return x * x * (3 - 2 * x)
}
/** 钓鱼人坐在船心身后约 1.1、脸高约 0.9：`focus` 为 1 时镜头正对着人，举鱼的脸和手才在画面中央。 */
const ANGLER_BEHIND = 1.1
const ANGLER_FACE_HEIGHT = 0.9
function boatFollowPosition(navigation: BoatNavigation, focus = 0): Vector3 {
  const { x, z, heading } = navigation.pose
  return new Vector3(
    x - Math.sin(heading) * ANGLER_BEHIND * focus,
    ANGLER_FACE_HEIGHT * focus,
    z - Math.cos(heading) * ANGLER_BEHIND * focus,
  )
}
import { getThemeStory, type StoryHost, type ThemeStory } from '../themes/shared/themeStory'
import { earnedParkStars } from '../domain/progression/ParkRating'
