import type { CellTerrainOverride } from '../../domain/world/MapGrid'
import type { ProtectedZone, ThemePack } from '../types'
import { ATOLL_LAGOON_THEME } from '../atollLagoon/atollLagoonTheme'
import { withCarnivalFacilities } from '../withCarnivalFacilities'
import { BLACK_SAND_COAST_LANDMARKS } from './blackSandCoastLandmarks'
import {
  BLACK_SAND_EVENT_DEFINITIONS,
  BLACK_SAND_FACILITY_CATALOG,
  BLACK_SAND_FACILITY_MODEL_KEYS,
  BLACK_SAND_MISSIONS,
  LAVA_TOWER_ID,
} from './blackSandFacilities'
import {
  BLACK_SAND_GRID,
  GROUND_Y,
  blackSandHeight,
  blackSandTerrainOverrides,
} from './blackSandTerrain'
import { createBlackSandWorld } from './createBlackSandWorld'

/** 入口格：沙滩西段后面的苔原上，世界 (-20, 48)。 */
const entrance = { x: 78, y: 112 }

/**
 * 入园门的石柱簇和石堆落在入口格左右各三格（见 `blackSandEntrance.ts`），这六格设为
 * 保护格：不然玩家能把设施贴着入口摆，门柱直接插进设施里。
 */
const gateZone: ProtectedZone = {
  id: 'black-sand-entrance-gate',
  name: '入园石柱门',
  cells: [-3, -2, -1, 1, 2, 3].map((dx) => ({ x: entrance.x + dx, y: entrance.y })),
}

function terrainOverrides(): CellTerrainOverride[] {
  const byCell = new Map<string, CellTerrainOverride>()
  for (const override of blackSandTerrainOverrides())
    byCell.set(`${override.coordinate.x}:${override.coordinate.y}`, override)
  for (const coordinate of gateZone.cells)
    byCell.set(`${coordinate.x}:${coordinate.y}`, { coordinate, terrain: 'protected' })
  return [...byCell.values()]
}

/**
 * 黑沙火山岸：北方苔原海岸、黑沙滩与白色碎浪、玄武岩柱岬角、东侧一小片熔岩入海。
 *
 * 第十一个入口主题（2026-10-06 接入，排在选择页最末、带解锁条件）。不设专属机制；
 * 设施是共享设施 + 水上三件 + 嘉年华，展示文案按本岛重写（`blackSandFacilities.ts`）。
 * 熔岩靠预置的熔岩观景塔和第二条任务接进经营。
 * 见 `docs/design/specs/黑沙火山岸-场景设计.md`。
 */
