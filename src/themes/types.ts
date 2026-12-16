import type { FerryLink } from '../domain/world/RoadNetwork'
import type * as THREE from 'three'

import type { FacilityRotation } from '../domain/facilities/Facility'
import type { MissionDefinition } from '../domain/missions/TutorialMissionSystem'
import type { ParkEventDefinition, ParkEventType } from '../domain/events/ParkEvent'
import type { GridCoordinate, MapGridConfig } from '../domain/world/MapGrid'
import type { ThemeFacilityCatalog } from './createThemeFacilityCatalog'
import type { GameSave } from '../save/GameSave'
import type { DecorationDefinition, DecorationInstance } from '../domain/decorations/Decoration'
import type { WeatherPalette } from '../domain/weather/Weather'
import type { ThemeExtensionDefinition } from '../domain/extensions/ThemeExtensionTypes'
import type { TerraceLevel, TerraceRegion } from './shared/terraceTerrain'

export type ThemeId = string

export interface ThemeBranding {
  cityName: string
  gameTitle: string
  sceneAriaLabel: string
  tutorialCompleteMessage: string
}

export interface WorldEnvironmentDefinition {
  groundSurfaceY: number
  waterLevel: number
  backgroundColor: number
  fogNear: number
  fogFar: number
  /** Optional directional-shadow filter radius for a theme's large-scale foliage. */
  shadowRadius?: number
  /**
   * 地平线底板：一张跟着镜头走的大平面，只负责在镜头压到最低时填满画面下沿。
   *
   * **为什么需要**：镜头是正交的，`maxPolarAngleDegrees` 是 80——离水平只有 10°。压到
   * 那个角度时，屏幕下半部分看的是地面朝相机方向延伸出去的部分，而各主题的地面都是
   * 有限的（埃及最宽的背景板 420×2.6，是条带子不是平面；新西兰干脆没有平面）。越过
   * 边界就没有任何几何体，露出 `scene.background`，成为画面下方一条灰白带。
   *
   * 环礁没有这个毛病，因为它自带 `createOuterOcean()`——六倍地图大小的静态外海。这个
   * 字段是把那套做法提取成所有主题共用的东西；**环礁不配置它**，它自己那张外海的材质
   * 必须和礁湖面逐字一致（见该函数注释），换成共享的反而会打架。
   *
   * `y` 省略时取 `waterLevel - 0.08`，与环礁外海同一档位。地面高于水面的主题（埃及的
   * 沙漠）可以抬高它，让边缘的落差不明显。
   */
  horizon?: { color: number; y?: number }
}

export interface WorldCameraDefinition {
  boundary: number
  initialPosition: readonly [x: number, y: number, z: number]
  initialTarget: readonly [x: number, y: number, z: number]
  viewHeight: number
  minPolarAngleDegrees: number
  maxPolarAngleDegrees: number
  minZoom: number
  maxZoom: number
  /** Keep the point under the cursor in view while scrolling into a large scene. */
  zoomToCursor?: boolean
  /** Camera zoom applied on first load and on `reset()`. Defaults to 1 (unzoomed `viewHeight`). */
  initialZoom?: number
}

/**
 * 地标在世界里的实际摆放——**唯一真相**。
 *
 * `createXxxWorld()` 必须从这里读取而不是自己硬编码 `position.set()`；
 * `sceneLandmarkAlignment.test.ts` 会对 5 个主题逐项断言运行时世界坐标与此处一致。
 * 立项背景与历史漂移记录见
 * `docs/planning/场景布局数据化与地图编辑器-评估与实施计划.md` §2.3。
 */
export interface LandmarkPlacement {
  /** 与 `createXxxWorld()` 里 `registerSceneElement()` 登记的 `sceneElementId` 一致。 */
  id: string
  /**
   * **对象原点**的世界坐标——不是包围盒中心，也不是"脚踩地面那一点"。
   * 语义没定死之前，5 个主题里有 4 个把 y 写成 0 而实际坐在地表，见上述文档 §2.3 🅐。
   */
  position: readonly [x: number, y: number, z: number]
  /** 绕 Y 轴的弧度，缺省 0。 */
  rotationY?: number
  /** 均匀缩放，缺省 1。 */
  scale?: number
}

