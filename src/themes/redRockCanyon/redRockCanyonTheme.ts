import { withCarnivalFacilities } from '../withCarnivalFacilities'
import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { createRedRockCanyonWorld } from './createRedRockCanyonWorld'
import { RED_ROCK_CANYON_EVENT_DEFINITIONS } from './redRockCanyonEvents'
import { RED_ROCK_CANYON_FACILITY_CATALOG } from './redRockCanyonFacilities'
import { RED_ROCK_CANYON_LANDMARKS } from './redRockCanyonLandmarks'
import {
  RED_ROCK_CANYON_INITIAL_UNLOCKED_FACILITY_IDS,
  RED_ROCK_CANYON_MISSIONS,
} from './redRockCanyonMissions'
import {
  CELL_SIZE,
  MAP_HEIGHT,
  MAP_WIDTH,
  ORIGIN_WORLD_X,
  ORIGIN_WORLD_Z,
  RED_ROCK_TERRAIN_REGIONS,
  classifyCell,
  createTerrainOverrides,
} from './redRockCanyonTerrain'
import { redRockCanyonWeatherPalette } from './redRockCanyonWeather'
import type { ThemePack } from '../types'

/**
 * 岩拱脚下这一片不许盖东西，否则设施会直接穿进拱圈里。
 *
 * **格子从地标坐标推导，不手写。** 手写的那一版在编辑器里把岩拱拖走之后原地不动，
 * 保护区和地标就脱钩了——2026-09-06 实测过一次：岩拱被拖到 x=63.8（已经出了地图），
 * 而保护区还钉在原来那 8×3 格上，平原正中留着一块什么都没有却不许建的地。
 *
 * 半宽半深来自 `createArch()` 的实际尺寸（`spanHalf` 5.5 + 拱脚半宽 1.7，进深 1.9），
 * 各留一格余量。改模型尺寸时这里要跟着改——`redRockCanyonTheme.test.ts` 会核对
 * 保护区确实盖住了岩拱的包围盒。
 */
const ARCH_HALF_WIDTH_CELLS = 4
const ARCH_HALF_DEPTH_CELLS = 2

function archProtectedCells(): Array<{ x: number; y: number }> {
  const placement = RED_ROCK_CANYON_LANDMARKS.find(({ id }) => id === 'red-rock-arch')
  if (!placement) throw new Error('缺少岩拱的地标摆放')
  const centerX = Math.floor((placement.position[0] - ORIGIN_WORLD_X) / CELL_SIZE)
  const centerY = Math.floor((placement.position[2] - ORIGIN_WORLD_Z) / CELL_SIZE)
  const cells: Array<{ x: number; y: number }> = []
  for (let y = centerY - ARCH_HALF_DEPTH_CELLS; y <= centerY + ARCH_HALF_DEPTH_CELLS; y += 1) {
    for (let x = centerX - ARCH_HALF_WIDTH_CELLS; x <= centerX + ARCH_HALF_WIDTH_CELLS; x += 1) {
      // 落到图外的格子直接丢掉：`MapGrid` 会拒绝越界的地形覆盖。岩拱本身是不是被拖出
      // 了地图，交给主题测试去报——在这里静默补救只会把问题藏起来。
      if (x < 0 || y < 0 || x >= MAP_WIDTH || y >= MAP_HEIGHT) continue
      // **只保护本来能建的格子。** 保护区的语义是「本来能建、现在不许建」，已经是崖、
      // 河或图边留白的格子根本不需要这个标记；把它们也算进来会和地形覆盖撞车，
      // `MapGrid` 拒绝重复坐标，一去重就把 `protected` 静默丢掉，注册时才炸
      // （2026-09-06 岩拱被拖到东边、保护区铺到最外圈那次就是这样）。
      if (classifyCell(x, y) !== 'buildable') continue
      cells.push({ x, y })
    }
  }
  return cells
}

const ARCH_PROTECTED_ZONE = {
  id: 'red-rock-arch-zone',
  name: '风蚀岩拱保护区',
  cells: archProtectedCells(),
} as const

const RED_ROCK_PROTECTED_ZONES = [ARCH_PROTECTED_ZONE] as const

/**
 * 红岩峡谷乐园——**在建草稿**。
 *
 * 它在 `DRAFT_THEMES` 里而不是 `themeRegistry`：半成品主题一进注册表，每个用户的云
 * 同步都会开始带上它的 id。毕业条件见 `docs/planning/新增主题检查清单.md`。
 *
 * 这是台地地形系统的**第一个用户**——地貌不是画在世界文件里的装饰几何，而是
 * `redRockCanyonTerrain.ts` 里的逐格层号。v1 只有 0 层（红土平原）可建，谷底与孤峰
 * 是看得见上不去的景观；放开台顶是 `BUILDABLE_TERRACE_LEVELS` 加两条射线的事。
 */
