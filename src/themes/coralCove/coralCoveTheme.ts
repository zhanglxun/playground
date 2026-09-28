import { WATER_FACILITY_DEFINITIONS, WATER_FACILITY_IDS } from '../../data/waterFacilities'
import { withWaterFacilities } from '../withWaterFacilities'
import type { ThemePack } from '../types'
import { ATOLL_LAGOON_THEME } from '../atollLagoon/atollLagoonTheme'
import { CORAL_COVE_LANDMARKS } from './coralCoveLandmarks'
import { createCoralCoveWorld } from './createCoralCoveWorld'
import { islandHeight } from './coveGeometry'
import type { CellTerrainOverride } from '../../domain/world/MapGrid'
import { MISSION_METRICS } from '../../domain/missions/TutorialMissionSystem'
import { CORAL_COVE_JETTY_ENTRANCE, CORAL_COVE_SAVE_MIGRATIONS } from './coralCoveSaveMigrations'

const facilities = withWaterFacilities(ATOLL_LAGOON_THEME.facilities)

const terrainOverrides: CellTerrainOverride[] = []
for (let y = 0; y < 96; y++) {
  for (let x = 0; x < 96; x++) {
    if (islandHeight(x - 47.5, y - 47.5) < 0.3) {
      terrainOverrides.push({ coordinate: { x, y }, terrain: 'water' })
    }
  }
}

/** Standard buildable theme, with a small island footprint and optional boat controls. */
export const CORAL_COVE_THEME: ThemePack = {
  id: 'coral-cove',
  version: 2,
  branding: {
    cityName: '珊瑚秘湾',
    gameTitle: '珊瑚秘湾',
    sceneAriaLabel: '珊瑚秘湾独立海岛场景',
    tutorialCompleteMessage: '在浅湾与椰林之间，慢慢发现海岛。',
  },
  world: {
    mapGrid: {
      width: 96,
      height: 96,
      cellSize: 1,
      originWorldX: -48,
      originWorldZ: -48,
      buildableRadius: 96,
      terrainOverrides,
    },
    // Island-side landing of the wood jetty: this puts the gate at the dock
    // without placing visitors or the entrance model out over open water.
    entrance: CORAL_COVE_JETTY_ENTRANCE,
    environment: {
      groundSurfaceY: 1.35,
      waterLevel: 0,
      backgroundColor: 0x086b89,
      fogNear: 100,
      fogFar: 240,
    },
    camera: {
      boundary: 52,
      // Orthographic framing is unchanged; the longer boom keeps the lower
      // frustum above sea level when orbiting toward the allowed low angle.
      initialPosition: [41, 68, 72.5],
      initialTarget: [-17, 0, -12.5],
      viewHeight: 60,
      minPolarAngleDegrees: 24,
      maxPolarAngleDegrees: 75,
      minZoom: 0.45,
      maxZoom: 4,
    },
    landmarks: CORAL_COVE_LANDMARKS,
  },
  scene: {
    landmarks: [
      { id: 'cove-cottage', name: '橙瓦小屋与藤蔓廊架', kind: 'architecture' },
      { id: 'cove-jetty', name: '绳栏木码头', kind: 'infrastructure' },
      { id: 'cove-palms', name: '弯月椰林', kind: 'natural' },
      { id: 'cove-garden', name: '沙径与花园', kind: 'natural' },
      { id: 'cove-plants-board', name: '公告牌高低花丛（可移动）', kind: 'natural' },
      { id: 'cove-plants-bench', name: '长椅前花丛（可移动）', kind: 'natural' },
      { id: 'cove-reef-west', name: '西湾珊瑚花园', kind: 'natural' },
      { id: 'cove-reef-east', name: '东湾珊瑚花园', kind: 'natural' },
      { id: 'cove-reef-south', name: '南湾珊瑚花园', kind: 'natural' },
      { id: 'cove-secondary', name: '错位椰林副岛', kind: 'natural' },
      { id: 'cove-lookout', name: '副岛瞭望塔与挂灯', kind: 'architecture' },
      { id: 'cove-reef-secondary', name: '副岛珊瑚生态带', kind: 'natural' },
      { id: 'cove-boat', name: '小艇与巡游航迹', kind: 'infrastructure' },
    ],
    ambientElements: [
      { id: 'cove-seabed', name: '沙洲与海床', kind: 'promenade' },
      { id: 'cove-water', name: '澄澈浅湾', kind: 'water' },
      { id: 'cove-foam', name: '细碎岸浪', kind: 'water' },
    ],
    protectedZones: [],
  },
  createWorld: createCoralCoveWorld,
  facilities,
  models: {
    ...ATOLL_LAGOON_THEME.models,
    facilityModelKeys: [
      ...ATOLL_LAGOON_THEME.models.facilityModelKeys,
      ...WATER_FACILITY_IDS.map((id) => WATER_FACILITY_DEFINITIONS[id].modelKey),
    ],
  },
  missions: {
    definitions: [
      {
        id: 'cove-look-around',
        title: '珊瑚秘湾：浏览与驾驶指南',
        rewardLabel: '继续自由观察',
        reward: { coins: 0 },
        objectives: [
          {
            id: 'cove-look-closer',
            label: '滚轮缩放；左键平移，按住 Shift 拖动旋转',
            metric: MISSION_METRICS.cameraZoomed,
            target: 1,
          },
          {
            id: 'cove-drive',
            label: '在场景中按住右键驶向鼠标；或 W 前进、S 减速/倒车、A/D 转向',
            metric: 'cove:driven',
            target: 1,
          },
          {
            id: 'cove-stop',
            label: 'Space 刹停；空闲 8 秒恢复双岛巡航，建设时驾驶暂停',
            metric: 'cove:stopped',
            target: 1,
          },
        ],
      },
    ],
    initialUnlockedFacilityIds: Object.keys(facilities.definitions),
    referencedFacilityIds: [],
  },
  events: ATOLL_LAGOON_THEME.events,
  extensions: [],
  content: {
    ...ATOLL_LAGOON_THEME.content!,
    zonePacks: ATOLL_LAGOON_THEME.content!.zonePacks.map((zone) => ({
      ...zone,
      scope: 'coral-cove',
    })),
  },
  weatherPalette: {
    ...ATOLL_LAGOON_THEME.weatherPalette,
    sky: {
      sunny: { day: 0x087c98, night: 0x09233c },
      cloudy: { day: 0x498f9d, night: 0x102a38 },
      rain: { day: 0x457b89, night: 0x132533 },
      fog: { day: 0x94bcbc, night: 0x243a49 },
    },
    fogRange: {
      sunny: { near: 2, far: 8 },
      cloudy: { near: 1, far: 6 },
      rain: { near: 0.5, far: 5 },
      fog: { near: 0, far: 3 },
    },
    sunIntensity: { sunny: 3.2, cloudy: 1.8, rain: 1.1, fog: 0.8 },
  },
  initialState: {
    layoutVersion: 2,
    coins: 500,
    cleanliness: 90,
    roads: [CORAL_COVE_JETTY_ENTRANCE],
    facilities: [],
    cameraFocusTargetId: 'cove-cottage',
    guide: { targetId: 'cove-cottage', approachRoad: CORAL_COVE_JETTY_ENTRANCE },
    minimumBuildableRatio: 0.6,
  },
  saveMigrations: CORAL_COVE_SAVE_MIGRATIONS,
}
