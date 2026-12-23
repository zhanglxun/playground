import type { DefenseView } from '../themes/cliffFortress/defense/defenseController'
import type { ThemeStoryView } from '../themes/shared/themeStory'
import type { GuideArrow } from '../themes/shared/guideArrow'
import type { LaunchStatus } from '../themes/shared/boatFishing'
import type { ParadeSnapshot } from '../rendering/parade/ParadeRenderer'
import type { TimeOfDayLabel } from '../domain/weather/dayCycle'
import { create } from 'zustand'

import type { ClockSnapshot, GameSpeed } from '../game/GameClock'
import type { BuildPreviewSnapshot } from '../input/BuildPreviewController'
import type { FacilityInstance } from '../domain/facilities/Facility'
import type { RoadPreviewSnapshot } from '../input/RoadDrawController'
import { DEFAULT_ROAD_STYLE_ID, type RoadStyleId } from '../domain/world/RoadStyle'
import type { TutorialMissionSnapshot } from '../domain/missions/TutorialMissionSystem'
import type { VisitorInstance } from '../domain/visitors/Visitor'
import type { DecorationInstance } from '../domain/decorations/Decoration'
import type { DecorationPreviewSnapshot } from '../input/DecorationPreviewController'
import { PARK_RATING_THRESHOLDS } from '../domain/progression/ParkRating'
import type { ParkRatingView } from '../systems/progression/ParkRatingSystem'
import type { FishCatalog, FishingSnapshot, FreighterHorn } from '../themes/shared/boatFishing'
import type { ThemeBookEntry, ThemeBookGroup } from '../themes/shared/themeInteractable'
import type {
  GamepadLayout,
  GamepadLayoutPreference,
  GamepadStatus,
} from '../themes/shared/bindGamepad'

/** 手柄设置（规划 1.13.0 T9）：存在本机，换设备不跟着走。 */
export interface GamepadPreferences {
  vibration: boolean
  layout: GamepadLayoutPreference
}

const GAMEPAD_PREFERENCES_KEY = 'gamepad-preferences:v1'
const DEFAULT_GAMEPAD_PREFERENCES: GamepadPreferences = { vibration: true, layout: 'auto' }

function loadGamepadPreferences(): GamepadPreferences {
  try {
    const raw = globalThis.localStorage?.getItem(GAMEPAD_PREFERENCES_KEY)
    const parsed = raw ? (JSON.parse(raw) as Partial<GamepadPreferences>) : {}
    return {
      vibration: typeof parsed.vibration === 'boolean' ? parsed.vibration : true,
      layout: ['auto', 'xbox', 'nintendo'].includes(parsed.layout as string)
        ? (parsed.layout as GamepadLayoutPreference)
        : 'auto',
    }
  } catch {
    return DEFAULT_GAMEPAD_PREFERENCES
  }
}

function saveGamepadPreferences(preferences: GamepadPreferences): void {
  try {
    globalThis.localStorage?.setItem(GAMEPAD_PREFERENCES_KEY, JSON.stringify(preferences))
  } catch {
    // 存不下也没关系：这次会话里照样生效。
  }
}

export interface CatchNote {
  isNew: boolean
  isRecord: boolean
  /** 这种鱼累计钓到几条（含这一条）。 */
  catchCount: number
  /** 破纪录之前的最大尺寸（cm）：卡片上写「比上次的 x cm 还大」。 */
  previousBestCm?: number
  /** 这条是异色版，而且图鉴里第一次有这种鱼的异色（内容扩充 1）。 */
  shinyNew?: boolean
  /** 小收藏这一页集齐了几件 / 一共几件（内容扩充 3）；不是小收藏时不给。 */
  keepsakes?: readonly [got: number, total: number]
}

/** 刚开的这只盲盒记进图鉴的结果（规划 1.15.0）：卡片标「新玩具！」「第 N 个」和总进度。 */
export interface BoxNote {
  id: string
  isNew: boolean
  /** 这件累计开到几次（含这一次）：卡片上的 `×N`。 */
  count: number
  /** 玩具集齐了几件 / 一共几件（彩蛋不算）。 */
  toys: readonly [got: number, total: number]
}

/** 小艇浮层：「回到小艇」按钮，以及靠近/停靠泊位时的提示。 */
export interface BoatHudState {
  following: boolean
  /** 慢速驶近的泊位名：显示「Enter · 停靠」。 */
  dockPrompt: string | null
  /** 正停靠在哪个泊位。 */
  dockedAt: string | null
}