export const RED_ROCK_CANYON_THEME = withCarnivalFacilities({
  id: 'red-rock-canyon',
  version: 1,
  branding: {
    cityName: '红岩峡谷',
    gameTitle: '小小乐园经理',
    sceneAriaLabel: '红岩峡谷主题公园三维场景',
    tutorialCompleteMessage: '继续在红土平原上自由建设你的峡谷乐园。',
  },
  world: {
    mapGrid: {
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      cellSize: CELL_SIZE,
      originWorldX: ORIGIN_WORLD_X,
      originWorldZ: ORIGIN_WORLD_Z,
      // 放到整张图那么大：可建边界由 `classifyCell` 的 `BORDER_MARGIN_CELLS` 说了算，
      // 网格再收一次就成了第二份真相（实测对不上过）。半径要盖住对角线才不会抢话。
      buildableRadius: 80,
      buildableHalfWidth: (MAP_WIDTH * CELL_SIZE) / 2,
      buildableHalfDepth: (MAP_HEIGHT * CELL_SIZE) / 2,
      // 地形覆盖由层号派生，不手写——手抄一份就是可建格与画出来的崖对不上的开始。
      //
      // **这里不去重。** 保护区的格子已经在 `archProtectedCells()` 里滤成「本来可建」的
      // 那些，与地形覆盖天然不相交。曾经在这里挂过一个去重过滤器兜底，它的实际效果是
      // 把撞车的 `protected` 静默丢掉、产出一份非法的 ThemePack，直到注册时才炸——
      // 比让 `MapGrid` 当场拒绝重复坐标难查得多。
      terrainOverrides: [
        ...createTerrainOverrides(),
        ...RED_ROCK_PROTECTED_ZONES.flatMap((zone) =>
          zone.cells.map((coordinate) => ({ coordinate, terrain: 'protected' as const })),
        ),
      ],
    },
    entrance: { x: 32, y: 51 },
    environment: {
      groundSurfaceY: 0.5,
      // 河床为 -7.5；主题水位维持既有环境锚点，河面由世界几何定位。
      waterLevel: -7.7,
      backgroundColor: 0x74baea,
      fogNear: 130,
      fogFar: 280,
      // 整屏底板必须低于最低河床。放在平原下会把负层峡谷和河水全部盖住，
      // 而不创建 HorizonBackdrop 的场景编辑器仍正常，形成两种不同的场景。
      horizon: { color: 0xdcb595, y: -8 },
    },
    camera: {
      // 地图 112×112 世界单位。视高比悉尼（100 单位 / 76）略放大，好让北缘的孤峰
      // 和南缘的入口能同框——这个主题的看点正是那道天际线。
      boundary: 54,
      initialPosition: [82, 78, 82],
      initialTarget: [0, 0, -6],
      viewHeight: 88,
      minPolarAngleDegrees: 26,
      maxPolarAngleDegrees: 80,
      minZoom: 0.7,
      maxZoom: 4.5,
    },
    landmarks: RED_ROCK_CANYON_LANDMARKS,
    terrain: { regions: RED_ROCK_TERRAIN_REGIONS },
  },
  scene: {
    landmarks: [
      {
        id: 'red-rock-arch',
        name: '风蚀岩拱',
        kind: 'natural',
        protectedZoneId: 'red-rock-arch-zone',
      },
    ],
    ambientElements: [
      { id: 'red-rock-outer-desert', name: '外围沙原', kind: 'skyline' },
      {
        id: 'red-rock-outer-desert-dressing',
        name: '外围沙原的灌丛、碎石与沙斑',
        kind: 'vegetation',
      },
      { id: 'red-rock-terraces', name: '红土平原、峡谷台阶与三座孤峰', kind: 'skyline' },
      { id: 'red-rock-river', name: '峡谷底的河', kind: 'water' },
      { id: 'red-rock-scrub', name: '沙漠灌丛与枯木', kind: 'vegetation' },
      { id: 'red-rock-horizon-mesas', name: '远景台地', kind: 'skyline' },
      {
        id: 'canyon-welcome-gate',
        name: '峡谷乐园入口',
        kind: 'entrance',
        interactionAnchor: { x: 32, y: 48 },
      },
    ],
    protectedZones: RED_ROCK_PROTECTED_ZONES,
  },
  createWorld: createRedRockCanyonWorld,
  facilities: RED_ROCK_CANYON_FACILITY_CATALOG,
  models: {
    facilityModelKeys: Object.values(FACILITY_DEFINITIONS).map(({ modelKey }) => modelKey),
  },
  missions: {
    definitions: RED_ROCK_CANYON_MISSIONS,
    initialUnlockedFacilityIds: RED_ROCK_CANYON_INITIAL_UNLOCKED_FACILITY_IDS,
    referencedFacilityIds: [
      'carousel',
      'bench',
      'ice-cream-shop',
      'toilet',
      'oasis-rest-stop',
      'observation-tower',
      'ferris-wheel',
      'roller-coaster',
      'drop-tower',
      'water-ride',
      'paragliding',
      'hot-air-balloon',
      'harbour-cafe',
    ],
  },
  events: RED_ROCK_CANYON_EVENT_DEFINITIONS,
  weatherPalette: redRockCanyonWeatherPalette,
  initialState: {
    layoutVersion: 1,
    coins: 500,
    cleanliness: 75,
    roads: [
      { x: 32, y: 51 },
      { x: 32, y: 50 },
      { x: 32, y: 49 },
      { x: 32, y: 48 },
    ],
    facilities: [],
    cameraFocusTargetId: 'red-rock-arch',
    guide: {
      targetId: 'canyon-welcome-gate',
      approachRoad: { x: 32, y: 48 },
    },
    minimumBuildableRatio: 0.6,
  },
} as const satisfies ThemePack)
