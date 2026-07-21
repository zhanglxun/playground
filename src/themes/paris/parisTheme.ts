import { FACILITY_DEFINITIONS } from '../../data/facilities'
import type { ThemePack } from '../types'
import { createParisWorld } from './createParisWorld'
import { PARIS_DECORATIONS, PARIS_DECORATION_MODEL_KEYS } from './parisDecorations'
import { PARIS_EVENTS } from './parisEvents'
import { PARIS_FACILITIES } from './parisFacilities'
import { PARIS_MISSIONS } from './parisMissions'
import { parisWeatherPalette } from './parisWeather'
import { PARIS_FACILITY_SKINS, PARIS_ZONES } from './parisZones'

function rectangleCells(minX: number, maxX: number, minY: number, maxY: number) {
  const cells: Array<{ x: number; y: number }> = []
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) cells.push({ x, y })
  }
  return cells
}

const seineCells = rectangleCells(0, 49, 5, 10)
const louvreCells = rectangleCells(8, 16, 12, 18)

export const PARIS_THEME: ThemePack = {
  id: 'paris',
  version: 1,
  branding: {
    cityName: '巴黎',
    gameTitle: '小小乐园经理',
    sceneAriaLabel: '巴黎塞纳河艺术主题乐园三维场景',
    tutorialCompleteMessage: '继续沿塞纳河建设艺术主题乐园。',
  },
  world: {
    mapGrid: {
      width: 50,
      height: 50,
      cellSize: 2,
      originWorldX: -50,
      originWorldZ: -50,
      buildableRadius: 42,
      buildableHalfWidth: 48,
      buildableHalfDepth: 42,
      terrainOverrides: [
        ...seineCells.map((coordinate) => ({ coordinate, terrain: 'water' as const })),
        ...louvreCells.map((coordinate) => ({ coordinate, terrain: 'protected' as const })),
      ],
    },
    entrance: { x: 24, y: 44 },
    environment: {
      groundSurfaceY: 0.42,
      waterLevel: -0.55,
      backgroundColor: 0xc7ddea,
      fogNear: 110,
      fogFar: 230,
    },
    camera: {
      boundary: 46,
      initialPosition: [64, 58, 70],
      initialTarget: [2, 0, -9],
      viewHeight: 58,
      minPolarAngleDegrees: 28,
      maxPolarAngleDegrees: 80,
      minZoom: 0.7,
      maxZoom: 4.5,
    },
  },
  scene: {
    landmarks: [
      {
        id: 'louvre-palace',
        name: '卢浮宫',
        kind: 'architecture',
        worldPosition: [-25, 0, -20],
        protectedZoneId: 'louvre-zone',
      },
      {
        id: 'louvre-glass-pyramid',
        name: '卢浮宫玻璃金字塔',
        kind: 'architecture',
        worldPosition: [-10, 0, -19],
        protectedZoneId: 'louvre-zone',
      },
      {
        id: 'eiffel-tower-silhouette',
        name: '远景埃菲尔铁塔',
        kind: 'architecture',
        worldPosition: [24, 0, -50],
      },
    ],
    ambientElements: [
      { id: 'seine-river', name: '塞纳河', kind: 'water' },
      { id: 'paris-art-promenade', name: '塞纳河艺术步道', kind: 'promenade' },
      { id: 'paris-street-trees', name: '巴黎街道园林', kind: 'vegetation' },
      { id: 'seine-riverbanks', name: '塞纳河石砌河岸', kind: 'promenade' },
      { id: 'paris-bridges', name: '巴黎河桥', kind: 'promenade' },
      { id: 'paris-city-skyline', name: '巴黎城市轮廓', kind: 'skyline' },
      { id: 'paris-park-entrance', name: '巴黎乐园入口', kind: 'entrance' },
      { id: 'paris-road-traffic', name: '巴黎道路车辆', kind: 'traffic' },
      { id: 'seine-boats', name: '塞纳河游船', kind: 'watercraft' },
      { id: 'paris-iron-lamps', name: '巴黎铁艺路灯', kind: 'lighting' },
    ],
    protectedZones: [{ id: 'louvre-zone', name: '卢浮宫保护区', cells: louvreCells }],
  },
  createWorld: createParisWorld,
  facilities: PARIS_FACILITIES,
  models: {
    facilityModelKeys: Object.values(FACILITY_DEFINITIONS).map(({ modelKey }) => modelKey),
    decorationModelKeys: PARIS_DECORATION_MODEL_KEYS,
  },
  missions: {
    definitions: PARIS_MISSIONS,
    initialUnlockedFacilityIds: ['carousel'],
    referencedFacilityIds: Object.keys(FACILITY_DEFINITIONS),
  },
  events: PARIS_EVENTS,
  weatherPalette: parisWeatherPalette,
  content: {
    zonePacks: PARIS_ZONES,
    decorations: PARIS_DECORATIONS,
    facilitySkins: PARIS_FACILITY_SKINS,
  },
  initialState: {
    layoutVersion: 2,
    coins: 500,
    cleanliness: 78,
    roads: [
      { x: 24, y: 44 },
      { x: 24, y: 43 },
      { x: 24, y: 42 },
      { x: 24, y: 41 },
      { x: 24, y: 40 },
      { x: 23, y: 40 },
      { x: 22, y: 40 },
    ],
    facilities: [
      {
        id: 'paris-art-carousel',
        definitionId: 'carousel',
        gridPosition: { x: 21, y: 36 },
        rotation: 0,
        movable: false,
        demolishable: false,
      },
    ],
    decorations: [
      {
        id: 'paris-guide-easel',
        definitionId: 'artist-easel',
        gridPosition: { x: 18, y: 39 },
        rotation: 0,
      },
      {
        id: 'paris-guide-shrub',
        definitionId: 'trimmed-shrub',
        gridPosition: { x: 19, y: 39 },
        rotation: 0,
      },
    ],
    cameraFocusTargetId: 'louvre-glass-pyramid',
    guide: { targetId: 'paris-art-carousel', approachRoad: { x: 22, y: 40 } },
    minimumBuildableRatio: 0.6,
  },
}