/**
 * 台地地形——**可选**。不配它的主题就是一层平地，与台地系统落地之前完全一致；
 * 六个已上线主题因此一行都不用改。
 *
 * 逐格层号由 `regions` 按列表顺序算出（后写的赢），世界几何由
 * `createTerracedTerrain()` 生成。层号不进存档：它是主题资产，随版本走。
 * 见 `docs/planning/milestones/台地地形系统与红岩峡谷场景-实施计划.md` §2。
 */
export interface WorldTerrainDefinition {
  regions: readonly TerraceRegion[]
  /** 没被任何区域覆盖的格子的层号，缺省 0（= 主建设面 = `groundSurfaceY`）。 */
  baseLevel?: TerraceLevel
}

export interface WorldDefinition {
  mapGrid: MapGridConfig
  entrance: GridCoordinate
  environment: WorldEnvironmentDefinition
  camera: WorldCameraDefinition
  landmarks: readonly LandmarkPlacement[]
  terrain?: WorldTerrainDefinition
  /**
   * 渡轮航线：把隔着海的可建岛和入口所在的岛连起来（见 `RoadNetwork.setFerryLinks`）。
   * 两头的码头格应当是不可建的地形，由主题保证。可选；只有一块陆地的主题不用配。
   */
  ferryLinks?: readonly FerryLink[]
  /**
   * 水面上的固定标记物（浮标等）的世界 (x, z)。水上设施的远足航线会在它们旁边兜一下，
   * 而不是从中间穿过去。可选；没有水上设施的主题不用配。
   */
  waterMarkers?: readonly (readonly [x: number, z: number])[]
  /**
   * 地形高度采样器（世界 x, z → 世界 y）。**可选，只有地形明显高过设施飞行高度的主题才配**
   * （翡翠孤峰：山高 48，直升机的巡航高度是相对停机坪定的）。配了以后，直升机、飞机这类
   * 带停机坪的飞行设施会在飞行中保持离地间隙，不再钻进山里；没配的主题行为完全不变。
   */
  terrainHeightAt?: (x: number, z: number) => number
}

/**
 * 地标的**语义**元数据。摆放坐标不在这里——那是 `WorldDefinition.landmarks`
 * 里的 `LandmarkPlacement`，两者按 `id` 关联，由 `validateThemePack()` 强制一一对应。
 */
export interface LandmarkDefinition {
  id: string
  name: string
  kind: 'architecture' | 'natural' | 'infrastructure'
  protectedZoneId?: string
  interactionAnchor?: GridCoordinate
}

export interface AmbientElementDefinition {
  id: string
  name: string
  kind:
    | 'water'
    | 'watercraft'
    | 'vegetation'
    | 'traffic'
    | 'lighting'
    | 'promenade'
    | 'skyline'
    | 'entrance'
  interactionAnchor?: GridCoordinate
}

export interface ProtectedZone {
  id: string
  name: string
  cells: readonly GridCoordinate[]
}

export interface ThemeSceneDefinition {
  landmarks: readonly LandmarkDefinition[]
  ambientElements: readonly AmbientElementDefinition[]
  protectedZones: readonly ProtectedZone[]
}

export interface InitialFacilityState {
  id: string
  definitionId: string
  gridPosition: GridCoordinate
  rotation: FacilityRotation
  movable: boolean
  demolishable: boolean
}

export interface InitialParkState {
  layoutVersion: number
  coins: number
  cleanliness: number
  roads: readonly GridCoordinate[]
  facilities: readonly InitialFacilityState[]
  decorations?: readonly DecorationInstance[]
  cameraFocusTargetId: string
  guide: {
    targetId: string
    approachRoad: GridCoordinate
  }
  minimumBuildableRatio: number
}

