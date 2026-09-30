import type { ThemePack } from '../types'
import { ATOLL_LAGOON_THEME } from '../atollLagoon/atollLagoonTheme'
import { GROUND_Y, JADE_GRID, jadePeakHeight } from './jadePeakTerrain'
import { jadeLivingFootprints, jadeTerrainOverridesWith } from './jadePeakFootprints'
import { jadeSaveMigrations } from './jadePeakSaveMigrations'
import { JADE_PEAK_LANDMARKS } from './jadePeakLandmarks'
import { JADE_PALM_GROVES } from './jadePeakPalmGroves'
import { JADE_LEANING_PALMS } from './jadePeakFlora'
import { createJadePeakWorld } from './createJadePeakWorld'
import { JADE_BUOYS } from './jadePeakFloatingLife'
import {
  JADE_PEAK_FACILITY_CATALOG,
  JADE_PEAK_FACILITY_MODEL_KEYS,
  JADE_PEAK_MISSIONS,
} from './jadePeakFacilities'

// 从高度场与浮桥推导，不写坐标字面量——手写的那个曾落在沙滩坡道上。
// 保护格由编辑器保存的地标数据现算：挪小舍、保存、重载，保护格跟着走。
const { entrance, zones: protectedZones } = jadeLivingFootprints(JADE_PEAK_LANDMARKS)

/**
 * 翡翠孤峰：火山孤峰 + 环礁潟湖。
 *
 * 第十个入口主题。共享环礁潟湖的设施、事件与天气规则，另加三种专属水上设施
 * （水上摩托、摩托艇拖曳伞、水上飞机），见 `jadePeakFacilities.ts`。
 *
 * 见 `docs/planning/翡翠孤峰-场景建设方案.md`。
 */
export const JADE_PEAK_THEME: ThemePack = {
  id: 'jade-peak',
  version: 2,
  branding: {
    cityName: '翡翠孤峰',
    gameTitle: '翡翠孤峰',
    sceneAriaLabel: '环礁中央的火山孤峰、绿松石潟湖与外围礁环',
    tutorialCompleteMessage: '继续沿海岸建设你的翡翠孤峰乐园。',
  },
  world: {
    mapGrid: { ...JADE_GRID, terrainOverrides: jadeTerrainOverridesWith(protectedZones) },
    entrance,
    environment: {
      groundSurfaceY: GROUND_Y,
      waterLevel: 0,
      backgroundColor: 0x0b3f6b,
      // 雾要在地形裙边（±860）之前收口，让边界藏进雾里而不是露出一条硬边。
      fogNear: 500,
      fogFar: 860,
      shadowRadius: 3,
      // 刻意不设 `horizon`：它是不透明大平面，会挡住水下地形，深浅感就没了。
      // 地形本身铺到 ±2400，填地平线的活它自己干了——珊瑚秘湾同理。
    },
    camera: {
      // 与建造网格（±176）对齐。原 310 能把焦点平移到礁环外很远，配合拉远就露出地形边界。
      boundary: 176,
      // 与其他海岛主题相近的斜俯视（约 54° 极角），朝向孤峰南坡：山岚小舍与水屋码头
      // 都在取景框内。管理员截图核定的默认机位，见 docs/planning/翡翠孤峰-场景建设方案.md。
      initialPosition: [235, 197, -170],
      initialTarget: [15, 0, -15],
      // 300 / 2.25 ≈ 133 的实际取景高度，让开场就是小舍+水屋这组近景，而不是整座孤峰的远景。
      initialZoom: 2.25,
      viewHeight: 300,
      minPolarAngleDegrees: 14,
      maxPolarAngleDegrees: 76,
      // 可见高度 300/0.8 = 375：整岛加外礁一屏装下且四周留海。0.4（可见高度 750）时
      // 天空、地形裙边的截断线都会进画面。焦点在 boundary 边缘时半画幅 ≈358，
      // 最远看到 176+358 = 534，仍在海面淡出（560）以内。
      minZoom: 0.8,
      // 300 / 20 = 15 world units at maximum zoom, matching Coral Cove's 60 / 4.
      maxZoom: 20,
      zoomToCursor: true,
    },
    landmarks: JADE_PEAK_LANDMARKS,
    // 潟湖里的三个装饰浮标：水上摩托、拖曳伞的远足航线要绕开它们。
    waterMarkers: JADE_BUOYS,
    terrainHeightAt: jadePeakHeight,
  },
  scene: {
    landmarks: [
      { id: 'jade-summit', name: '孤峰顶', kind: 'natural' },
      {
        id: 'jade-mountain-cottage',
        name: '山岚小舍与花园',
        kind: 'architecture',
        protectedZoneId: 'jade-cottage-grounds',
      },
      ...[1, 2, 3, 4].map((i) => ({
        id: `jade-waterhouse-${i}`,
        name: `水屋 ${i}`,
        kind: 'architecture' as const,
      })),
      ...JADE_PALM_GROVES.map((grove, index) => ({
        id: grove.id,
        name: `椰林丛 ${index + 1}`,
        kind: 'natural' as const,
      })),
      ...[1, 2, 3].map((index) => ({
        id: `jade-driftwood-${index}`,
        name: `沙滩漂流木 ${index}`,
        kind: 'natural' as const,
      })),
      ...JADE_LEANING_PALMS.map((id, index) => ({
        id,
        name: `倾斜椰树 ${index + 1}`,
        kind: 'natural' as const,
      })),
      { id: 'jade-fishing-camp', name: '渔家晒场', kind: 'architecture' },
      { id: 'jade-canoe', name: '拖上岸的独木舟', kind: 'architecture' },
    ],
    ambientElements: [{ id: 'jade-terrain', name: '孤峰、潟湖与礁环', kind: 'promenade' }],
    protectedZones,
  },
  createWorld: createJadePeakWorld,
  saveMigrations: jadeSaveMigrations(entrance),
  facilities: JADE_PEAK_FACILITY_CATALOG,
  models: { ...ATOLL_LAGOON_THEME.models, facilityModelKeys: JADE_PEAK_FACILITY_MODEL_KEYS },
  missions: {
    definitions: JADE_PEAK_MISSIONS,
    // 全开放：所有设施开局可建，理由见 `JADE_PEAK_MISSIONS`。
    initialUnlockedFacilityIds: Object.keys(JADE_PEAK_FACILITY_CATALOG.definitions),
    referencedFacilityIds: ['jet-ski', 'parasail-tow', 'seaplane'],
  },
  events: ATOLL_LAGOON_THEME.events,
  extensions: [],
  content: {
    ...ATOLL_LAGOON_THEME.content!,
    zonePacks: ATOLL_LAGOON_THEME.content!.zonePacks.map((zone) => ({
      ...zone,
      scope: 'jade-peak',
    })),
  },
  weatherPalette: ATOLL_LAGOON_THEME.weatherPalette,
  initialState: {
    layoutVersion: 2,
    coins: 500,
    cleanliness: 90,
    roads: [entrance],
    facilities: [],
    cameraFocusTargetId: 'jade-summit',
    guide: { targetId: 'jade-summit', approachRoad: entrance },
    minimumBuildableRatio: 0.6,
  },
}
