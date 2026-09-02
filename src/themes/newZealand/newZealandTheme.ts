import { createNewZealandWorld } from './createNewZealandWorld'
import { NEW_ZEALAND_DECORATIONS, NEW_ZEALAND_DECORATION_MODEL_KEYS } from './newZealandDecorations'
import { NEW_ZEALAND_EVENT_DEFINITIONS } from './newZealandEvents'
import { NEW_ZEALAND_EXTENSIONS } from './newZealandExtensions'
import { NEW_ZEALAND_FACILITY_CATALOG } from './newZealandFacilities'
import {
  NEW_ZEALAND_INITIAL_UNLOCKED_FACILITY_IDS,
  NEW_ZEALAND_MISSIONS,
} from './newZealandMissions'
import { NEW_ZEALAND_FACILITY_SKINS, NEW_ZEALAND_ZONES } from './newZealandZones'
import {
  AORAKI_RANGE,
  BRIDGE_CORRIDOR,
  CELL_SIZE,
  GLOWWORM_GROTTO,
  LAKE_TEKAPO,
  MAP_HEIGHT,
  MAP_WIDTH,
  NEW_ZEALAND_TERRAIN,
  ORIGIN_WORLD_X,
  ORIGIN_WORLD_Z,
  createTerrainOverrides,
  rectCenter,
} from './newZealandTerrain'
import { newZealandWeatherPalette } from './newZealandWeather'
import type { ThemePack } from '../types'

/** Straight road run between two grid cells, inclusive of both ends. */
function roadRun(fromX: number, fromY: number, toX: number, toY: number) {
  const cells: Array<{ x: number; y: number }> = []
  const stepX = Math.sign(toX - fromX)
  const stepY = Math.sign(toY - fromY)
  const length = Math.max(Math.abs(toX - fromX), Math.abs(toY - fromY))
  for (let step = 0; step <= length; step += 1) {
    cells.push({ x: fromX + stepX * step, y: fromY + stepY * step })
  }
  return cells
}

