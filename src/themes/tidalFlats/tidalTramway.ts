import * as THREE from 'three'

import type { FerryLink } from '../../domain/world/RoadNetwork'
import type { GridCoordinate } from '../../domain/world/MapGrid'
import { createRandom } from './tidalCreeks'
import { inWindbreak } from './tidalFlora'
import { Kit, createTideUniforms, tideMarkedMaterial } from './tidalKit'
import type { TideState } from './tidalTide'
import {
  GROUND_Y,
  TIDAL_GRID,
  TRAM_X,
  cellCentre,
  isletBuildable,
  tidalHeight,
  tidalTerrainAt,
} from './tidalTerrain'

/**
 * 上岛小火车（T7）：海堤后的草地上一个站、礁石小岛岛顶一个站，中间一条架在泥滩上方的
 * 直线栈桥，一列两节的小火车来回跑。
 *
 * 为什么不是船：海堤到小岛隔着约 110 米盐沼和泥滩，盐沼连最高潮都淹不到，船开不过去。
 * 游客这一段走的是和珊瑚群岛渡轮同一套 `FerryLink`：两头的站台格算"码头"，坐车的时候
 * 人不画（`VisitorRenderer`），到站再出现。栈桥高出最高潮，任何潮位都能通行。
 *
 * 站台格由地形现算：线路那一列（`TRAM_X`）上，林带北边第一块可建草地、岛顶最北的一块
 * 可建地。两格都记成受保护（不能在上面盖东西），旁边的可建格修路接过来就通了。
 */

/** 线路那一列的格子 x。 */
const TRAM_COLUMN = Math.round((TRAM_X - TIDAL_GRID.originWorldX) / TIDAL_GRID.cellSize - 0.5)

function stations(): { home: GridCoordinate; islet: GridCoordinate } {
  let home: GridCoordinate | undefined
  let islet: GridCoordinate | undefined
  for (let y = 0; y < TIDAL_GRID.height; y++) {
    const [x, z] = cellCentre(TRAM_COLUMN, y)
    if (!islet && isletBuildable(x, z)) islet = { x: TRAM_COLUMN, y }
  }
  // 海堤往北（陆地方向）找：先穿过林带，林带以北第一块可建格。
  for (let y = TIDAL_GRID.height - 1; y >= 0 && !home; y--) {
    const [x, z] = cellCentre(TRAM_COLUMN, y)
    if (z > 0) continue
    const [, zNorth] = cellCentre(TRAM_COLUMN, y + 1)
    if (
      tidalTerrainAt(x, z) === 'buildable' &&
      !inWindbreak(x, z) &&
      inWindbreak(TRAM_X, zNorth + 0.6)
    )
      home = { x: TRAM_COLUMN, y }
  }
  if (!home || !islet) throw new Error('潮汐滩涂：找不到小火车站台格')
  return { home, islet }
}

export const TRAM_STATIONS = stations()

const homeZ = cellCentre(TRAM_STATIONS.home.x, TRAM_STATIONS.home.y)[1]
const isletZ = cellCentre(TRAM_STATIONS.islet.x, TRAM_STATIONS.islet.y)[1]

/** 轨面高度：两头都正好落在 `GROUND_Y` 的地面上，中间架在桩上。 */
const DECK_TOP = GROUND_Y + 0.28
/** 小火车车速（世界单位/秒）与两头停站时间。 */
export const TRAM_SPEED = 4.5
export const TRAM_DWELL = 6
/** 游客上下车多算的几秒。 */
const BOARDING_SECONDS = 4

export const TRAM_LENGTH = isletZ - homeZ

export function tramFerryLink(): FerryLink {
  return {
    id: 'tidal-flats-tram',
    from: { ...TRAM_STATIONS.home },
    to: { ...TRAM_STATIONS.islet },
    seconds: TRAM_LENGTH / TRAM_SPEED + BOARDING_SECONDS,
  }
}

/** 列车本地坐标里车尾（北端）与车头（南端）的 z。 */
const TRAIN_TAIL = -3.6
const TRAIN_HEAD = 2.6
/** 停站时列车原点的世界 z：海堤站车尾顶着站台北沿，岛上站车头顶着站台南沿。 */
const HOME_ORIGIN = homeZ - 0.9 - TRAIN_TAIL
const ISLET_ORIGIN = isletZ + 0.9 - TRAIN_HEAD

/**
 * 小火车此刻在哪（列车原点的世界 z）：0～停站在海堤站，然后南下，再在岛上停站，再
 * 北上。起步、进站用 smoothstep 时间缓冲。
 */
