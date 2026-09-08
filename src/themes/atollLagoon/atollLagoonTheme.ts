import { withCarnivalFacilities } from '../withCarnivalFacilities'
import { FACILITY_DEFINITIONS } from '../../data/facilities'
import type { ThemePack } from '../types'
import {
  ATOLL_LAGOON_DECORATIONS,
  ATOLL_LAGOON_DECORATION_MODEL_KEYS,
} from './atollLagoonDecorations'
import { ATOLL_LAGOON_EVENT_DEFINITIONS } from './atollLagoonEvents'
import { ATOLL_LAGOON_EXTENSIONS } from './atollLagoonExtensions'
import { ATOLL_LAGOON_FACILITY_CATALOG, ATOLL_LAGOON_FACILITY_SKINS } from './atollLagoonFacilities'
import { ATOLL_LAGOON_LANDMARKS } from './atollLagoonLandmarks'
import {
  ATOLL_LAGOON_INITIAL_UNLOCKED_FACILITY_IDS,
  ATOLL_LAGOON_MISSIONS,
} from './atollLagoonMissions'
import { ATOLL_LAGOON_ZONES } from './atollLagoonZones'
import { createAtollLagoonWorld } from './createAtollLagoonWorld'
import {
  CELL_SIZE,
  ENTRANCE,
  MAP_HEIGHT,
  MAP_WIDTH,
  ORIGIN_WORLD_X,
  ORIGIN_WORLD_Z,
  createTerrainOverrides,
  protectedZoneCells,
} from './atollLagoonTerrain'

/**
 * 热带环礁乐园 —— **第六个可玩主题**（M12）。
 *
 * 2026-09-03 从 `src/themes/drafts.ts` 的草稿注册表**毕业**进 `themeRegistry` 与
 * `THEME_CATALOG`。毕业的门槛写在 M12 §8 排期表第 4 条：内容包（批次 D）齐备。
 * 在此之前它刻意不进注册表——注册表不只被工具读，还驱动云同步与存档槽枚举
 * （`syncService.syncAll(…, themeRegistry.list())`），半成品主题一进去就会出现在
 * 每个用户的同步流量里。
 *
 * 内容分在这些文件里，本文件只做装配：设施目录与皮肤 `atollLagoonFacilities.ts`、
 * 装饰 `atollLagoonDecorations.ts`、主题区 `atollLagoonZones.ts`、任务
 * `atollLagoonMissions.ts`、事件 `atollLagoonEvents.ts`、地形 `atollLagoonTerrain.ts`、
 * 场景 `createAtollLagoonWorld.ts`。
 *
 * 见 docs/planning/milestones/M12-环岛礁湖乐园场景规划.md。
 */

/** 去重：两段路在交点重合，而校验器拒绝重复坐标。 */
function joinRoads(...runs: readonly (readonly { x: number; y: number }[])[]) {
  const seen = new Set<string>()
  const cells: { x: number; y: number }[] = []
  for (const run of runs) {
    for (const cell of run) {
      const key = `${cell.x}:${cell.y}`
      if (seen.has(key)) continue
      seen.add(key)
      cells.push(cell)
    }
  }
  return cells
}

// 入口向北进主岛，再向东西拉一段主环路——批次 A 只保证连通，造型留给批次 D。
const ROADS = joinRoads(
  Array.from({ length: 14 }, (_, i) => ({ x: ENTRANCE.x, y: ENTRANCE.y - i })),
  Array.from({ length: 21 }, (_, i) => ({ x: ENTRANCE.x - 10 + i, y: ENTRANCE.y - 13 })),
)

const PROTECTED_ZONES = protectedZoneCells()

