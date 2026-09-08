import { withCarnivalFacilities } from '../withCarnivalFacilities'
import { FACILITY_DEFINITIONS } from '../../data/facilities'
import { createEgyptWorld } from './createEgyptWorld'
import { EGYPT_LANDMARKS } from './egyptLandmarks'
import { EGYPT_DECORATIONS, EGYPT_DECORATION_MODEL_KEYS } from './egyptDecorations'
import { EGYPT_EVENT_DEFINITIONS } from './egyptEvents'
import { EGYPT_FACILITY_CATALOG } from './egyptFacilities'
import { EGYPT_INITIAL_UNLOCKED_FACILITY_IDS, EGYPT_MISSIONS } from './egyptMissions'
import { EGYPT_FACILITY_SKINS, EGYPT_ZONES } from './egyptZones'
import { egyptWeatherPalette } from './egyptWeather'
import type { ThemePack } from '../types'

function rectangleCells(minX: number, maxX: number, minY: number, maxY: number) {
  const cells: Array<{ x: number; y: number }> = []
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) cells.push({ x, y })
  }
  return cells
}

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

export const EGYPT_TERRAIN = {
  farBank: rectangleCells(0, 55, 0, 4),
  nileRiver: rectangleCells(0, 55, 5, 10),
  pyramidZone: rectangleCells(10, 34, 11, 26),
  sphinxZone: rectangleCells(35, 45, 18, 24),
} as const

export const EGYPT_SCENE_ELEMENT_IDS = [
  'giza-great-pyramid',
  'giza-second-pyramid',
  'giza-third-pyramid',
  'great-sphinx',
  'nile-river',
  'nile-promenade',
  'nile-watercraft',
  'egypt-oasis-vegetation',
  'egypt-promenade-lighting',
  'egypt-park-entrance',
  'egypt-camel-caravan',
  'nile-green-belt',
  'nile-papyrus-beds',
  'nile-stone-quay',
  'egypt-oasis-waters',
  'egypt-sacred-oasis',
  'egypt-oasis-west',
  'egypt-oasis-east',
  'nubian-village-west',
  'nubian-village-east',
  'egypt-distant-dunes',
  'egypt-desert-scatter',
  'egypt-balloon-flock',
] as const

