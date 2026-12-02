import type { CellTerrainOverride } from '../../domain/world/MapGrid'
import { MISSION_METRICS } from '../../domain/missions/TutorialMissionSystem'
import type { MissionDefinition } from '../../domain/missions/TutorialMissionSystem'
import type { ThemePack } from '../types'
import { BLACK_SAND_COAST_THEME } from '../blackSandCoast/blackSandCoastTheme'
import { withCarnivalFacilities } from '../withCarnivalFacilities'
import { createTidalFlatsWorld } from './createTidalFlatsWorld'
import { floraProtectedCells } from './tidalFlora'
import { TIDAL_FLATS_EVENT_DEFINITIONS, TIDAL_FLATS_FACILITY_CATALOG } from './tidalFlatsFacilities'
import { TIDAL_FLATS_LANDMARKS } from './tidalFlatsLandmarks'
import { TRAM_STATIONS, tramFerryLink } from './tidalTramway'
import { GROUND_Y, TIDAL_GRID, tidalHeight, tidalTerrainOverrides } from './tidalTerrain'

/**
 * 地形分类：高度场推出的水 / 背景，再叠上防风林带与石头小景占用的受保护格
 * （只覆盖本来可建的格子）。
 */
function terrainOverrides(): CellTerrainOverride[] {
  const byCell = new Map<string, CellTerrainOverride>()
  for (const o of floraProtectedCells()) byCell.set(`${o.coordinate.x}:${o.coordinate.y}`, o)
  for (const o of tidalTerrainOverrides()) byCell.set(`${o.coordinate.x}:${o.coordinate.y}`, o)
  // 小火车两头的站台格：算"码头"（游客从这里上下车），不能在上面盖东西。
  for (const coordinate of [TRAM_STATIONS.home, TRAM_STATIONS.islet])
    byCell.set(`${coordinate.x}:${coordinate.y}`, { coordinate, terrain: 'protected' })
  return [...byCell.values()]
}

/** 入口格：海堤后面的高地上，世界 (-20, -104)。 */
const entrance = { x: 78, y: 36 }

/**
 * 引导任务：看潮沟 → 赶海捡 5 样 → 找到 4 种 → 海堤边的观潮塔。
 */
const TIDAL_FLATS_MISSIONS = [
  {
    id: 'tidal-flats-look-around',
    title: '认识潮汐滩涂',
    rewardLabel: '看一看退潮后的潮沟',
    reward: { coins: 0 },
    objectives: [
      {
        id: 'tidal-flats-camera',
        label: '缩放镜头，看看泥滩上树枝一样的潮沟',
        metric: MISSION_METRICS.cameraZoomed,
        target: 1,
      },
    ],
  },
  {
    id: 'tidal-flats-first-forage',
    title: '退潮了，去赶海',
    rewardLabel: '奖励：150 金币、1 颗快乐星星',
    reward: { coins: 150, happyStars: 1 },
    objectives: [
      {
        id: 'forage-five',
        label: '等潮水退下去，点泥滩上发光的小圈，捡 5 样东西',
        metric: 'tideflat:collected',
        target: 5,
        progress: 'fraction',
      },
    ],
  },
  {
    id: 'tidal-flats-forage-variety',
    title: '赶海图鉴',
    rewardLabel: '奖励：200 金币、1 颗快乐星星',
    reward: { coins: 200, happyStars: 1 },
    objectives: [
      {
        id: 'forage-four-kinds',
        label: '找到 4 种不同的小东西（打开赶海图鉴看看去哪儿找）',
        metric: 'tideflat:species',
        target: 4,
        progress: 'fraction',
      },
    ],
  },
  {
    id: 'tidal-flats-tide-tower',
    title: '在海堤边看潮起潮落',
    rewardLabel: '奖励：200 金币、1 颗快乐星星',
    reward: { coins: 200, happyStars: 1 },
    objectives: [
      {
        id: 'build-tide-tower',
        label: '在海堤后面建一座观景塔',
        metric: MISSION_METRICS.facilityBuilt('observation-tower'),
        target: 1,
      },
      {
        id: 'connect-tide-tower',
        label: '修路把它连到入口',
        metric: MISSION_METRICS.facilityConnected('observation-tower'),
        target: 1,
      },
    ],
  },
] as const satisfies readonly MissionDefinition[]

/**
 * 潮汐滩涂（第十五个可玩主题：2026-12-01 立项，2026-12-02 正式接入，1.19.0）：海堤后的高地上建乐园，往海那边是一片每天被淹两次的
 * 泥滩——树枝状潮沟、映着天色的湿泥、一道绯红的盐沼。
 *
 * 设施规则与模型沿用黑沙火山岸（共享设施 + 水上三件，嘉年华由 `withCarnivalFacilities`
 * 注入），展示文案与事件按本主题重写（`tidalFlatsFacilities.ts`）。
 * 见 `docs/design/specs/潮汐滩涂-场景设计.md`。
 */
