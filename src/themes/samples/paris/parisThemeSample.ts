import * as THREE from 'three'

import { FACILITY_DEFINITIONS } from '../../../data/facilities'
import type { ParkEventDefinition, ParkEventType } from '../../../domain/events/ParkEvent'
import {
  MISSION_METRICS,
  type MissionDefinition,
} from '../../../domain/missions/TutorialMissionSystem'
import {
  createThemeFacilityCatalog,
  splitFacilityDefinitions,
} from '../../createThemeFacilityCatalog'
import type { ThemePack, WorldDefinition, WorldRuntime } from '../../types'

const PARIS_MENU_METADATA = {
  carousel: { icon: '🎠', menuOrder: 10, followable: true },
  bench: { icon: '🪑', menuOrder: 20 },
  'ice-cream-shop': { icon: '🍨', menuOrder: 30 },
  toilet: { icon: '🚻', menuOrder: 40 },
  'trash-bin': { icon: '🗑️', menuOrder: 50 },
  'ferris-wheel': { icon: '🎡', menuOrder: 60, followable: true },
  'roller-coaster': { icon: '🎢', menuOrder: 70, followable: true },
  'drop-tower': { icon: '⬆️', menuOrder: 80, followable: true },
  'water-ride': { icon: '🌊', menuOrder: 90, followable: true },
  'observation-tower': { icon: '🗼', menuOrder: 100, followable: true },
  'harbour-cafe': { icon: '☕', menuOrder: 110 },
} as const

const sharedFacilities = splitFacilityDefinitions(FACILITY_DEFINITIONS, PARIS_MENU_METADATA)

const PARIS_FACILITIES = createThemeFacilityCatalog({
  categories: [
    { id: 'ride', label: '游乐设施', icon: '🎡', order: 10, kind: 'facility' },
    { id: 'shop', label: '法式餐饮', icon: '🥐', order: 20, kind: 'facility' },
    { id: 'public-facility', label: '公共设施', icon: '🚻', order: 30, kind: 'facility' },
    { id: 'road', label: '道路', icon: '🛤️', order: 40, kind: 'road' },
  ],
  sharedRules: sharedFacilities.rules,
  sharedPresentations: sharedFacilities.presentations,
  presentationOverrides: {
    carousel: {
      name: '巴黎艺术旋转木马',
      description: '以金色雕花和艺术画框装饰的塞纳河畔旋转木马。',
      accentColor: '#c49a55',
    },
    'ice-cream-shop': {
      name: '塞纳河冰淇淋亭',
      description: '提供法式水果冰淇淋的河畔小亭。',
      accentColor: '#cf7890',
    },
    'ferris-wheel': {
      name: '杜乐丽观景摩天轮',
      description: '在高处俯瞰卢浮宫、玻璃金字塔与塞纳河。',
      accentColor: '#6d91aa',
    },
    'harbour-cafe': {
      name: '左岸咖啡亭',
      description: '提供可颂和热饮的巴黎街角咖啡亭。',
      accentColor: '#8e6245',
    },
  },
})

const PARIS_MISSIONS = [
  {
    id: 'paris-welcome',
    title: '第一眼卢浮宫',
    rewardLabel: '奖励：80 金币，解锁河畔服务设施',
    reward: { coins: 80, unlockFacilityIds: ['bench', 'ice-cream-shop', 'toilet'] },
    objectives: [
      {
        id: 'move-camera',
        label: '移动镜头观察卢浮宫',
        metric: MISSION_METRICS.cameraMoved,
        target: 1,
      },
      {
        id: 'zoom-camera',
        label: '缩放查看玻璃金字塔',
        metric: MISSION_METRICS.cameraZoomed,
        target: 1,
      },
      {
        id: 'reset-camera',
        label: '回到塞纳河畔乐园中心',
        metric: MISSION_METRICS.cameraReset,
        target: 1,
      },
    ],
  },
  {
    id: 'paris-art-carousel',
    title: '启动艺术旋转木马',
    rewardLabel: '奖励：120 金币、1 颗艺术星星',
    reward: { coins: 120, happyStars: 1, unlockFacilityIds: ['trash-bin', 'ferris-wheel'] },
    objectives: [
      {
        id: 'connect-carousel',
        label: '确认预置旋转木马连接入口道路',
        metric: MISSION_METRICS.facilityConnected('carousel'),
        target: 1,
      },
      {
        id: 'use-carousel',
        label: '让 3 位游客体验艺术旋转木马',
        metric: MISSION_METRICS.facilityUsed('carousel'),
        target: 3,
        progress: 'fraction',
      },
    ],
  },
] as const satisfies readonly MissionDefinition[]

const PARIS_EVENTS = {
  'rain-shower': {
    id: 'rain-shower',
    name: '塞纳河细雨',
    kind: 'timed',
    activeLabel: '游客步行减速',
    effects: { walkingSpeedMultiplier: 0.76 },
    durationSeconds: 45,
    cooldownSeconds: 120,
    weight: 4,
  },
  'visitor-surge': {
    id: 'visitor-surge',
    name: '艺术节游客潮',
    kind: 'timed',
    activeLabel: '入园上限 +10',
    effects: { visitorTargetBonus: 10 },
    durationSeconds: 60,
    cooldownSeconds: 150,
    weight: 3,
  },
  'facility-breakdown': {
    id: 'facility-breakdown',
    name: '设施故障',
    kind: 'facility-breakdown',
    activeLabel: '正在维修',
    effects: {},
    durationSeconds: 0,
    cooldownSeconds: 180,
    weight: 2,
  },
} as const satisfies Record<ParkEventType, ParkEventDefinition>