export const EGYPT_THEME = withCarnivalFacilities({
  id: 'egypt',
  version: 1,
  branding: {
    cityName: '埃及',
    gameTitle: '小小乐园经理',
    sceneAriaLabel: '埃及主题公园三维场景',
    tutorialCompleteMessage: '继续在金字塔与尼罗河畔建设你的绿洲乐园。',
  },
  world: {
    mapGrid: {
      width: 56,
      height: 48,
      cellSize: 2,
      originWorldX: -56,
      originWorldZ: -48,
      buildableRadius: 46,
      buildableHalfWidth: 50,
      buildableHalfDepth: 44,
      terrainOverrides: [
        ...EGYPT_TERRAIN.farBank.map((coordinate) => ({
          coordinate,
          terrain: 'background' as const,
        })),
        ...EGYPT_TERRAIN.nileRiver.map((coordinate) => ({
          coordinate,
          terrain: 'water' as const,
        })),
        ...EGYPT_TERRAIN.pyramidZone.map((coordinate) => ({
          coordinate,
          terrain: 'protected' as const,
        })),
        ...EGYPT_TERRAIN.sphinxZone.map((coordinate) => ({
          coordinate,
          terrain: 'protected' as const,
        })),
      ],
    },
    entrance: { x: 42, y: 44 },
    environment: {
      groundSurfaceY: 0.42,
      waterLevel: -0.55,
      backgroundColor: 0x8fcfe8,
      fogNear: 120,
      fogFar: 250,
      // Match the sand texture's base colour. The backdrop and outer desert
      // receive the same scene lighting, so their join disappears at low
      // angles instead of exposing the old dark-brown rectangle. Keep the
      // follower plane just below the Nile datum so it cannot cover the river.
      horizon: { color: 0xe8ce96, y: -0.57 },
    },
    camera: {
      boundary: 50,
      initialPosition: [80, 78, 90],
      initialTarget: [0, 0, 0],
      viewHeight: 82,
      minPolarAngleDegrees: 28,
      maxPolarAngleDegrees: 80,
      minZoom: 0.7,
      maxZoom: 4.5,
    },
    landmarks: EGYPT_LANDMARKS,
  },
  scene: {
    landmarks: [
      {
        id: 'giza-great-pyramid',
        name: '胡夫大金字塔',
        kind: 'architecture',
        protectedZoneId: 'pyramid-zone',
      },
      {
        id: 'giza-second-pyramid',
        name: '哈夫拉金字塔',
        kind: 'architecture',
        protectedZoneId: 'pyramid-zone',
      },
      {
        id: 'giza-third-pyramid',
        name: '孟卡拉金字塔',
        kind: 'architecture',
        protectedZoneId: 'pyramid-zone',
      },
      { id: 'nile-river-temple', name: '尼罗河神庙', kind: 'architecture' },
      { id: 'nubian-village-west', name: '努比亚河西村落', kind: 'architecture' },
      { id: 'nubian-village-east', name: '努比亚河东村落', kind: 'architecture' },
      { id: 'egypt-sacred-oasis', name: '圣域绿洲', kind: 'natural' },
      { id: 'egypt-oasis-west', name: '西侧绿洲', kind: 'natural' },
      { id: 'egypt-oasis-east', name: '东侧绿洲', kind: 'natural' },
      {
        id: 'great-sphinx',
        name: '狮身人面像',
        kind: 'architecture',
        protectedZoneId: 'sphinx-zone',
      },
    ],
    ambientElements: [
      { id: 'nile-river', name: '尼罗河水域', kind: 'water' },
      { id: 'nile-promenade', name: '尼罗河步道', kind: 'promenade' },
      {
        id: 'egypt-park-entrance',
        name: '绿洲入口广场',
        kind: 'entrance',
        interactionAnchor: { x: 42, y: 44 },
      },
      { id: 'egypt-oasis-vegetation', name: '棕榈绿洲植被', kind: 'vegetation' },
      { id: 'egypt-promenade-lighting', name: '尼罗河步道火把', kind: 'lighting' },
      { id: 'nile-watercraft', name: '尼罗河费鲁卡帆船', kind: 'watercraft' },
      { id: 'egypt-camel-caravan', name: '骆驼商队', kind: 'traffic' },
      { id: 'nile-green-belt', name: '尼罗河两岸绿洲农田', kind: 'vegetation' },
      { id: 'nile-papyrus-beds', name: '尼罗河纸莎草丛', kind: 'vegetation' },
      { id: 'egypt-oasis-waters', name: '绿洲水源', kind: 'water' },
      { id: 'nile-stone-quay', name: '尼罗河石砌码头', kind: 'promenade' },
      // Background-bank architecture: 'skyline' is the ambient kind for scenery
      // that frames the horizon; 'architecture' is reserved for landmarks.
      { id: 'egypt-distant-dunes', name: '远景沙丘', kind: 'skyline' },
      { id: 'egypt-desert-scatter', name: '荒漠草灌碎石', kind: 'vegetation' },
      { id: 'egypt-balloon-flock', name: '背景热气球群', kind: 'skyline' },
    ],
    protectedZones: [
      { id: 'pyramid-zone', name: '吉萨金字塔保护区', cells: EGYPT_TERRAIN.pyramidZone },
      { id: 'sphinx-zone', name: '狮身人面像保护区', cells: EGYPT_TERRAIN.sphinxZone },
    ],
  },
  createWorld: createEgyptWorld,
  facilities: EGYPT_FACILITY_CATALOG,
  models: {
    // 与巴黎/环礁一致地从 FACILITY_DEFINITIONS 推导，而不是手抄一份清单：
    // 这份白名单原本是全部设施的手工副本，新增共享设施时漏掉哪个主题，
    // 那个主题就会在 validateThemePack 里报「引用了未注册模型」。
    facilityModelKeys: Object.values(FACILITY_DEFINITIONS).map(({ modelKey }) => modelKey),
    decorationModelKeys: EGYPT_DECORATION_MODEL_KEYS,
  },
  missions: {
    definitions: EGYPT_MISSIONS,
    initialUnlockedFacilityIds: EGYPT_INITIAL_UNLOCKED_FACILITY_IDS,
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
  events: EGYPT_EVENT_DEFINITIONS,
  weatherPalette: egyptWeatherPalette,
  content: {
    zonePacks: EGYPT_ZONES,
    decorations: EGYPT_DECORATIONS,
    facilitySkins: EGYPT_FACILITY_SKINS,
  },
  initialState: {
    layoutVersion: 2,
    coins: 500,
    cleanliness: 75,
    // Caravan-route circuit: the entrance stem meets two east-west avenues, one
    // under the pyramid terrace and one along the market side, closed by
    // connectors so visitors loop instead of doubling back.
    roads: joinRoads(
      roadRun(42, 44, 42, 34),
      roadRun(12, 34, 48, 34),
      roadRun(12, 40, 48, 40),
      roadRun(12, 34, 12, 40),
      roadRun(48, 34, 48, 40),
    ),
    facilities: [
      {
        id: 'egypt-starter-carousel',
        definitionId: 'carousel',
        gridPosition: { x: 41, y: 30 },
        rotation: 0,
        movable: false,
        demolishable: false,
      },
      // Pyramid-side terrace, fronting the upper avenue.
      {
        id: 'egypt-dune-coaster',
        definitionId: 'roller-coaster',
        gridPosition: { x: 14, y: 28 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'egypt-desert-observation-tower',
        definitionId: 'observation-tower',
        gridPosition: { x: 24, y: 30 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'egypt-scarab-drop-tower',
        definitionId: 'drop-tower',
        gridPosition: { x: 32, y: 30 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'egypt-terrace-restroom',
        definitionId: 'toilet',
        gridPosition: { x: 37, y: 32 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'egypt-caravan-teahouse',
        definitionId: 'harbour-cafe',
        gridPosition: { x: 45, y: 31 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      // Market-side band, fronting the lower avenue.
      {
        id: 'egypt-oasis-wheel',
        definitionId: 'ferris-wheel',
        gridPosition: { x: 14, y: 37 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'egypt-bin-west',
        definitionId: 'trash-bin',
        gridPosition: { x: 20, y: 39 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'egypt-nile-water-ride',
        definitionId: 'water-ride',
        gridPosition: { x: 22, y: 35 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'egypt-market-carousel',
        definitionId: 'carousel',
        gridPosition: { x: 31, y: 36 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'egypt-market-restroom',
        definitionId: 'toilet',
        gridPosition: { x: 37, y: 38 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'egypt-bin-east',
        definitionId: 'trash-bin',
        gridPosition: { x: 40, y: 39 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
      {
        id: 'egypt-palm-cafe',
        definitionId: 'harbour-cafe',
        gridPosition: { x: 44, y: 37 },
        rotation: 0,
        movable: true,
        demolishable: true,
      },
    ],
    // Market stalls and monuments line both avenues. Members of the same zone
    // pack are kept at least two cells apart so no starting cluster reaches
    // `minCount` — the signature zones stay something the player forms.
    decorations: [
      {
        id: 'egypt-deco-tent-1',
        definitionId: 'market-tent',
        gridPosition: { x: 13, y: 35 },
        rotation: 0,
      },
      {
        id: 'egypt-deco-obelisk-1',
        definitionId: 'obelisk',
        gridPosition: { x: 16, y: 35 },
        rotation: 0,
      },
      {
        id: 'egypt-deco-spice-1',
        definitionId: 'spice-stall',
        gridPosition: { x: 19, y: 35 },
        rotation: 0,
      },
      {
        id: 'egypt-deco-camel-1',
        definitionId: 'camel-statue',
        gridPosition: { x: 30, y: 35 },
        rotation: 0,
      },
      {
        id: 'egypt-deco-jars-1',
        definitionId: 'stacked-jars',
        gridPosition: { x: 33, y: 35 },
        rotation: 0,
      },
      {
        id: 'egypt-deco-stele-1',
        definitionId: 'hieroglyph-stele',
        gridPosition: { x: 36, y: 35 },
        rotation: 0,
      },
      {
        id: 'egypt-deco-post-1',
        definitionId: 'camel-post',
        gridPosition: { x: 39, y: 35 },
        rotation: 0,
      },
      {
        id: 'egypt-deco-palm-1',
        definitionId: 'palm-oasis-cluster',
        gridPosition: { x: 44, y: 35 },
        rotation: 0,
      },
      {
        id: 'egypt-deco-well-1',
        definitionId: 'well',
        gridPosition: { x: 47, y: 35 },
        rotation: 0,
      },
      {
        id: 'egypt-deco-sphinx-1',
        definitionId: 'mini-sphinx-statue',
        gridPosition: { x: 14, y: 41 },
        rotation: 0,
      },
      {
        id: 'egypt-deco-tent-2',
        definitionId: 'market-tent',
        gridPosition: { x: 18, y: 41 },
        rotation: 0,
      },
      {
        id: 'egypt-deco-obelisk-2',
        definitionId: 'obelisk',
        gridPosition: { x: 22, y: 41 },
        rotation: 0,
      },
      {
        id: 'egypt-deco-spice-2',
        definitionId: 'spice-stall',
        gridPosition: { x: 26, y: 41 },
        rotation: 0,
      },
      {
        id: 'egypt-deco-camel-2',
        definitionId: 'camel-statue',
        gridPosition: { x: 30, y: 41 },
        rotation: 0,
      },
      {
        id: 'egypt-deco-jars-2',
        definitionId: 'stacked-jars',
        gridPosition: { x: 34, y: 41 },
        rotation: 0,
      },
      {
        id: 'egypt-deco-post-2',
        definitionId: 'camel-post',
        gridPosition: { x: 38, y: 41 },
        rotation: 0,
      },
      {
        id: 'egypt-deco-palm-2',
        definitionId: 'palm-oasis-cluster',
        gridPosition: { x: 45, y: 41 },
        rotation: 0,
      },
      {
        id: 'egypt-deco-well-2',
        definitionId: 'well',
        gridPosition: { x: 48, y: 41 },
        rotation: 0,
      },
    ],
    cameraFocusTargetId: 'giza-great-pyramid',
    guide: {
      targetId: 'egypt-starter-carousel',
      approachRoad: { x: 42, y: 34 },
    },
    minimumBuildableRatio: 0.6,
  },
} as const satisfies ThemePack)