export const TIDAL_FLATS_THEME: ThemePack = withCarnivalFacilities({
  ...BLACK_SAND_COAST_THEME,
  id: 'tidal-flats',
  version: 1,
  branding: {
    cityName: '潮汐滩涂',
    gameTitle: '潮汐滩涂',
    sceneAriaLabel: '海堤、绯红盐沼、树枝状潮沟与随潮水涨落的泥滩',
    tutorialCompleteMessage: '继续在海堤后的高地上建设你的潮汐滩涂乐园。',
  },
  world: {
    mapGrid: { ...TIDAL_GRID, terrainOverrides: terrainOverrides() },
    entrance,
    environment: {
      groundSurfaceY: GROUND_Y,
      waterLevel: 0,
      backgroundColor: 0xa3bccb,
      fogNear: 520,
      fogFar: 900,
      shadowRadius: 3,
    },
    camera: {
      boundary: 150,
      // 从南边看过来：上方是海堤和高地，中间一道红色盐沼，下方是潮沟密布的泥滩。
      initialPosition: [36, 210, 260],
      initialTarget: [-10, 0, -22],
      initialZoom: 2.2,
      viewHeight: 300,
      minPolarAngleDegrees: 14,
      maxPolarAngleDegrees: 76,
      minZoom: 1,
      maxZoom: 20,
      zoomToCursor: true,
    },
    landmarks: TIDAL_FLATS_LANDMARKS,
    terrainHeightAt: tidalHeight,
    // 上岛小火车：游客坐车过泥滩（同珊瑚群岛渡轮），见 `tidalTramway.ts`。
    ferryLinks: [tramFerryLink()],
  },
  scene: {
    landmarks: [{ id: 'tidal-flats-islet', name: '礁石小岛', kind: 'natural' }],
    ambientElements: [
      { id: 'tidal-flats-terrain', name: '海堤、盐沼、泥滩与潮沟', kind: 'promenade' },
      { id: 'tidal-flats-water', name: '随潮位涨落的浊水', kind: 'water' },
      { id: 'tidal-flats-tramway', name: '上岛小火车与栈桥', kind: 'promenade' },
    ],
    protectedZones: [],
  },
  createWorld: createTidalFlatsWorld,
  facilities: TIDAL_FLATS_FACILITY_CATALOG,
  missions: {
    definitions: TIDAL_FLATS_MISSIONS,
    initialUnlockedFacilityIds: Object.keys(TIDAL_FLATS_FACILITY_CATALOG.definitions),
    referencedFacilityIds: ['observation-tower'],
  },
  events: TIDAL_FLATS_EVENT_DEFINITIONS,
  extensions: [],
  // 嘉年华街景（共享装饰与花车皮肤）由外层 `withCarnivalFacilities` 注入。
  content: { zonePacks: [], decorations: {}, facilitySkins: {} },
  weatherPalette: {
    ...BLACK_SAND_COAST_THEME.weatherPalette,
    // 天色与湿泥倒影同一组色调（设计稿 §4.3）：白天冷灰蓝，夜里深靛。
    sky: {
      sunny: { day: 0xb7d0de, night: 0x16233c },
      cloudy: { day: 0xb4bcc0, night: 0x1a2433 },
      rain: { day: 0x8a979e, night: 0x141d2a },
      fog: { day: 0xbcc4c4, night: 0x2e3a44 },
    },
    lighting: {
      phases: {
        // 地面反光取泥的暖灰褐，阴影里不会发青。
        day: { sun: 0xfff2df, hemisphereSky: 0xd6e2ec, hemisphereGround: 0x8a7f6c },
        dawn: { sun: 0xffcfb0, hemisphereSky: 0xd8c4cc, hemisphereGround: 0x857468 },
        dusk: { sun: 0xffad7a, hemisphereSky: 0xb8a6c8, hemisphereGround: 0x7a6458 },
        night: { sun: 0x8fa8d6, hemisphereSky: 0x9fb0cc, hemisphereGround: 0x4c5262 },
      },
    },
  },
  initialState: {
    layoutVersion: 1,
    coins: 500,
    cleanliness: 90,
    roads: [entrance],
    facilities: [],
    cameraFocusTargetId: 'tidal-flats-islet',
    guide: { targetId: 'tidal-flats-islet', approachRoad: entrance },
    minimumBuildableRatio: 0.6,
  },
})