export const ATOLL_LAGOON_THEME = withCarnivalFacilities({
  id: 'atoll-lagoon',
  version: 1,
  branding: {
    cityName: '热带环礁',
    gameTitle: '小小乐园经理',
    sceneAriaLabel: '热带环礁乐园三维场景',
    tutorialCompleteMessage: '继续在礁湖与主岛之间经营你的海岛乐园。',
  },
  world: {
    mapGrid: {
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      cellSize: CELL_SIZE,
      originWorldX: ORIGIN_WORLD_X,
      originWorldZ: ORIGIN_WORLD_Z,
      // 可建范围放到整图：真正的边界由 `terrainOverrides` 的海水与背景决定，
      // 不再叠一层矩形/圆形夹取，否则会出现"看着是陆地却不能建"的第二套规则。
      buildableRadius: 100,
      buildableHalfWidth: 100,
      buildableHalfDepth: 100,
      terrainOverrides: createTerrainOverrides(),
    },
    entrance: ENTRANCE,
    environment: {
      // 主岛草面的**可见顶面**高度。设施、道路、游客、建造网格、动物群都锚在这个值
      // 上，所以它必须等于草板顶面——0.42 那版比草面低 0.08，转盘底盘与路面因此和草面
      // 共面闪烁、建造网格被埋。详见 `createAtollLagoonWorld()` 里 `sceneBaseY` 的注释。
      groundSurfaceY: 0.5,
      waterLevel: -0.55,
      backgroundColor: 0x8fd6ea,
      fogNear: 150,
      fogFar: 320,
    },
    camera: {
      boundary: 96,
      // 环礁直径约 184 世界单位（礁湖外缘 46 格 × 2 × cellSize 2）——视高要能一眼
      // 装下整圈，M12 §1 要求"十秒内读到五个视觉层次"。
      initialPosition: [120, 120, 150],
      initialTarget: [0, 0, 0],
      viewHeight: 200,
      minPolarAngleDegrees: 26,
      maxPolarAngleDegrees: 80,
      minZoom: 0.6,
      maxZoom: 4.5,
    },
    landmarks: ATOLL_LAGOON_LANDMARKS,
  },
  scene: {
    landmarks: [
      { id: 'atoll-entrance-jetty', name: '海湾入口码头', kind: 'infrastructure' },
      { id: 'atoll-reef-lighthouse', name: '礁湖灯塔', kind: 'architecture' },
      { id: 'atoll-island-hotel', name: '海岛度假酒店', kind: 'architecture' },
      { id: 'atoll-snorkel-boardwalk', name: '观景木栈道', kind: 'infrastructure' },
      // 三座外岛也是地标——它们要能在场景编辑器里拖动，而编辑器的可拖对象就是
      // `world.landmarks` ∩ `scene.landmarks` ∩ 世界里带同名 `sceneElementId` 的对象。
      // 拖完保存并刷新后，`atollLagoonTerrain.ts` 会从新圆心反推 `protected` 格。
      { id: 'atoll-islet-north', name: '北礁绿岛', kind: 'natural' },
      { id: 'atoll-islet-east', name: '东礁绿岛', kind: 'natural' },
      { id: 'atoll-islet-southwest', name: '西南礁绿岛', kind: 'natural' },
    ],
    ambientElements: [
      { id: 'atoll-open-ocean', name: '外海', kind: 'water' },
      { id: 'atoll-lagoon-water', name: '环礁礁湖', kind: 'water' },
      // `interactionAnchor` 不是装饰：沙滩是寄居蟹群的栖息地，而
      // `resolveSceneElementAnchors()` 对环境元素**只认显式锚点**（地标才会退化为摆放
      // 坐标投影）。不写这一行，蟹群会静默地不出现。锚点必须落在**可建造格**上
      // （`validateThemePack` 强制），坐标的选取理由见 `atollLagoonExtensions.ts`。
      {
        id: 'atoll-beaches',
        name: '主岛沙滩',
        kind: 'promenade',
        interactionAnchor: { x: 59, y: 76 },
      },
      { id: 'atoll-coral-reefs', name: '珊瑚礁群', kind: 'vegetation' },
      { id: 'atoll-north-slope', name: '北侧观景坡', kind: 'vegetation' },
      { id: 'atoll-island-vegetation', name: '主岛椰林与礁石', kind: 'vegetation' },
      { id: 'atoll-surf-line', name: '环岛浪花线', kind: 'water' },
      { id: 'atoll-reef-fish', name: '浮潜湾鱼群', kind: 'water' },
      { id: 'atoll-sailboats', name: '礁湖帆船', kind: 'watercraft' },
      { id: 'atoll-buoys', name: '礁湖浮标', kind: 'lighting' },
    ],
    protectedZones: PROTECTED_ZONES,
  },
  createWorld: createAtollLagoonWorld,
  facilities: ATOLL_LAGOON_FACILITY_CATALOG,
  models: {
    facilityModelKeys: Object.values(FACILITY_DEFINITIONS).map(({ modelKey }) => modelKey),
    decorationModelKeys: ATOLL_LAGOON_DECORATION_MODEL_KEYS,
  },
  missions: {
    definitions: ATOLL_LAGOON_MISSIONS,
    initialUnlockedFacilityIds: ATOLL_LAGOON_INITIAL_UNLOCKED_FACILITY_IDS,
    referencedFacilityIds: Object.keys(FACILITY_DEFINITIONS),
  },
  events: ATOLL_LAGOON_EVENT_DEFINITIONS,
  extensions: ATOLL_LAGOON_EXTENSIONS,
  content: {
    zonePacks: ATOLL_LAGOON_ZONES,
    decorations: ATOLL_LAGOON_DECORATIONS,
    facilitySkins: ATOLL_LAGOON_FACILITY_SKINS,
  },
  weatherPalette: {
    sky: {
      sunny: { day: 0x8fd6ea, night: 0x0d1c33 },
      cloudy: { day: 0xbcd2da, night: 0x121e2e },
      rain: { day: 0x8b9ea8, night: 0x0b1520 },
      fog: { day: 0xd3dfe2, night: 0x161f28 },
    },
    twilightSky: { dawn: 0xd8c2c0, dusk: 0xe0a98f },
    fogRange: {
      sunny: { near: 0.3, far: 2.8 },
      cloudy: { near: 0.05, far: 1.8 },
      rain: { near: -0.2, far: 1.2 },
      fog: { near: -0.6, far: 0.6 },
    },
    sunIntensity: { sunny: 3.4, cloudy: 2.1, rain: 1.2, fog: 0.8 },
    // 热带海岛：晴天多、阵雨来得快去得快、雾少（M12 §4.3）。
    weatherWeights: { sunny: 0.58, cloudy: 0.2, rain: 0.16, fog: 0.06 },
    seasonTint: {
      spring: 0xffffff,
      summer: 0xfff6e0,
      autumn: 0xf2e0c0,
      winter: 0xe4eef2,
    },
  },
  initialState: {
    layoutVersion: 1,
    coins: 500,
    cleanliness: 78,
    roads: ROADS,
    // 三处预置设施：新增主题检查清单 §3 要「至少提供一个低压力的预置体验点」，而开局
    // 的主岛是一整块 2,318 格的空草地，没有任何锚点，玩家第一眼看不出该往哪走。
    //
    // ⚠ 选哪三样是被任务链反过来约束的：`atoll-main-line` 要 `facilityBuilt('carousel')`、
    // `atoll-seaside-opening` 要建水上项目/洗手间/长椅——**这四样都不能预置**，预置了
    // 那条目标就永远无法开始（检查清单 §6：预置设施已存在时任务应改用连接/启用/体验
    // 目标）。剩下能预置的正好是冰沙屋、垃圾桶和钟楼，而 `atoll-first-crowd` 要的是
    // `facilityUsed('ice-cream-shop')`——体验目标，预置反而正中它的语义。
    facilities: [
      {
        id: 'atoll-entrance-sorbet',
        definitionId: 'ice-cream-shop',
        gridPosition: { x: 52, y: 63 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'atoll-entrance-bin',
        definitionId: 'trash-bin',
        gridPosition: { x: 48, y: 66 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        // 钟楼摆在主环路的西段，作为"中央广场"的视觉锚——`atoll-main-line` 让玩家
        // 把入口连到这里，广场得先有个看得见的东西才谈得上"连到广场"。
        id: 'atoll-plaza-clock',
        definitionId: 'clock-tower',
        gridPosition: { x: 46, y: 59 },
        rotation: 0,
        movable: false,
        demolishable: false,
      },
    ],
    cameraFocusTargetId: 'atoll-entrance-jetty',
    guide: {
      targetId: 'atoll-entrance-jetty',
      approachRoad: { x: ENTRANCE.x, y: ENTRANCE.y - 1 },
    },
    minimumBuildableRatio: 0.6,
  },
} as const satisfies ThemePack)