export const BLACK_SAND_COAST_THEME: ThemePack = withCarnivalFacilities({
  id: 'black-sand-coast',
  version: 1,
  branding: {
    cityName: '黑沙火山岸',
    gameTitle: '黑沙火山岸',
    sceneAriaLabel: '黑沙滩、白色碎浪、苔原平地与远处的矮火山',
    tutorialCompleteMessage: '继续在苔原上建设你的黑沙火山岸乐园。',
  },
  world: {
    mapGrid: { ...BLACK_SAND_GRID, terrainOverrides: terrainOverrides() },
    entrance,
    environment: {
      groundSurfaceY: GROUND_Y,
      waterLevel: 0,
      backgroundColor: 0x1b4f78,
      fogNear: 500,
      fogFar: 860,
      shadowRadius: 3,
      // 不设 `horizon`：不透明大平面会挡住水下地形。地形本身铺到 ±860。
    },
    camera: {
      boundary: 150,
      // 从南边看过来，开场就是入口一带的近景：入园门、三条步道、小湖、火山脚下的农舍。
      //原先 1.5 倍（可见高度 200）一屏装下整岛，设施和路小得看不清；
      // 2.4 倍（可见高度 125）与翡翠孤峰开场的 133 相近；焦点压在入口北边，农舍和沙滩都在框里。整岛远景靠滚轮拉远。
      initialPosition: [30, 210, 258],
      initialTarget: [-6, 0, 18],
      initialZoom: 2.4,
      viewHeight: 300,
      minPolarAngleDegrees: 14,
      maxPolarAngleDegrees: 76,
      // 300 / 1 = 300：整岛加一圈海正好一屏。再远只剩海和地形裙边。
      minZoom: 1,
      maxZoom: 20,
      zoomToCursor: true,
    },
    landmarks: BLACK_SAND_COAST_LANDMARKS,
    terrainHeightAt: blackSandHeight,
  },
  scene: {
    landmarks: [
      { id: 'black-sand-volcano', name: '火山口', kind: 'natural' },
      { id: 'black-sand-chapel', name: '海岸小教堂', kind: 'architecture' },
      { id: 'black-sand-lookout', name: '熔岩观景台', kind: 'architecture' },
      { id: 'black-sand-farmstead', name: '火山脚下的草皮农舍', kind: 'architecture' },
    ],
    ambientElements: [
      { id: 'black-sand-terrain', name: '苔原、火山与黑沙滩', kind: 'promenade' },
      { id: 'black-sand-water', name: '北大西洋与碎浪', kind: 'water' },
      { id: 'black-sand-trails', name: '苔原步道与石堆路标', kind: 'promenade' },
    ],
    protectedZones: [gateZone],
  },
  createWorld: createBlackSandWorld,
  facilities: BLACK_SAND_FACILITY_CATALOG,
  models: { ...ATOLL_LAGOON_THEME.models, facilityModelKeys: BLACK_SAND_FACILITY_MODEL_KEYS },
  missions: {
    definitions: BLACK_SAND_MISSIONS,
    initialUnlockedFacilityIds: Object.keys(BLACK_SAND_FACILITY_CATALOG.definitions),
    referencedFacilityIds: ['observation-tower', 'jet-ski', 'seaplane'],
  },
  events: BLACK_SAND_EVENT_DEFINITIONS,
  extensions: [],
  // 不借环礁的主题区：珊瑚探秘区、海湾度假区和椰林躺椅放在苔原上不对。
  // 嘉年华街景由外层 `withCarnivalFacilities` 注入。
  content: { zonePacks: [], decorations: {}, facilitySkins: {} },
  weatherPalette: {
    ...ATOLL_LAGOON_THEME.weatherPalette,
    sky: {
      sunny: { day: 0x8fb6c8, night: 0x10284a },
      cloudy: { day: 0x9aaab6, night: 0x14263a },
      rain: { day: 0x74899a, night: 0x18283a },
      fog: { day: 0xb2c2c8, night: 0x304350 },
    },
    lighting: {
      phases: {
        day: { sun: 0xfff0dc, hemisphereSky: 0xd2e1f5, hemisphereGround: 0x7d8a78 },
        dawn: { sun: 0xffd2a8, hemisphereSky: 0xc2c8e6, hemisphereGround: 0x7a7286 },
        dusk: { sun: 0xffb98e, hemisphereSky: 0xa9b2de, hemisphereGround: 0x6f6688 },
        night: { sun: 0x91addb, hemisphereSky: 0xa2b4d2, hemisphereGround: 0x525d78 },
      },
    },
  },
  initialState: {
    layoutVersion: 1,
    coins: 500,
    cleanliness: 90,
    roads: [entrance],
    facilities: [
      {
        // 东岸苔原边，正对熔岩三角洲：第二条任务要玩家把路修过来、让游客登塔看熔岩。
        id: LAVA_TOWER_ID,
        definitionId: 'observation-tower',
        gridPosition: { x: 125, y: 88 },
        rotation: 0,
        movable: false,
        demolishable: false,
      },
    ],
    cameraFocusTargetId: 'black-sand-volcano',
    guide: { targetId: 'black-sand-volcano', approachRoad: entrance },
    minimumBuildableRatio: 0.6,
  },
})
