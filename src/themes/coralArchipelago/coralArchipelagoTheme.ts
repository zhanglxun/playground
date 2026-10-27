import { WATER_FACILITY_DEFINITIONS, WATER_FACILITY_IDS } from '../../data/waterFacilities'
import { withWaterFacilities } from '../withWaterFacilities'
import type { LandmarkPlacement, ThemePack } from '../types'
import { ATOLL_LAGOON_THEME } from '../atollLagoon/atollLagoonTheme'
import { CORAL_COVE_THEME } from '../coralCove/coralCoveTheme'
import type { CellTerrainOverride, GridCoordinate } from '../../domain/world/MapGrid'
import { MISSION_METRICS } from '../../domain/missions/TutorialMissionSystem'
import {
  ARCHIPELAGO_LAYOUT,
  GROUND_Y,
  findIsland,
  islandSurfaceHeight,
  type ArchipelagoLayout,
} from './archipelagoGeometry'
import { createCoralArchipelagoWorld } from './createCoralArchipelagoWorld'
import { CORAL_ARCHIPELAGO_LANDMARKS } from './coralArchipelagoLandmarks'

const facilities = withWaterFacilities(ATOLL_LAGOON_THEME.facilities)

/** 建造格只覆盖建造岛；别的岛与海面是格网外的场景层（同珊瑚秘湾副岛）。 */
const GRID_SIZE = 84

/** 建造岛的格网：低于 0.3 的格子（沙滩坡下沿与水面）一律不可建。 */
export function archipelagoBuildGrid(layout: ArchipelagoLayout) {
  const build = findIsland(layout, 'build')
  const originWorldX = Math.round(build.center[0]) - GRID_SIZE / 2
  const originWorldZ = Math.round(build.center[1]) - GRID_SIZE / 2
  const isLand = (x: number, y: number) =>
    islandSurfaceHeight(build, originWorldX + x + 0.5, originWorldZ + y + 0.5) >= 0.3
  const terrainOverrides: CellTerrainOverride[] = []
  for (let y = 0; y < GRID_SIZE; y++)
    for (let x = 0; x < GRID_SIZE; x++)
      if (!isLand(x, y)) terrainOverrides.push({ coordinate: { x, y }, terrain: 'water' })

  // 入口在朝向默认镜头（+x, +z）的岸边：取离那一侧岸外一点最近的陆地格，
  // 不手写坐标——翡翠孤峰手写的入口曾落在沙滩坡上被判为不可建。
  const towardCamera = [0.57, 0.82] as const
  const reach = build.radius * 1.4
  const goal = [
    build.center[0] + towardCamera[0] * reach,
    build.center[1] + towardCamera[1] * reach,
  ]
  let entrance: GridCoordinate = { x: GRID_SIZE / 2, y: GRID_SIZE / 2 }
  let best = Infinity
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (!isLand(x, y)) continue
      const distance = Math.hypot(
        originWorldX + x + 0.5 - goal[0]!,
        originWorldZ + y + 0.5 - goal[1]!,
      )
      if (distance < best) {
        best = distance
        entrance = { x, y }
      }
    }
  }
  return { originWorldX, originWorldZ, terrainOverrides, entrance }
}

