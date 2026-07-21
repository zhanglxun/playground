import { FACILITY_DEFINITIONS } from '../../data/facilities'
import type { ThemePack } from '../types'
import { createParisWorld } from './createParisWorld'
import { PARIS_DECORATIONS, PARIS_DECORATION_MODEL_KEYS } from './parisDecorations'
import { PARIS_EVENTS } from './parisEvents'
import { PARIS_FACILITIES } from './parisFacilities'
import { PARIS_MISSIONS } from './parisMissions'
import { PARIS_SAVE_MIGRATIONS } from './parisSaveMigrations'
import { parisWeatherPalette } from './parisWeather'
import { PARIS_FACILITY_SKINS, PARIS_ZONES } from './parisZones'

function rectangleCells(minX: number, maxX: number, minY: number, maxY: number) {
  const cells: Array<{ x: number; y: number }> = []
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) cells.push({ x, y })
  }
  return cells
}

function circleCells(centerX: number, centerY: number, radius: number) {
  const cells: Array<{ x: number; y: number }> = []
  const minX = Math.floor(centerX - radius)
  const maxX = Math.ceil(centerX + radius)
  const minY = Math.floor(centerY - radius)
  const maxY = Math.ceil(centerY + radius)
  const radiusSquared = radius * radius
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const distanceSquared = (x - centerX) ** 2 + (y - centerY) ** 2
      if (distanceSquared <= radiusSquared) cells.push({ x, y })
    }
  }
  return cells
}

const seineCells = rectangleCells(0, 71, 5, 10)
const louvreCells = rectangleCells(5, 17, 14, 38)
const eiffelCells = rectangleCells(59, 71, 18, 30)
// 凯旋门位于两个网格中心之间（61.5, 39.5）；保护区只覆盖环岛本身，避免空地被误锁。
const triumphCells = circleCells(61.5, 39.5, 7)

export const PARIS_THEME: ThemePack = {
  id: 'paris',
  version: 2,
  branding: {
    cityName: '巴黎',
    gameTitle: '小小乐园经理',
    sceneAriaLabel: '巴黎塞纳河艺术主题乐园三维场景',
    tutorialCompleteMessage: '继续沿塞纳河建设艺术主题乐园。',
  },
  world: {
    mapGrid: {
      width: 72,
      height: 54,
      cellSize: 2,
      originWorldX: -72,
      originWorldZ: -54,
      buildableRadius: 68,
      buildableHalfWidth: 68,
      buildableHalfDepth: 50,
      terrainOverrides: [
        ...seineCells.map((coordinate) => ({ coordinate, terrain: 'water' as const })),
        ...louvreCells.map((coordinate) => ({ coordinate, terrain: 'protected' as const })),
        ...eiffelCells.map((coordinate) => ({ coordinate, terrain: 'protected' as const })),
        ...triumphCells.map((coordinate) => ({ coordinate, terrain: 'protected' as const })),
      ],
    },
    entrance: { x: 35, y: 46 },
    environment: {
      groundSurfaceY: 0.42,
      waterLevel: -0.55,
      backgroundColor: 0xc7ddea,
      fogNear: 135,
      fogFar: 280,
    },
    camera: {
      boundary: 68,
      initialPosition: [0, 96, 112],
      initialTarget: [0, 0, -4],
      viewHeight: 100,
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
        worldPosition: [-50, 0, 1],
        protectedZoneId: 'louvre-zone',
      },
      {
        id: 'louvre-glass-pyramid',
        name: '卢浮宫玻璃金字塔',
        kind: 'architecture',
        worldPosition: [-42.7, 0, 1],
        protectedZoneId: 'louvre-zone',
      },
      {
        id: 'eiffel-tower-silhouette',
        name: '埃菲尔铁塔',
        kind: 'architecture',
        worldPosition: [65, 0, 0],
        protectedZoneId: 'eiffel-zone',
      },
      {
        id: 'arc-de-triomphe',
        name: '凯旋门',
        kind: 'architecture',
        worldPosition: [52, 0, 26],
        protectedZoneId: 'triumph-zone',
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
      { id: 'paris-city-avenues', name: '巴黎林荫大道与凯旋门环岛', kind: 'traffic' },
      { id: 'paris-landmark-gardens', name: '地标花园与乔木', kind: 'vegetation' },
    ],
    protectedZones: [
      { id: 'louvre-zone', name: '卢浮宫文化景观区', cells: louvreCells },
      { id: 'eiffel-zone', name: '埃菲尔铁塔景观区', cells: eiffelCells },
      { id: 'triumph-zone', name: '凯旋门与林荫大道景观区', cells: triumphCells },
    ],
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
  saveMigrations: PARIS_SAVE_MIGRATIONS,
  weatherPalette: parisWeatherPalette,
  content: {
    zonePacks: PARIS_ZONES,
    decorations: PARIS_DECORATIONS,
    facilitySkins: PARIS_FACILITY_SKINS,
  },
  initialState: {
    layoutVersion: 3,
    coins: 500,
    cleanliness: 78,
    roads: [
      { x: 35, y: 46 },
      { x: 35, y: 45 },
      { x: 35, y: 44 },
      { x: 35, y: 43 },
      { x: 35, y: 42 },
      { x: 34, y: 42 },
      { x: 33, y: 42 },
    ],
    facilities: [
      {
        id: 'paris-art-carousel',
        definitionId: 'carousel',
        gridPosition: { x: 32, y: 38 },
        rotation: 0,
        movable: false,
        demolishable: false,
      },
    ],
    decorations: [
      {
        id: 'paris-guide-easel',
        definitionId: 'artist-easel',
        gridPosition: { x: 29, y: 41 },
        rotation: 0,
      },
      {
        id: 'paris-guide-shrub',
        definitionId: 'trimmed-shrub',
        gridPosition: { x: 30, y: 41 },
        rotation: 0,
      },
    ],
    cameraFocusTargetId: 'louvre-glass-pyramid',
    guide: { targetId: 'paris-art-carousel', approachRoad: { x: 33, y: 42 } },
    minimumBuildableRatio: 0.6,
  },
}
