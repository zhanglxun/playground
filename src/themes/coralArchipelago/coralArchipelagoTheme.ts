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
  archipelagoHeight,
  findIsland,
  islandSurfaceHeight,
  type ArchipelagoLayout,
} from './archipelagoGeometry'
import { createCoralArchipelagoWorld } from './createCoralArchipelagoWorld'
import { CORAL_ARCHIPELAGO_LANDMARKS } from './coralArchipelagoLandmarks'
import { archipelagoBuildFootprints } from './archipelagoScenery'

const facilities = withWaterFacilities(ATOLL_LAGOON_THEME.facilities)

/**
 * 格网以建造岛为中心，但要把**每座岛的陆地**都包进来。
 *
 * 两条约束来自水上设施的远足航线（`rendering/facilities/facilityWaterfront.ts`）：
 * - 它把**格网外一律当水**。灰模第一版格网只盖建造岛（84×84），快艇会把椰冠岛、
 *   漂流沙洲当海面直接开过去；
 * - 绕行弧线的圆心取**格网中心**。格网若按整片群岛居中，快艇绕的是群岛中间的一片海，
 *   而不是沿建造岛的海岸。
 *
 * 所以格网中心 = 建造岛中心，往外扩到最远的鸟岛、礁石滩也在格内：建造岛陆地可建，
 * 别的岛陆地记为背景（不可建、也不是水），其余是水。224×270 格（cellSize 1，与珊瑚
 * 秘湾同一设施尺度），绝大部分是水，只在放置与解析航线时查表。
 */
const GRID_WIDTH = 224
const GRID_HEIGHT = 270

/**
 * 建造岛低于 0.3 的格子（沙滩坡下沿）不可建，与珊瑚秘湾一致；布景压住的格子
 * （小屋花园一组、岸边椰树树干、码头落地段，见 `archipelagoBuildFootprints`）记为背景。
 */
export function archipelagoBuildGrid(layout: ArchipelagoLayout) {
  const build = findIsland(layout, 'build')
  const originWorldX = Math.round(build.center[0]) - GRID_WIDTH / 2
  const originWorldZ = Math.round(build.center[1]) - GRID_HEIGHT / 2
  const worldX = (x: number) => originWorldX + x + 0.5
  const worldZ = (y: number) => originWorldZ + y + 0.5
  const footprints = archipelagoBuildFootprints(layout)
  const isScenery = (x: number, y: number) =>
    footprints.some(
      (footprint) =>
        Math.hypot(worldX(x) - footprint.x, worldZ(y) - footprint.z) < footprint.radius,
    )
  const isLand = (x: number, y: number) =>
    islandSurfaceHeight(build, worldX(x), worldZ(y)) >= 0.3 && !isScenery(x, y)
  const terrainOverrides: CellTerrainOverride[] = []
  for (let y = 0; y < GRID_HEIGHT; y++)
    for (let x = 0; x < GRID_WIDTH; x++) {
      if (isLand(x, y)) continue
      const dry = archipelagoHeight(layout, worldX(x), worldZ(y)) > 0 || isScenery(x, y)
      terrainOverrides.push({ coordinate: { x, y }, terrain: dry ? 'background' : 'water' })
    }

  // 入口在朝向默认镜头（+x, +z）的岸边：取离那一侧岸外一点最近的陆地格，
  // 不手写坐标——翡翠孤峰手写的入口曾落在沙滩坡上被判为不可建。
  const towardCamera = [0.57, 0.82] as const
  const reach = build.radius * 1.4
  const goal = [
    build.center[0] + towardCamera[0] * reach,
    build.center[1] + towardCamera[1] * reach,
  ]
  let entrance: GridCoordinate = { x: 0, y: 0 }
  let best = Infinity
  for (let y = 0; y < GRID_HEIGHT; y++) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      if (!isLand(x, y)) continue
      const distance = Math.hypot(worldX(x) - goal[0]!, worldZ(y) - goal[1]!)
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
        width: GRID_WIDTH,
        height: GRID_HEIGHT,
        cellSize: 1,
        originWorldX: grid.originWorldX,
        originWorldZ: grid.originWorldZ,
        buildableRadius: GRID_WIDTH,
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
        { id: 'archipelago-build', name: '建造岛：木码头、橙瓦小屋与花园', kind: 'natural' },
        { id: 'archipelago-palm-crown', name: '椰冠岛：椰林穹顶', kind: 'natural' },
        { id: 'archipelago-bird', name: '鸟岛：草丘、裸岩与浮木', kind: 'natural' },
        { id: 'archipelago-lookout', name: '瞭望岛：瞭望台与小屋', kind: 'natural' },
        { id: 'archipelago-reef-rocks', name: '礁石滩：淡紫礁石与渔屋', kind: 'natural' },
        { id: 'archipelago-sandbar', name: '漂流沙洲：两棵倒伏椰树', kind: 'natural' },
        { id: 'archipelago-boat', name: '小艇与巡游航线', kind: 'infrastructure' },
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
            {
              id: 'archipelago-drive',
              label: '按住右键驶向鼠标；或 W 前进、S 减速/倒车、A/D 转向',
              metric: 'archipelago:driven',
              target: 1,
            },
            {
              id: 'archipelago-stop',
              label: 'Space 刹停；镜头会跟着小艇，左键拖动就放开，点「回到小艇」再跟上',
              metric: 'archipelago:stopped',
              target: 1,
            },
            {
              id: 'archipelago-dock',
              label: '慢慢靠近任意一座岛，按 Enter 停靠',
              metric: 'archipelago:docked',
              target: 1,
            },
            {
              id: 'archipelago-cast',
              label: '在白色涟漪圈旁停船，按 F 抛竿（力度条走到绿色那段最准）',
              metric: 'archipelago:cast',
              target: 1,
            },
            {
              id: 'archipelago-catch',
              label: '浮标沉下去就按 F 提竿；按住 F 收线，张力到红色就松手',
              metric: 'archipelago:caught',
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