function rectangleCells(minX: number, maxX: number, minY: number, maxY: number) {
  const cells: Array<{ x: number; y: number }> = []
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) cells.push({ x, y })
  }
  return cells
}

const SEINE_CELLS = rectangleCells(0, 49, 5, 10)
const LOUVRE_CELLS = rectangleCells(8, 16, 12, 18)

function register<T extends THREE.Object3D>(object: T, sceneElementId: string): T {
  object.userData.sceneElementId = sceneElementId
  return object
}

function createParisConceptWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = 'Paris Theme Design Sample'
  const grass = new THREE.MeshStandardMaterial({ color: 0x7fbf73, roughness: 0.95 })
  const stone = new THREE.MeshStandardMaterial({ color: 0xd6c7a7, roughness: 0.8 })
  const water = new THREE.MeshStandardMaterial({ color: 0x5eabc7, roughness: 0.3 })
  const glass = new THREE.MeshStandardMaterial({
    color: 0x9bcbd7,
    transparent: true,
    opacity: 0.72,
    roughness: 0.25,
  })
  const ground = new THREE.Mesh(new THREE.BoxGeometry(100, 0.8, 100), grass)
  ground.position.y = definition.environment.groundSurfaceY - 0.4
  const seine = register(new THREE.Mesh(new THREE.BoxGeometry(104, 0.45, 12), water), 'seine-river')
  seine.position.set(0, definition.environment.waterLevel, -35)

  const louvre = register(new THREE.Group(), 'louvre-palace')
  louvre.name = '卢浮宫建筑群'
  const palaceBody = new THREE.Mesh(new THREE.BoxGeometry(20, 5, 8), stone)
  palaceBody.position.y = 2.5
  const palaceRoof = new THREE.Mesh(new THREE.ConeGeometry(11, 2.2, 4), stone)
  palaceRoof.rotation.y = Math.PI / 4
  palaceRoof.position.y = 6.1
  louvre.add(palaceBody, palaceRoof)
  louvre.position.set(-25, 0.42, -20)

  const pyramid = register(
    new THREE.Mesh(new THREE.ConeGeometry(4.6, 5.5, 4), glass),
    'louvre-glass-pyramid',
  )
  pyramid.rotation.y = Math.PI / 4
  pyramid.position.set(-10, 3.2, -19)

  const promenade = register(new THREE.Group(), 'paris-art-promenade')
  for (const z of [-42, -28]) {
    const path = new THREE.Mesh(new THREE.BoxGeometry(100, 0.18, 2.4), stone)
    path.position.set(0, 0.52, z)
    promenade.add(path)
  }

  const trees = register(new THREE.Group(), 'paris-street-trees')
  for (let index = 0; index < 18; index += 1) {
    const tree = new THREE.Group()
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.35, 3.2, 6),
      new THREE.MeshStandardMaterial({ color: 0x79543d }),
    )
    trunk.position.y = 1.6
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(1.3, 7, 5),
      new THREE.MeshStandardMaterial({ color: index % 2 ? 0x4f9658 : 0x68a95f }),
    )
    crown.scale.set(0.78, 1.25, 0.78)
    crown.position.y = 4
    tree.position.set(-45 + index * 5.3, 0.42, index % 2 ? -26 : -44)
    tree.add(trunk, crown)
    trees.add(tree)
  }

  root.add(ground, seine, louvre, pyramid, promenade, trees)
  return {
    root,
    update(elapsedGameSeconds) {
      water.opacity = 0.88 + Math.sin(elapsedGameSeconds * 0.5) * 0.04
    },
    dispose() {
      root.removeFromParent()
    },
  }
}

export const PARIS_THEME_SAMPLE = {
  id: 'paris-sample',
  version: 1,
  branding: {
    cityName: '巴黎样例',
    gameTitle: '小小乐园经理',
    sceneAriaLabel: '巴黎主题设计样例三维场景',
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
        ...SEINE_CELLS.map((coordinate) => ({ coordinate, terrain: 'water' as const })),
        ...LOUVRE_CELLS.map((coordinate) => ({ coordinate, terrain: 'protected' as const })),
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
      initialPosition: [74, 70, 74],
      initialTarget: [0, 0, 0],
      viewHeight: 76,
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
    ],
    ambientElements: [
      { id: 'seine-river', name: '塞纳河', kind: 'water' },
      { id: 'paris-art-promenade', name: '塞纳河艺术步道', kind: 'promenade' },
      { id: 'paris-street-trees', name: '巴黎街道园林', kind: 'vegetation' },
    ],
    protectedZones: [{ id: 'louvre-zone', name: '卢浮宫保护区', cells: LOUVRE_CELLS }],
  },
  createWorld: createParisConceptWorld,
  facilities: PARIS_FACILITIES,
  models: {
    facilityModelKeys: Object.values(FACILITY_DEFINITIONS).map(({ modelKey }) => modelKey),
  },
  missions: {
    definitions: PARIS_MISSIONS,
    initialUnlockedFacilityIds: ['carousel'],
    referencedFacilityIds: Object.keys(FACILITY_DEFINITIONS),
  },
  events: PARIS_EVENTS,
  initialState: {
    layoutVersion: 1,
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
    cameraFocusTargetId: 'louvre-glass-pyramid',
    guide: { targetId: 'paris-art-carousel', approachRoad: { x: 22, y: 40 } },
    minimumBuildableRatio: 0.6,
  },
} as const satisfies ThemePack