interface DebugSnapshot {
  camera: { x: number; y: number; z: number }
  fps: number
  /** 采样窗口内 95 分位的帧时间（毫秒）。平均 FPS 会把偶发长帧抹平，这个不会。 */
  frameMsP95: number
  /** 窗口内最糟的一帧（毫秒）。它和 p95 拉开差距就说明有卡顿而非整体偏慢。 */
  frameMsMax: number
  /** 每帧 CPU 模拟耗时均值（毫秒），即 `fixedUpdate` 的累计。 */
  updateMs: number
  /** 每帧渲染提交耗时均值（毫秒）。与 `updateMs` 拆开才能判断瓶颈在 CPU 还是 GPU。 */
  renderMs: number
  /** 最近一帧的真实 draw call 数，来自 `renderer.info`。 */
  drawCalls: number
  /** 最近一帧实际绘制的三角面数（已含视锥剔除）。 */
  triangles: number
  /** 当前驻留的几何体数。切主题或拆设施后不回落 = `dispose()` 漏了。 */
  geometries: number
  /** 当前驻留的纹理数。同上，是资源泄漏探针。 */
  textures: number
}

/** 0~1 的园区一天进度，驱动 HUD 时钟。0 与 1 都是午夜。 */

interface GameUiState extends ClockSnapshot, DebugSnapshot, BuildPreviewSnapshot {
  coins: number
  badges: string[]
  /** 乐园星级认证快照。`stars` 是已达成的永久星级。 */
  parkRating: ParkRatingView
  facilities: FacilityInstance[]
  decorations: DecorationInstance[]
  formedZonePackIds: string[]
  activeFacilitySkinIds: string[]
  animalPopulations: Record<string, number>
  paddockReady: boolean
  activeDecorationDefinitionId: string | null
  movingDecorationId: string | null
  decorationAnchor: DecorationPreviewSnapshot['anchor']
  decorationIsValid: DecorationPreviewSnapshot['isValid']
  decorationFailureReason: DecorationPreviewSnapshot['failureReason']
  decorationRotation: DecorationPreviewSnapshot['rotation']
  selectedDecorationId: string | null
  canUndoBuild: boolean
  selectedFacilityId: string | null
  actionMessage: string | null
  buildableCellCount: number
  gridCellSize: number
  isGridVisible: boolean
  roadModeActive: boolean
  roadDrawing: boolean
  roadPreviewCost: number
  roadPreviewValid: boolean | null
  /**
   * 当前铺路模式选中的样式。**只在 `roadModeActive` 为真时有意义**——退出铺路模式
   * 后它保留最后一次的选择，好让建造菜单在重新进入时高亮回同一张卡片。
   */
  roadStyleId: RoadStyleId
  roadCellCount: number
  roadGraphVersion: number
  visitorCount: number
  visitors: VisitorInstance[]
  selectedVisitorId: string | null
  cleanliness: number
  parkLevel: number
  experience: number
  availableHappyStars: number
  activeEventLabel: string | null
  missions: TutorialMissionSnapshot
  incomeFeedback: { id: number; amount: number; visitorCount: number } | null
  followTarget: { type: 'facility' | 'visitor'; id: string } | null
  /** 可驾驶小艇的浮层状态；只有开了镜头跟船的主题（珊瑚群岛）才非空。 */
  boatHud: BoatHudState | null
  /** 海防塔防（崖岛要塞）的界面视图；其他主题为 null。 */
  defense: DefenseView | null
  /** 寻宝指路：现在该去哪儿（规划 1.14.0 N2）；没有目标为 null。 */
  guide: GuideArrow | null
  /** 火箭发射台的现状（目标卡片上的倒计时）。 */
  launch: LaunchStatus | null
  /** 钓鱼面板；只有带钓鱼玩法的主题（珊瑚群岛）在钓点附近时才非空。 */
  fishing: FishingSnapshot | null
  /** 刚钓到的这条记进图鉴的结果：渔获卡片据此标「新物种」「尺寸纪录」。 */
  catchNote: CatchNote | null
  /** 刚开的盲盒记进图鉴的结果（规划 1.15.0）。 */
  boxNote: BoxNote | null
  /** 货轮的汽笛：每响一次 `id` 加一（声音在 `AudioControls` 里按它响）。 */
  horn: { id: number; kind: FreighterHorn } | null
  /** 主题剧情线（鲸屿）此刻要界面显示什么；没有剧情的主题为 null。 */
  story: ThemeStoryView | null
  /** 剧情里的一次性声音：每响一次 `id` 加一（在 `AudioControls` 里按名字播放）。 */
  storySound: { id: number; name: string } | null
  /** 图鉴目录；只有带钓鱼玩法的主题才非空（图鉴入口也只在那时出现）。 */
  fishCatalog: FishCatalog | null
  fishBookOpen: boolean
  /** 主题自己的图鉴（潮汐滩涂的赶海图鉴）；只有带可拾取物的主题才非空。 */
  themeBook: {
    title: string
    collectionId: string
    entries: readonly ThemeBookEntry[]
    groups?: readonly ThemeBookGroup[]
    eyebrow?: string
    hint?: string
  } | null
  themeBookOpen: boolean
  /** 操作说明（键位表）开着没有：不暂停游戏，边看边试。 */
  controlsHelpOpen: boolean
  /** 最近一次用的是键盘鼠标还是手柄：界面上的按键提示跟着切换。 */
  lastInputDevice: 'keyboard' | 'gamepad'
  /** 手柄：没连、可用、连了但不认识（非标准映射，要切到 Xbox 模式）。 */
  gamepadStatus: GamepadStatus
  /** 正在用的手柄实际按哪种布局（自动识别或手动指定之后）。 */
  gamepadLayout: GamepadLayout
  gamepadPreferences: GamepadPreferences
  fishBookSelection: string | null
  dayFraction: number
  /** 真实时钟进度，不受钉选影响 —— 顶部只读时间读数走它。 */
  clockDayFraction: number
  /** 玩家钉住的时段，null 表示昼夜跟随时钟。 */
  pinnedTimeOfDay: TimeOfDayLabel | null
  setClock: (snapshot: ClockSnapshot) => void
  setDayFraction: (dayFraction: number) => void
  setDayCycle: (value: {
    dayFraction: number
    clockDayFraction: number
    pinnedTimeOfDay: TimeOfDayLabel | null
  }) => void
  setBuildPreview: (snapshot: BuildPreviewSnapshot) => void
  setParkBuildState: (coins: number, facilities: FacilityInstance[], canUndoBuild: boolean) => void
  setSelectedFacility: (facilityId: string | null) => void
  setDecorations: (decorations: DecorationInstance[]) => void
  setThemeZoneState: (formedZonePackIds: string[], activeFacilitySkinIds: string[]) => void
  setAnimalState: (animalPopulations: Record<string, number>, paddockReady: boolean) => void
  setDecorationPreview: (snapshot: DecorationPreviewSnapshot) => void
  setSelectedDecoration: (decorationId: string | null) => void
  setActionMessage: (message: string | null) => void
  setDebug: (snapshot: DebugSnapshot) => void
  setGridInfo: (cellSize: number, buildableCellCount: number) => void
  setGridVisible: (visible: boolean) => void
  setRoadPreview: (snapshot: RoadPreviewSnapshot) => void
  setRoadState: (cellCount: number, graphVersion: number) => void
  setVisitorCount: (count: number) => void
  setVisitors: (visitors: VisitorInstance[]) => void
  setSelectedVisitor: (visitorId: string | null) => void
  setCleanliness: (cleanliness: number) => void
  setProgression: (parkLevel: number, experience: number, availableHappyStars: number) => void
  setActiveEventLabel: (label: string | null) => void
  setMissions: (snapshot: TutorialMissionSnapshot) => void
  showIncomeFeedback: (amount: number, visitorCount: number) => void
  setSpeed: (speed: GameSpeed) => void
  setFollowTarget: (target: { type: 'facility' | 'visitor'; id: string } | null) => void
  setBoatHud: (boatHud: BoatHudState | null) => void
  setDefense: (defense: DefenseView | null) => void
  setGuide: (guide: GuideArrow | null) => void
  setLaunch: (launch: LaunchStatus | null) => void
  setFishing: (fishing: FishingSnapshot | null) => void
  setCatchNote: (catchNote: CatchNote | null) => void
  setBoxNote: (boxNote: BoxNote | null) => void
  blowHorn: (kind: FreighterHorn) => void
  setFishCatalog: (fishCatalog: FishCatalog | null) => void
  setFishBookOpen: (fishBookOpen: boolean, speciesId?: string) => void
  setStory: (story: ThemeStoryView | null) => void
  playStorySound: (name: string) => void
  setThemeBook: (themeBook: GameUiState['themeBook']) => void
  setThemeBookOpen: (open: boolean) => void
  setInputDevice: (device: 'keyboard' | 'gamepad') => void
  /** 不传参数就是开 / 关切换。 */
  setControlsHelpOpen: (open?: boolean) => void
  setGamepadState: (status: GamepadStatus, layout: GamepadLayout) => void
  setGamepadPreferences: (preferences: Partial<GamepadPreferences>) => void
  parade: ParadeSnapshot
  setParade: (parade: ParadeSnapshot) => void
  setBadges: (badges: string[]) => void
  setParkRating: (parkRating: ParkRatingView) => void
}