/** De-duplicates overlapping road runs; the validator rejects repeated cells. */
function joinRoads(...runs: Array<ReadonlyArray<{ x: number; y: number }>>) {
  const seen = new Set<string>()
  const cells: Array<{ x: number; y: number }> = []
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

const aorakiCenter = rectCenter(AORAKI_RANGE)
const grottoCenter = rectCenter(GLOWWORM_GROTTO)
const tekapoGridCenter = { x: LAKE_TEKAPO.minX - 2, y: 226 }

export const NEW_ZEALAND_SCENE_ELEMENT_IDS = [
  'aoraki-mount-cook',
  'auckland-sky-tower',
  'waitomo-glowworm-grotto',
  'cook-strait',
  'cook-strait-bridge',
  'cook-strait-ferry',
  'nz-park-entrance',
  'south-island-pasture',
  'north-island-fern-forest',
  'southern-alps-ridge',
  'auckland-skyline',
  'lake-tekapo',
  'milford-fiord',
  'rotorua-geothermal-pools',
  'alpine-discovery-trail',
  'nz-coastal-lighting',
  'cook-strait-lighthouse',
  'rolling-downs',
  'glacial-meltwater-stream',
  'pasture-drystone-walls',
  'coastal-seabirds-flock',
  'canopy-valley-mist',
] as const

export const NEW_ZEALAND_THEME = {
  id: 'new-zealand',
  version: 1,
  branding: {
    cityName: '新西兰',
    gameTitle: '小小乐园经理',
    sceneAriaLabel: '新西兰南北岛主题公园三维场景',
    tutorialCompleteMessage: '继续在南岛牧场与北岛森林之间建设你的双岛乐园。',
  },
  world: {
    mapGrid: {
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      cellSize: CELL_SIZE,
      originWorldX: ORIGIN_WORLD_X,
      originWorldZ: ORIGIN_WORLD_Z,
      // Generous on purpose: every cell `classifyCell` calls 'buildable' has
      // no `terrainOverrides` entry for it (see `createTerrainOverrides`), so
      // it falls back to `MapGrid`'s own ellipse/rectangle check. Sizing that
      // fallback smaller than the full grid — as Egypt does deliberately, to
      // get a soft rounded border for free — would silently downgrade real
      // island land to 'background' the moment it fell outside the ellipse.
      // With an irregular coastline authored cell-by-cell already, that
      // fallback should never fire; these numbers just make sure it can't.
      buildableRadius: 320,
      buildableHalfWidth: 80,
      buildableHalfDepth: 310,
      terrainOverrides: createTerrainOverrides(),
    },
    entrance: { x: 47, y: 201 },
    environment: {
      groundSurfaceY: 0.42,
      waterLevel: -0.55,
      backgroundColor: 0x9fd4ea,
      fogNear: 130,
      fogFar: 280,
    },
    camera: {
      // Framed on the South Island park, at the same relative offset from the
      // entrance the original small map used — the map grew several times
      // over, but the first thing the player sees should still be the preset
      // park, not empty ocean. `boundary` is sized to the map's long Z axis so
      // panning the length of the country doesn't hit a wall long before the
      // coast does.
      boundary: 310,
      initialPosition: [96, 82, 154],
      initialTarget: [22, 0, 70],
      viewHeight: 96,
      minPolarAngleDegrees: 26,
      maxPolarAngleDegrees: 80,
      minZoom: 0.5,
      maxZoom: 4.5,
    },
    landmarks: [
      // 山峰不在山体包围盒正中：−2 是雪峰相对山脊中心的偏移，原先只写在世界侧。
      { id: 'aoraki-mount-cook', position: [aorakiCenter.x - 2, 0, aorakiCenter.z] },
      { id: 'waitomo-glowworm-grotto', position: [grottoCenter.x, 0, grottoCenter.z] },
      // 远景天际线元素，坐在奥克兰天际线带（世界侧 skylineBandZ = −297）前方 3 个
      // 单位处；落在网格之外，因此不会进 `sceneElementAnchors`。若将来移动天际线带，
      // 这里要跟着动——`sceneLandmarkAlignment.test.ts` 会当场抓住。
      { id: 'auckland-sky-tower', position: [0, 0, -294] },
      { id: 'cook-strait-lighthouse', position: [40, 0, -46] },
    ],
  },
  scene: {
    landmarks: [
      {
        id: 'aoraki-mount-cook',
        name: '库克山',
        kind: 'natural',
        protectedZoneId: 'aoraki-range',
      },
      {
        id: 'waitomo-glowworm-grotto',
        name: '怀托摩萤火虫洞',
        kind: 'natural',
        protectedZoneId: 'glowworm-grotto',
      },
      {
        id: 'auckland-sky-tower',
        name: '奥克兰天空塔',
        kind: 'architecture',
      },
      {
        id: 'cook-strait-lighthouse',
        name: '库克海峡灯塔',
        kind: 'architecture',
      },
    ],
    ambientElements: [
      { id: 'cook-strait', name: '库克海峡', kind: 'water' },
      { id: 'cook-strait-bridge', name: '跨海大桥', kind: 'promenade' },
      { id: 'cook-strait-ferry', name: '海峡渡轮', kind: 'watercraft' },
      {
        id: 'nz-park-entrance',
        name: '牧场入口广场',
        kind: 'entrance',
        interactionAnchor: { x: 47, y: 201 },
      },
      {
        id: 'south-island-pasture',
        name: '南岛牧场草甸',
        kind: 'vegetation',
        interactionAnchor: { x: 33, y: 200 },
      },
      { id: 'north-island-fern-forest', name: '北岛银蕨森林', kind: 'vegetation' },
      { id: 'southern-alps-ridge', name: '南阿尔卑斯山脊', kind: 'skyline' },
      { id: 'rolling-downs', name: '南北岛丘陵地', kind: 'vegetation' },
      { id: 'auckland-skyline', name: '奥克兰对岸天际线', kind: 'skyline' },
      {
        id: 'lake-tekapo',
        name: '蒂卡波湖',
        kind: 'water',
        interactionAnchor: tekapoGridCenter,
      },
      { id: 'glacial-meltwater-stream', name: '冰川融水溪流', kind: 'water' },
      { id: 'milford-fiord', name: '米尔福德峡湾', kind: 'water' },
      { id: 'rotorua-geothermal-pools', name: '罗托鲁瓦地热池', kind: 'water' },
      { id: 'pasture-drystone-walls', name: '牧场干砌石墙与草甸', kind: 'promenade' },
      { id: 'alpine-discovery-trail', name: '高山探索步道', kind: 'promenade' },
      { id: 'nz-coastal-lighting', name: '海岸步道灯', kind: 'lighting' },
      { id: 'coastal-seabirds-flock', name: '海峡飞鸟群', kind: 'traffic' },
      { id: 'canopy-valley-mist', name: '雨林流岚与雪峰旗云', kind: 'skyline' },
    ],
    protectedZones: [
      { id: 'aoraki-range', name: '库克山保护区', cells: NEW_ZEALAND_TERRAIN.aorakiRange },
      {
        id: 'glowworm-grotto',
        name: '怀托摩洞窟保护区',
        cells: NEW_ZEALAND_TERRAIN.glowwormGrotto,
      },
      { id: 'rotorua-pools', name: '罗托鲁瓦地热保护区', cells: NEW_ZEALAND_TERRAIN.rotoruaPools },
    ],
  },
  createWorld: createNewZealandWorld,
  facilities: NEW_ZEALAND_FACILITY_CATALOG,
  models: {
    facilityModelKeys: [
      'carousel-low-poly',
      'bench-colorful-low-poly',
      'ice-cream-kiosk-low-poly',
      'toilet-koala-low-poly',
      'trash-bin-low-poly',
      'ferris-wheel-harbour-low-poly',
      'harbour-coaster-fixed-track-low-poly',
      'drop-tower-low-poly',
      'water-ride-low-poly',
      'observation-tower-low-poly',
      'harbour-cafe-low-poly',
      'oasis-rest-stop-low-poly',
      'clock-tower-low-poly',
      'cottage-cluster-low-poly',
      'hot-air-balloon-low-poly',
      'paragliding-low-poly',
    ],
    decorationModelKeys: NEW_ZEALAND_DECORATION_MODEL_KEYS,
  },
  missions: {
    definitions: NEW_ZEALAND_MISSIONS,
    initialUnlockedFacilityIds: NEW_ZEALAND_INITIAL_UNLOCKED_FACILITY_IDS,
    referencedFacilityIds: [
      'carousel',
      'bench',
      'ice-cream-shop',
      'toilet',
      'trash-bin',
      'ferris-wheel',
      'roller-coaster',
      'drop-tower',
      'water-ride',
      'observation-tower',
      'harbour-cafe',
    ],
  },
  events: NEW_ZEALAND_EVENT_DEFINITIONS,
  weatherPalette: newZealandWeatherPalette,
  extensions: NEW_ZEALAND_EXTENSIONS,
  content: {
    zonePacks: NEW_ZEALAND_ZONES,
    decorations: NEW_ZEALAND_DECORATIONS,
    facilitySkins: NEW_ZEALAND_FACILITY_SKINS,
  },
  initialState: {
    layoutVersion: 1,
    coins: 500,
    cleanliness: 78,
    // A single loop on the South Island: the entrance stem runs north to the
    // southern avenue, two east-west avenues carry the preset park, and the
    // connectors close the circuit so visitors round the park instead of
    // doubling back. Nothing is laid across the strait — bridging to the North
    // Island is the player's job, and the first thing they are asked to do.
    roads: joinRoads(
      roadRun(47, 201, 47, 195),
      roadRun(37, 195, 65, 195),
      roadRun(37, 188, 65, 188),
      roadRun(37, 188, 37, 195),
      roadRun(65, 188, 65, 195),
    ),
    facilities: [
      // Pasture terrace, fronting the northern avenue.
      {
        id: 'nz-alpine-observation-tower',
        definitionId: 'observation-tower',
        gridPosition: { x: 38, y: 184 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'nz-pasture-restroom',
        definitionId: 'toilet',
        gridPosition: { x: 42, y: 186 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'nz-starter-carousel',
        definitionId: 'carousel',
        gridPosition: { x: 45, y: 184 },
        rotation: 0,
        movable: false,
        demolishable: false,
      },
      {
        id: 'nz-pasture-wheel',
        definitionId: 'ferris-wheel',
        gridPosition: { x: 51, y: 185 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'nz-lakeside-creamery',
        definitionId: 'ice-cream-shop',
        gridPosition: { x: 59, y: 186 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'nz-shearing-shed-cafe',
        definitionId: 'harbour-cafe',
        gridPosition: { x: 63, y: 185 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      // Lower band, between the two avenues.
      {
        id: 'nz-alpine-coaster',
        definitionId: 'roller-coaster',
        gridPosition: { x: 38, y: 189 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'nz-bin-west',
        definitionId: 'trash-bin',
        gridPosition: { x: 46, y: 194 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'nz-glacier-water-ride',
        definitionId: 'water-ride',
        gridPosition: { x: 48, y: 190 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'nz-bin-east',
        definitionId: 'trash-bin',
        gridPosition: { x: 55, y: 194 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'nz-summit-drop-tower',
        definitionId: 'drop-tower',
        gridPosition: { x: 57, y: 191 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'nz-avenue-bench',
        definitionId: 'bench',
        gridPosition: { x: 61, y: 194 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'nz-avenue-restroom',
        definitionId: 'toilet',
        gridPosition: { x: 63, y: 193 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
    ],
    // A light scattering of pasture decorations south of the lower avenue,
    // entirely on South Island land. Kept at least two cells apart — as in
    // egyptTheme.ts — so no starting cluster already satisfies
    // `pastoral-pasture`'s `minCount: 4` adjacency-8 rule; forming the zone
    // stays something the player does. The North Island gets none: it is only
    // reachable once the player bridges the strait themselves.
    decorations: [
      {
        id: 'nz-deco-hay-bale-1',
        definitionId: 'hay-bale',
        gridPosition: { x: 29, y: 198 },
        rotation: 0,
      },
      {
        id: 'nz-deco-paddock-fence-1',
        definitionId: 'paddock-fence',
        gridPosition: { x: 33, y: 198 },
        rotation: 0,
      },
      {
        id: 'nz-deco-sheepdog-statue-1',
        definitionId: 'sheepdog-statue',
        gridPosition: { x: 37, y: 198 },
        rotation: 0,
      },
      {
        id: 'nz-deco-milk-churn-cart-1',
        definitionId: 'milk-churn-cart',
        gridPosition: { x: 41, y: 198 },
        rotation: 0,
      },
      {
        id: 'nz-deco-windmill-1',
        definitionId: 'windmill',
        gridPosition: { x: 55, y: 197 },
        rotation: 0,
      },
      {
        id: 'nz-deco-tekapo-observatory-1',
        definitionId: 'tekapo-observatory',
        gridPosition: { x: 61, y: 197 },
        rotation: 0,
      },
    ],
    cameraFocusTargetId: 'aoraki-mount-cook',
    guide: {
      targetId: 'nz-starter-carousel',
      approachRoad: { x: 46, y: 188 },
    },
    minimumBuildableRatio: 0.6,
  },
} as const satisfies ThemePack

export { BRIDGE_CORRIDOR }