export function tramPose(t: number): { z: number; docked: boolean; speed: number } {
  const leg = TRAM_LENGTH / TRAM_SPEED
  const period = 2 * (leg + TRAM_DWELL)
  const s = ((t % period) + period) % period
  let u: number
  if (s < TRAM_DWELL) u = 0
  else if (s < TRAM_DWELL + leg) u = (s - TRAM_DWELL) / leg
  else if (s < 2 * TRAM_DWELL + leg) u = 1
  else u = 1 - (s - 2 * TRAM_DWELL - leg) / leg
  const eased = u * u * (3 - 2 * u)
  const docked = u === 0 || u === 1
  return {
    z: HOME_ORIGIN + eased * (ISLET_ORIGIN - HOME_ORIGIN),
    docked,
    speed: docked ? 0 : ((ISLET_ORIGIN - HOME_ORIGIN) / leg) * 6 * u * (1 - u),
  }
}

const WOOD = 0x8c8478
const SLEEPER = 0x5f554b
const STEEL = 0x6b6e70
const ROOF = 0xa3303a
const CREAM = 0xefe9dc
const TEAL = 0x4e7a74
const DARK = 0x2f3236

/** 栈桥：桥面、枕木、两条轨、栏杆，泥滩上每 5 单位一组桩架（桩脚有高潮水渍线）。 */
function buildTrestle(kit: Kit, wood: THREE.Material, paint: THREE.Material, random: () => number) {
  // 两头只铺到站台格的边上（格子 2 宽，再往外是玩家的可建格）。
  const z0 = homeZ - 0.9,
    z1 = isletZ + 0.9
  const length = z1 - z0
  const mid = (z0 + z1) / 2
  kit.box(wood, [TRAM_X, DECK_TOP - 0.13, mid], [2.2, 0.26, length], 0, WOOD, 0.03)
  for (let z = z0 + 0.35; z < z1; z += 0.7)
    kit.box(wood, [TRAM_X, DECK_TOP + 0.04, z], [1.7, 0.08, 0.26], 0, SLEEPER, 0.1)
  for (const side of [-0.5, 0.5])
    kit.box(paint, [TRAM_X + side, DECK_TOP + 0.13, mid], [0.08, 0.1, length], 0, STEEL, 0)
  // 桩架与栏杆只在离开地面的那一段。
  const lifted = (z: number) => tidalHeight(TRAM_X, z) < GROUND_Y - 0.35
  for (let z = z0 + 2.5; z < z1 - 1; z += 5) {
    if (!lifted(z)) continue
    const ground = Math.min(tidalHeight(TRAM_X - 0.9, z), tidalHeight(TRAM_X + 0.9, z))
    const foot = ground - 0.4
    for (const side of [-0.9, 0.9])
      kit.rod(
        wood,
        new THREE.Vector3(TRAM_X + side, foot, z),
        new THREE.Vector3(TRAM_X + side * 0.92, DECK_TOP - 0.26, z),
        0.13,
        WOOD,
        6,
        0.1,
      )
    // 横梁与一道斜撑（高的桩架才要）。
    kit.box(wood, [TRAM_X, DECK_TOP - 0.36, z], [2.3, 0.2, 0.26], 0, WOOD, 0.06)
    if (DECK_TOP - ground > 1.6) {
      const flip = random() < 0.5 ? -1 : 1
      kit.rod(
        wood,
        new THREE.Vector3(TRAM_X - 0.85 * flip, ground + 0.3, z),
        new THREE.Vector3(TRAM_X + 0.85 * flip, DECK_TOP - 0.5, z),
        0.06,
        WOOD,
        5,
        0.1,
      )
    }
  }
  for (let z = z0 + 1.25; z < z1; z += 2.5) {
    if (!lifted(z)) continue
    for (const side of [-1.05, 1.05])
      kit.box(wood, [TRAM_X + side, DECK_TOP + 0.36, z], [0.1, 0.72, 0.1], 0, WOOD, 0.08)
  }
  // 扶手：连续的两条，只盖住架空段。
  let a: number | null = null
  const rails: [number, number][] = []
  for (let z = z0; z <= z1; z += 0.5) {
    if (lifted(z) && a === null) a = z
    if (!lifted(z) && a !== null) {
      rails.push([a, z])
      a = null
    }
  }
  if (a !== null) rails.push([a, z1])
  for (const [ra, rb] of rails)
    for (const side of [-1.05, 1.05])
      kit.box(
        wood,
        [TRAM_X + side, DECK_TOP + 0.74, (ra + rb) / 2],
        [0.12, 0.08, rb - ra],
        0,
        WOOD,
        0.04,
      )
}

/**
 * 站台：铺地 + 四根柱子的红顶小棚 + 屋脊上的站牌。整座都收在站台那一格（2×2）里，
 * 不伸进旁边玩家能盖东西的格子。
 */