export const useGameStore = create<GameUiState>((set) => ({
  parade: { gateId: null, status: 'idle', progress: 0, remaining: 0 },
  setParade: (parade) => set({ parade }),
  elapsedGameSeconds: 0,
  isPaused: false,
  speed: 1,
  fps: 0,
  frameMsP95: 0,
  frameMsMax: 0,
  updateMs: 0,
  renderMs: 0,
  drawCalls: 0,
  triangles: 0,
  geometries: 0,
  textures: 0,
  camera: { x: 0, y: 0, z: 0 },
  buildableCellCount: 0,
  gridCellSize: 0,
  isGridVisible: false,
  roadModeActive: false,
  roadDrawing: false,
  roadPreviewCost: 0,
  roadPreviewValid: null,
  roadStyleId: DEFAULT_ROAD_STYLE_ID,
  roadCellCount: 0,
  roadGraphVersion: 0,
  visitorCount: 0,
  visitors: [],
  selectedVisitorId: null,
  cleanliness: 75,
  parkLevel: 1,
  experience: 0,
  availableHappyStars: 0,
  activeEventLabel: null,
  missions: {
    currentMission: null,
    completedMissionIds: [],
    happyStars: 0,
    unlockedFacilityIds: ['carousel'],
    completedCarouselRides: 0,
    completedRests: 0,
    completedIceCreamSales: 0,
    cleanliness: 75,
    completedFerrisWheelRides: 0,
    completedCoasterRides: 0,
    experiencedEventCount: 0,
    completedRepairs: 0,
    parkLevel: 1,
    freeBuildUnlocked: false,
  },
  incomeFeedback: null,
  followTarget: null,
  boatHud: null,
  defense: null,
  guide: null,
  launch: null,
  fishing: null,
  catchNote: null,
  boxNote: null,
  horn: null,
  fishCatalog: null,
  fishBookOpen: false,
  story: null,
  storySound: null,
  themeBook: null,
  themeBookOpen: false,
  lastInputDevice: 'keyboard',
  controlsHelpOpen: false,
  gamepadStatus: 'none',
  gamepadLayout: 'xbox',
  gamepadPreferences: loadGamepadPreferences(),
  fishBookSelection: null,
  activeDefinitionId: null,
  anchor: null,
  hoveredCell: null,
  isValid: null,
  failureReason: null,
  rotation: 0,
  movingFacilityId: null,
  coins: 500,
  badges: [],
  parkRating: {
    stars: 0,
    score: 0,
    parts: { variety: 0, zones: 0, happiness: 0 },
    nextStarScore: PARK_RATING_THRESHOLDS[0]!,
  },
  facilities: [],
  decorations: [],
  formedZonePackIds: [],
  activeFacilitySkinIds: [],
  animalPopulations: {},
  paddockReady: false,
  activeDecorationDefinitionId: null,
  movingDecorationId: null,
  decorationAnchor: null,
  decorationIsValid: null,
  decorationFailureReason: null,
  decorationRotation: 0,
  selectedDecorationId: null,
  canUndoBuild: false,
  selectedFacilityId: null,
  actionMessage: null,
  dayFraction: 0,
  clockDayFraction: 0,
  pinnedTimeOfDay: null,
  setClock: (snapshot) => set(snapshot),
  setDayFraction: (dayFraction) => set({ dayFraction }),
  setDayCycle: (value) => set(value),
  setBuildPreview: (snapshot) => set(snapshot),
  setParkBuildState: (coins, facilities, canUndoBuild) => set({ coins, facilities, canUndoBuild }),
  setSelectedFacility: (selectedFacilityId) => set({ selectedFacilityId }),
  setDecorations: (decorations) => set({ decorations }),
  setThemeZoneState: (formedZonePackIds, activeFacilitySkinIds) =>
    set({ formedZonePackIds, activeFacilitySkinIds }),
  setAnimalState: (animalPopulations, paddockReady) => set({ animalPopulations, paddockReady }),
  setDecorationPreview: (snapshot) =>
    set({
      activeDecorationDefinitionId: snapshot.activeDecorationDefinitionId,
      movingDecorationId: snapshot.movingDecorationId,
      decorationAnchor: snapshot.anchor,
      decorationIsValid: snapshot.isValid,
      decorationFailureReason: snapshot.failureReason,
      decorationRotation: snapshot.rotation,
    }),
  setSelectedDecoration: (selectedDecorationId) => set({ selectedDecorationId }),
  setActionMessage: (actionMessage) => set({ actionMessage }),
  setDebug: (snapshot) => set(snapshot),
  setGridInfo: (gridCellSize, buildableCellCount) => set({ gridCellSize, buildableCellCount }),
  setGridVisible: (isGridVisible) => set({ isGridVisible }),
  setRoadPreview: (snapshot) =>
    set({
      roadModeActive: snapshot.active,
      roadDrawing: snapshot.drawing,
      roadPreviewCost: snapshot.cost,
      roadPreviewValid: snapshot.isValid,
      roadStyleId: snapshot.style,
    }),
  setRoadState: (roadCellCount, roadGraphVersion) => set({ roadCellCount, roadGraphVersion }),
  setVisitorCount: (visitorCount) => set({ visitorCount }),
  setVisitors: (visitors) => set({ visitors }),
  setSelectedVisitor: (selectedVisitorId) => set({ selectedVisitorId }),
  setCleanliness: (cleanliness) => set({ cleanliness }),
  setProgression: (parkLevel, experience, availableHappyStars) =>
    set({ parkLevel, experience, availableHappyStars }),
  setActiveEventLabel: (activeEventLabel) => set({ activeEventLabel }),
  setMissions: (missions) => set({ missions }),
  showIncomeFeedback: (amount, visitorCount) =>
    set((state) => ({
      incomeFeedback: { id: (state.incomeFeedback?.id ?? 0) + 1, amount, visitorCount },
    })),
  setSpeed: (speed) => set({ speed }),
  setFollowTarget: (followTarget) => set({ followTarget }),
  setBoatHud: (boatHud) => set({ boatHud }),
  setDefense: (defense) => set({ defense }),
  setGuide: (guide) => set({ guide }),
  setLaunch: (launch) => set({ launch }),
  // 抛竿与收线时快照每帧都在变；空闲时是 null，不触发重渲染。
  setFishing: (fishing) =>
    set((state) => (state.fishing === null && fishing === null ? state : { fishing })),
  setCatchNote: (catchNote) => set({ catchNote }),
  setBoxNote: (boxNote) => set({ boxNote }),
  blowHorn: (kind) => set((state) => ({ horn: { id: (state.horn?.id ?? 0) + 1, kind } })),
  setFishCatalog: (fishCatalog) =>
    set(
      fishCatalog
        ? { fishCatalog }
        : { fishCatalog: null, fishBookOpen: false, fishBookSelection: null },
    ),
  setFishBookOpen: (fishBookOpen, speciesId) =>
    set({ fishBookOpen, fishBookSelection: speciesId ?? null }),
  setStory: (story) => set({ story }),
  playStorySound: (name) =>
    set((state) => ({ storySound: { id: (state.storySound?.id ?? 0) + 1, name } })),
  setThemeBook: (themeBook) =>
    set(themeBook ? { themeBook } : { themeBook: null, themeBookOpen: false }),
  setThemeBookOpen: (themeBookOpen) => set({ themeBookOpen }),
  setControlsHelpOpen: (open) =>
    set((state) => ({ controlsHelpOpen: open ?? !state.controlsHelpOpen })),
  setInputDevice: (lastInputDevice) =>
    set((state) => (state.lastInputDevice === lastInputDevice ? state : { lastInputDevice })),
  setGamepadState: (gamepadStatus, gamepadLayout) =>
    set((state) =>
      state.gamepadStatus === gamepadStatus && state.gamepadLayout === gamepadLayout
        ? state
        : { gamepadStatus, gamepadLayout },
    ),
  setGamepadPreferences: (patch) =>
    set((state) => {
      const gamepadPreferences = { ...state.gamepadPreferences, ...patch }
      saveGamepadPreferences(gamepadPreferences)
      return { gamepadPreferences }
    }),
  setBadges: (badges) => set({ badges }),
  setParkRating: (parkRating) => set({ parkRating }),
}))
