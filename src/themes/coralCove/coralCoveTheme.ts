import type { ThemePack } from '../types'
import { ATOLL_LAGOON_THEME } from '../atollLagoon/atollLagoonTheme'
import { CORAL_COVE_LANDMARKS } from './coralCoveLandmarks'
import { createCoralCoveWorld } from './createCoralCoveWorld'
import { islandHeight } from './coveGeometry'
import type { CellTerrainOverride } from '../../domain/world/MapGrid'
import { MISSION_METRICS } from '../../domain/missions/TutorialMissionSystem'

const terrainOverrides: CellTerrainOverride[] = []
for (let y = 0; y < 48; y++) {
  for (let x = 0; x < 48; x++) {
    if (islandHeight(x - 23.5, y - 23.5) < 0.3) {
      terrainOverrides.push({ coordinate: { x, y }, terrain: 'water' })
    }
  }
}

/** Editor-only scenic study. No production save slot or gameplay launch entry. */
export const CORAL_COVE_THEME: ThemePack = {
  id: 'coral-cove',
  version: 1,
  branding: {
    cityName: '珊瑚秘湾 · 在建',
    gameTitle: '珊瑚秘湾',
    sceneAriaLabel: '珊瑚秘湾独立海岛场景',
    tutorialCompleteMessage: '在浅湾与椰林之间，慢慢发现海岛。',
  },
  world: {
    mapGrid: {
      width: 48,
      height: 48,
      cellSize: 1,
      originWorldX: -24,
      originWorldZ: -24,
      buildableRadius: 48,
      terrainOverrides,
    },
    entrance: { x: 24, y: 26 },
    environment: {
      groundSurfaceY: 1.35,
      waterLevel: 0,
      backgroundColor: 0x086b89,
      fogNear: 100,
      fogFar: 240,
    },
    camera: {
      boundary: 32,
      // Orthographic framing is unchanged; the longer boom keeps the lower
      // frustum above sea level when orbiting toward the allowed low angle.
      initialPosition: [58, 68, 86],
      initialTarget: [0, 0, 1],
      viewHeight: 36,
      minPolarAngleDegrees: 24,
      maxPolarAngleDegrees: 75,
      minZoom: 0.6,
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
      { id: 'cove-reef-west', name: '西湾珊瑚花园', kind: 'natural' },
      { id: 'cove-reef-east', name: '东湾珊瑚花园', kind: 'natural' },
      { id: 'cove-reef-south', name: '南湾珊瑚花园', kind: 'natural' },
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
  facilities: ATOLL_LAGOON_THEME.facilities,
  models: ATOLL_LAGOON_THEME.models,
  // Drafts share the ThemePack contract. A single observation guide is useful
  // for a future launch; the editor itself does not run missions or economy.
  missions: {
    definitions: [
      {
        id: 'cove-look-around',
        title: '慢慢看看珊瑚秘湾',
        rewardLabel: '继续自由观察',
        reward: { coins: 0 },
        objectives: [
          {
            id: 'cove-look-closer',
            label: '缩放镜头看看浅湾与木码头',
            metric: MISSION_METRICS.cameraZoomed,
            target: 1,
          },
        ],
      },
    ],
    initialUnlockedFacilityIds: Object.keys(ATOLL_LAGOON_THEME.facilities.definitions),
    referencedFacilityIds: [],
  },
  events: ATOLL_LAGOON_THEME.events,
  extensions: [],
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
    layoutVersion: 1,
    coins: 500,
    cleanliness: 90,
    roads: [{ x: 24, y: 26 }],
    facilities: [],
    cameraFocusTargetId: 'cove-cottage',
    guide: { targetId: 'cove-cottage', approachRoad: { x: 24, y: 26 } },
    minimumBuildableRatio: 0.6,
  },
}