function createArchipelagoTheme(
  id: string,
  layout: ArchipelagoLayout,
  landmarks: readonly LandmarkPlacement[],
): ThemePack {
  const grid = archipelagoBuildGrid(layout)
  const build = findIsland(layout, 'build')
  const target = [build.center[0], 0, build.center[1]] as const
  return {
    id,
    version: 1,
    branding: {
      cityName: '珊瑚群岛',
      gameTitle: '珊瑚群岛',
      sceneAriaLabel: '珊瑚群岛',
      tutorialCompleteMessage: '海上散落着几座小岛，开船去看看。',
    },
    world: {
      mapGrid: {
        width: GRID_SIZE,
        height: GRID_SIZE,
        cellSize: 1,
        originWorldX: grid.originWorldX,
        originWorldZ: grid.originWorldZ,
        buildableRadius: GRID_SIZE,
        terrainOverrides: grid.terrainOverrides,
      },
      entrance: grid.entrance,
      environment: {
        groundSurfaceY: GROUND_Y,
        waterLevel: 0,
        backgroundColor: 0x0b5872,
        fogNear: 160,
        fogFar: 420,
      },
      camera: {
        boundary: 130,
        // 与珊瑚秘湾同一方向（从 +x, +z 看），画幅放宽到 75，缩到 0.45 能看见整片群岛。
        // 正交镜头缩放不改机位距离，所以吊臂要够长：缩到最小时视野半高约 83，
        // 吊臂短于 半高×cot(仰角) 画面底部的海床就落到镜头身后被裁掉（灰模第一版
        // 照抄珊瑚秘湾的 123 时就是这样）。另一头，吊臂 + 半高×cot(仰角) 不能超过
        // 远裁剪面 400（`ParkCameraController`），所以俯角上限收到 65°。
        initialPosition: [target[0] + 94.5, 111, target[2] + 138.5],
        initialTarget: target,
        viewHeight: 75,
        minPolarAngleDegrees: 24,
        maxPolarAngleDegrees: 65,
        minZoom: 0.45,
        maxZoom: 4,
      },
      landmarks,
    },
    scene: {
      landmarks: [
        { id: 'archipelago-build', name: '建造岛', kind: 'natural' },
        { id: 'archipelago-palm-crown', name: '椰冠岛', kind: 'natural' },
        { id: 'archipelago-bird', name: '鸟岛', kind: 'natural' },
        { id: 'archipelago-lookout', name: '瞭望岛', kind: 'natural' },
        { id: 'archipelago-reef-rocks', name: '礁石滩', kind: 'natural' },
        { id: 'archipelago-sandbar', name: '漂流沙洲', kind: 'natural' },
      ],
      ambientElements: [
        { id: 'archipelago-seabed', name: '沙晕浅滩、礁坪与断崖', kind: 'promenade' },
        { id: 'archipelago-water', name: '群岛海面', kind: 'water' },
        { id: 'archipelago-foam', name: '环岛岸浪', kind: 'water' },
      ],
      protectedZones: [],
    },
    createWorld: createCoralArchipelagoWorld(layout),
    facilities,
    models: {
      ...ATOLL_LAGOON_THEME.models,
      facilityModelKeys: [
        ...ATOLL_LAGOON_THEME.models.facilityModelKeys,
        ...WATER_FACILITY_IDS.map((key) => WATER_FACILITY_DEFINITIONS[key].modelKey),
      ],
    },
    missions: {
      definitions: [
        {
          id: 'archipelago-look-around',
          title: '珊瑚群岛：看看这片海',
          rewardLabel: '继续自由观察',
          reward: { coins: 0 },
          objectives: [
            {
              id: 'archipelago-look-closer',
              label: '滚轮缩放；左键平移，按住 Shift 拖动旋转',
              metric: MISSION_METRICS.cameraZoomed,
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
      zonePacks: ATOLL_LAGOON_THEME.content!.zonePacks.map((zone) => ({ ...zone, scope: id })),
    },
    // 天色与光照沿用珊瑚秘湾：本主题的水色要和它同一家。
    weatherPalette: CORAL_COVE_THEME.weatherPalette,
    initialState: {
      layoutVersion: 1,
      coins: 500,
      cleanliness: 90,
      roads: [grid.entrance],
      facilities: [],
      cameraFocusTargetId: 'archipelago-build',
      guide: { targetId: 'archipelago-build', approachRoad: grid.entrance },
      minimumBuildableRatio: 0.6,
    },
  }
}

export const CORAL_ARCHIPELAGO_THEME = createArchipelagoTheme(
  'coral-archipelago',
  ARCHIPELAGO_LAYOUT,
  CORAL_ARCHIPELAGO_LANDMARKS,
)