function buildStation(kit: Kit, paint: THREE.Material, wood: THREE.Material, z: number) {
  kit.box(wood, [TRAM_X, GROUND_Y + 0.05, z], [1.9, 0.1, 1.9], 0, 0xb9ad98, 0.03)
  for (const dx of [-0.86, 0.86])
    for (const dz of [-0.86, 0.86])
      kit.box(paint, [TRAM_X + dx, GROUND_Y + 1.35, z + dz], [0.12, 2.6, 0.12], 0, CREAM, 0.02)
  for (const side of [-1, 1]) {
    const m = new THREE.Matrix4()
      .makeRotationZ(side * -0.32)
      .setPosition(TRAM_X + side * 0.5, GROUND_Y + 2.82, z)
    kit.add(paint, new THREE.BoxGeometry(1.06, 0.1, 1.96), m, ROOF, 0.03)
  }
  // 站牌：屋脊上一块海青底的小牌子，从南北两边都看得到。
  kit.box(paint, [TRAM_X, GROUND_Y + 3.25, z], [1.1, 0.42, 0.08], 0, TEAL, 0.02)
  kit.box(paint, [TRAM_X, GROUND_Y + 3.25, z], [0.7, 0.16, 0.1], 0, CREAM, 0)
}

/**
 * 小火车：一节小机车 + 一节敞篷客车。米白车身、海青腰线、碱蓬红车顶——都是本主题色板里的
 * 颜色。车头朝南（+z）。
 */
function buildTrain(kit: Kit, paint: THREE.Material) {
  const y = DECK_TOP + 0.2
  // 机车（前，z 0～2.6）。
  kit.box(paint, [0, y + 0.18, 1.3], [1.4, 0.28, 2.6], 0, DARK, 0.02)
  kit.box(paint, [0, y + 0.75, 1.8], [1.2, 0.85, 1.4], 0, TEAL, 0.03)
  kit.box(paint, [0, y + 1.0, 0.55], [1.35, 1.35, 1.1], 0, CREAM, 0.02)
  kit.box(paint, [0, y + 1.75, 0.55], [1.5, 0.14, 1.3], 0, ROOF, 0.02)
  kit.box(paint, [0, y + 1.15, 1.12], [1.0, 0.5, 0.04], 0, 0x91b4be, 0)
  kit.rod(
    paint,
    new THREE.Vector3(0, y + 1.15, 2.15),
    new THREE.Vector3(0, y + 1.7, 2.15),
    0.14,
    DARK,
    8,
    0,
  )
  kit.box(paint, [0, y + 0.75, 2.52], [0.36, 0.26, 0.06], 0, 0xffe2a0, 0)
  // 敞篷客车（后，z -3.6～-0.4）：底盘、三排长椅、四根柱子撑一个红顶。
  kit.box(paint, [0, y + 0.18, -2], [1.4, 0.28, 3.2], 0, DARK, 0.02)
  kit.box(paint, [0, y + 0.48, -2], [1.5, 0.34, 3.2], 0, TEAL, 0.03)
  for (const dz of [-3, -2, -1]) kit.box(paint, [0, y + 0.8, dz], [1.3, 0.12, 0.5], 0, CREAM, 0.04)
  for (const dx of [-0.66, 0.66])
    for (const dz of [-3.45, -0.55])
      kit.box(paint, [dx, y + 1.3, dz], [0.08, 1.3, 0.08], 0, CREAM, 0)
  kit.box(paint, [0, y + 2.0, -2], [1.5, 0.12, 3.4], 0, ROOF, 0.02)
  // 车轮：每节四个。
  for (const zc of [0.4, 2.2, -3.1, -0.9])
    for (const side of [-0.62, 0.62]) {
      const m = new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(side, y + 0.02, zc)
      kit.add(paint, new THREE.CylinderGeometry(0.24, 0.24, 0.12, 10), m, DARK, 0)
    }
}

export interface TidalTramway {
  group: THREE.Group
  update(state: TideState, time: number): void
  dispose(): void
}

export function createTidalTramway(): TidalTramway {
  const uniforms = createTideUniforms()
  const wood = tideMarkedMaterial('栈桥木', uniforms)
  const paint = new THREE.MeshStandardMaterial({
    name: '小火车漆面',
    vertexColors: true,
    roughness: 0.55,
    flatShading: true,
  })
  const group = new THREE.Group()
  group.name = '上岛小火车'
  group.userData.sceneElementId = 'tidal-flats-tramway'

  const kit = new Kit(createRandom(7171))
  // 栈桥与站台全用一个材质（站台在高潮线以上，水渍线不会出现），整座一次绘制。
  buildTrestle(kit, wood, wood, createRandom(7172))
  buildStation(kit, wood, wood, homeZ)
  buildStation(kit, wood, wood, isletZ)
  group.add(...kit.build('栈桥'))

  const trainKit = new Kit(createRandom(7173))
  buildTrain(trainKit, paint)
  const train = new THREE.Group()
  train.name = '小火车'
  train.add(...trainKit.build('小火车'))
  group.add(train)

  return {
    group,
    update(state, time) {
      uniforms.tfTide.value = state.level
      uniforms.tfTime.value = time
      const pose = tramPose(time)
      train.position.set(TRAM_X, 0, pose.z)
      // 一点点颠簸：只在走的时候。
      train.position.y = pose.speed > 0 ? Math.sin(time * 18) * 0.012 * Math.min(1, pose.speed) : 0
    },
    dispose() {
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose()
      })
      wood.dispose()
      paint.dispose()
    },
  }
}