export interface WorldRuntime {
  root: THREE.Group
  update(elapsedGameSeconds: number): void
  dispose(): void
  /**
   * 主题的世界还有异步部分没挂完时兑现（例如网格从 `public/` 运行时加载）。
   * 同步建完的主题不设这个字段——`WorldFactory` 本身仍是同步契约，`root` 永远立即可用，
   * 只是子树可能稍后才长齐。需要在"全部就位"之后再跑一遍的处理（阴影裁剪之类）要等它。
   */
  ready?: Promise<void>
  /** Shared vegetation/ground materials for SeasonTintController; omitted if a theme has none to register. */
  seasonalMaterials?: readonly THREE.MeshStandardMaterial[]
  /**
   * 泛光（只给夜里有强光源的主题，目前是黑沙火山岸的熔岩）。设了这个字段，整个主题都改走
   * HDR 后处理通路（浮点缓冲 → 泛光 → 色调映射）；不设的主题照旧直接渲染到屏幕、零开销。
   * `update()` 里每帧改写这三个数，`SceneManager` 每帧读。`strength` 为 0 时跳过泛光那几遍，
   * 但仍走同一条通路，免得黄昏时色调映射来回切换、画面跳一下。
   */
  glow?: WorldGlow
}

export interface WorldGlow {
  /** 泛光强度，0 = 关。 */
  strength: number
  /** 线性 HDR 亮度阈值；被日光照亮的白色表面能到 2～3，所以白天要么关、要么阈值抬高。 */
  threshold: number
  /** 泛光半径 0～1。 */
  radius: number
}

export type WorldFactory = (definition: Readonly<WorldDefinition>) => WorldRuntime

export interface ThemeMissionSet {
  definitions: readonly MissionDefinition[]
  initialUnlockedFacilityIds: readonly string[]
  referencedFacilityIds: readonly string[]
}

export interface ThemeModelCatalog {
  facilityModelKeys: readonly string[]
  decorationModelKeys?: readonly string[]
}

export interface ZonePack {
  id: string
  name: string
  icon: string
  scope: 'universal' | ThemeId
  palette: string
  groundPavingKey: string
  decorations: readonly string[]
  facilitySkins: readonly string[]
  unlock: { requiredHappyStars?: number; requiredParkRating?: number; achievementId?: string }
  zoneDetection: { minCount: number; adjacency: 4 | 8 }
}

export interface FacilitySkinOverride {
  id: string
  baseFacilityType: string
  zonePackId?: string
  activation?: 'manual'
  name: string
  modelKey: string
  palette?: string
  /**
   * Renderer-consumed skin treatment. `palette` remains a human-readable
   * grouping label; this object carries the actual colors and detail recipe.
   */
  visual?: {
    primaryColor: number
    secondaryColor: number
    accentColor: number
    detail: 'carousel-crown' | 'kiosk-awning' | 'helicopter-beacon' | 'rainbow-wheel'
  }
}

export interface ThemeContent {
  zonePacks: readonly ZonePack[]
  decorations: Readonly<Record<string, DecorationDefinition>>
  facilitySkins: Readonly<Record<string, FacilitySkinOverride>>
}

export interface ThemeSaveMigration {
  fromVersion: number
  toVersion: number
  migrate(save: GameSave): GameSave
}

// 三套扩展契约定义在领域层（`src/domain/extensions/ThemeExtensionTypes.ts`），这里只
// 重新导出：主题层依赖领域层，领域层不能反过来依赖主题层。
export type {
  AnimalPopulationExtension,
  EnvironmentalModifierExtension,
  ExplorationSiteExtension,
  ThemeExtensionDefinition,
} from '../domain/extensions/ThemeExtensionTypes'

/**
 * 场景编辑器里的参考线（只在编辑器画，游戏里不画）：航行边界、航线这类「看位置要有个参照」的东西。
 * `points` 是 (x, z) 的折线；`closed` 为真则首尾相连。
 */
export interface EditorGuide {
  id: string
  label: string
  /** 0xRRGGBB。 */
  color: number
  closed: boolean
  points: readonly (readonly [x: number, z: number])[]
}

export interface ThemePack {
  id: ThemeId
  version: number
  branding: ThemeBranding
  world: WorldDefinition
  scene: ThemeSceneDefinition
  createWorld: WorldFactory
  /** 场景编辑器的参考线（边界、航线）。可选；算起来可能慢，所以是函数，编辑器要用才调。 */
  editorGuides?: () => readonly EditorGuide[]
  facilities: ThemeFacilityCatalog
  models: ThemeModelCatalog
  missions: ThemeMissionSet
  events: Readonly<Record<ParkEventType, ParkEventDefinition>>
  weatherPalette: WeatherPalette
  initialState: InitialParkState
  content?: ThemeContent
  extensions?: readonly ThemeExtensionDefinition[]
  saveMigrations?: readonly ThemeSaveMigration[]
}
