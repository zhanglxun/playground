import * as THREE from 'three'
import type { CellTerrainOverride, GridCoordinate } from '../../domain/world/MapGrid'
import type { LandmarkPlacement, ProtectedZone } from '../types'
import { jadeGroveTreeLayout } from './jadePeakFlora'
import { jadeOverwaterLayout } from './jadePeakOverwater'
import { JADE_PALM_GROVES } from './jadePeakPalmGroves'
import { jadeVolcanicRockClusters } from './jadePeakRocks'
import {
  JADE_GRID,
  cellCentre,
  jadeNaturalHeight,
  jadeTerrainAt,
  jadeTerrainOverrides,
} from './jadePeakTerrain'

/**
 * 生活节点的占地：小舍庭院、落在可建带上的椰树树干。庭院外石径可铺路覆盖。
 *
 * **唯一真相是地标局部坐标下的形状**，保护格由编辑器保存的地标数据现算——挪了小舍、保存、
 * 重载，保护格自动跟着走，不存在"模型挪了保护区没挪"的第二份数据。
 *
 * 规则：
 * - 格子只要有一个采样点落进形状就判保护（半个格子压在花坛上也是穿帮）；
 * - 陆上生活节点只把**本来可建**的格改成保护；
 * - 入口格永不保护。
 *
 * 另有一块"水岸障碍"（`jade-shore-obstacles`）：浮桥、水屋、滩坡上的椰树与渔家道具所在的
 * 水面/沙滩格。按原始地形识别这些障碍，局部修整后的地面也不能建穿实物；同时让水上设施的
 * 码头和航道（`resolveWaterfrontRoute`）绕开它们——否则码头会从独木舟上穿过、水上飞机
 * 会在水屋中间滑跑。同样由地标数据现算，挪了水屋，航道避让跟着走。
 */

/** 浮桥登岸点：Z 字桥的第一个节点（浮桥由地形推导，不是可移动地标）。 */
export function jadeLandingPoint(): THREE.Vector2 {
  return jadeOverwaterLayout().route[0]!.clone()
}

/** 小舍庭院在小舍局部坐标里的外框：房体、前廊、四角花坛、三棵椰树、庭院石阶。 */
export const COTTAGE_GROUNDS = { minX: -8.2, maxX: 8.6, minZ: -6.6, maxZ: 10.4 } as const
/** 庭院石阶的尽头（小舍局部坐标），石径从这里接出去。 */
export const COTTAGE_PATH_START = [0.2, 10.4] as const

type Placement = Pick<LandmarkPlacement, 'position' | 'rotationY' | 'scale'>

/** 地标局部 (x, z) → 世界 (x, z)，与 `placeLandmark` 相同的旋转约定。 */
export function landmarkToWorld(placement: Placement, lx: number, lz: number): THREE.Vector2 {
  const yaw = placement.rotationY ?? 0
  const scale = placement.scale ?? 1
  return new THREE.Vector2(
    placement.position[0] + (lx * Math.cos(yaw) + lz * Math.sin(yaw)) * scale,
    placement.position[2] + (-lx * Math.sin(yaw) + lz * Math.cos(yaw)) * scale,
  )
}

function worldToLandmark(placement: Placement, x: number, z: number): THREE.Vector2 {
  const yaw = placement.rotationY ?? 0
  const scale = placement.scale ?? 1
  const dx = (x - placement.position[0]) / scale,
    dz = (z - placement.position[2]) / scale
  return new THREE.Vector2(
    dx * Math.cos(yaw) - dz * Math.sin(yaw),
    dx * Math.sin(yaw) + dz * Math.cos(yaw),
  )
}

export function entranceWorld(entrance: GridCoordinate): THREE.Vector2 {
  const [x, z] = cellCentre(entrance.x, entrance.y)
  return new THREE.Vector2(x, z)
}

/**
 * 石径中线：从庭院石阶尽头弯到入口格旁边（停在入口格外 1.6，不压入口）。
 * 中段往外侧鼓一点，走成一条顺着海岸带的缓弧，而不是一根尺子画的直线。
 */
export function jadeStonePathPoints(
  start: THREE.Vector2,
  entrance: GridCoordinate,
): THREE.Vector2[] {
  const gate = entranceWorld(entrance)
  const end = gate.clone().addScaledVector(start.clone().sub(gate).normalize(), 1.6)
  const direction = end.clone().sub(start)
  const bulge = new THREE.Vector2(-direction.y, direction.x)
    .normalize()
    .multiplyScalar(direction.length() * 0.12)
  const control = start.clone().add(end).multiplyScalar(0.5).add(bulge)
  const points: THREE.Vector2[] = []
  const steps = Math.max(2, Math.ceil(direction.length() / 0.5))
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    points.push(
      start
        .clone()
        .multiplyScalar((1 - t) ** 2)
        .addScaledVector(control, 2 * t * (1 - t))
        .addScaledVector(end, t * t),
    )
  }
  return points
}

/**
 * 木栈道中线：入口格靠海一侧 → 登岸点。斜切下滩坡（控制点侧移），坡比 6.3:1 直冲下去像滑梯。
 */
export function jadeBoardwalkPoints(entrance: GridCoordinate): THREE.Vector2[] {
  const gate = entranceWorld(entrance)
  const landing = jadeLandingPoint()
  const start = gate.clone().addScaledVector(landing.clone().sub(gate).normalize(), 1.1)
  const direction = landing.clone().sub(start)
  const side = new THREE.Vector2(-direction.y, direction.x)
    .normalize()
    .multiplyScalar(direction.length() * 0.22)
  const control = start.clone().add(landing).multiplyScalar(0.5).add(side)
  const points: THREE.Vector2[] = []
  const steps = Math.max(2, Math.ceil(direction.length() / 0.34))
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    points.push(
      start
        .clone()
        .multiplyScalar((1 - t) ** 2)
        .addScaledVector(control, 2 * t * (1 - t))
        .addScaledVector(landing, t * t),
    )
  }
  return points
}

function distanceToPolyline(p: THREE.Vector2, points: readonly THREE.Vector2[]): number {
  let best = Infinity
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!,
      d = points[i + 1]!.clone().sub(a)
    const k = THREE.MathUtils.clamp(p.clone().sub(a).dot(d) / Math.max(1e-9, d.lengthSq()), 0, 1)
    best = Math.min(best, p.distanceTo(a.clone().addScaledVector(d, k)))
  }
  return best
}

/** 在某块世界范围里找所有"有采样点落进形状"的原本可建格。 */
function cellsWhere(
  bounds: THREE.Box2,
  inside: (x: number, z: number) => boolean,
  entrance: GridCoordinate,
): GridCoordinate[] {
  const size = JADE_GRID.cellSize
  const x0 = Math.max(0, Math.floor((bounds.min.x - JADE_GRID.originWorldX) / size))
  const x1 = Math.min(
    JADE_GRID.width - 1,
    Math.floor((bounds.max.x - JADE_GRID.originWorldX) / size),
  )
  const y0 = Math.max(0, Math.floor((bounds.min.y - JADE_GRID.originWorldZ) / size))
  const y1 = Math.min(
    JADE_GRID.height - 1,
    Math.floor((bounds.max.y - JADE_GRID.originWorldZ) / size),
  )
  const cells: GridCoordinate[] = []
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      if (x === entrance.x && y === entrance.y) continue
      const [cx, cz] = cellCentre(x, y)
      if (jadeTerrainAt(cx, cz) !== 'buildable') continue
      let hit = false
      for (let sy = 0; !hit && sy < 4; sy++)
        for (let sx = 0; !hit && sx < 4; sx++)
          hit = inside(cx + ((sx + 0.5) / 4 - 0.5) * size, cz + ((sy + 0.5) / 4 - 0.5) * size)
      if (hit) cells.push({ x, y })
    }
  return cells
}

/** 按修整前地形圈水岸实物，避免新通道的可建格侵入既有景观。 */
function obstacleCellsWhere(
  bounds: THREE.Box2,
  inside: (x: number, z: number) => boolean,
): GridCoordinate[] {
  const size = JADE_GRID.cellSize
  const x0 = Math.max(0, Math.floor((bounds.min.x - JADE_GRID.originWorldX) / size))
  const x1 = Math.min(
    JADE_GRID.width - 1,
    Math.floor((bounds.max.x - JADE_GRID.originWorldX) / size),
  )
  const y0 = Math.max(0, Math.floor((bounds.min.y - JADE_GRID.originWorldZ) / size))
  const y1 = Math.min(
    JADE_GRID.height - 1,
    Math.floor((bounds.max.y - JADE_GRID.originWorldZ) / size),
  )
  const cells: GridCoordinate[] = []
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const [cx, cz] = cellCentre(x, y)
      if (jadeTerrainAt(cx, cz, jadeNaturalHeight) === 'buildable') continue
      let hit = false
      for (let sy = 0; !hit && sy < 3; sy++)
        for (let sx = 0; !hit && sx < 3; sx++)
          hit = inside(cx + ((sx + 0.5) / 3 - 0.5) * size, cz + ((sy + 0.5) / 3 - 0.5) * size)
      if (hit) cells.push({ x, y })
    }
  return cells
}

/**
 * 水岸障碍格：水上设施的码头与航道必须绕开的景观。半径取各自模型的外包再留一点余量
 * （水屋含私人露台与支桥约 8，浮桥桥面半宽约 1.8 再加灯柱和垂链）。
 */
function jadeShoreObstacleCells(
  landmarks: readonly LandmarkPlacement[],
  entrance: GridCoordinate,
): GridCoordinate[] {
  const discs: { center: THREE.Vector2; radius: number }[] = []
  const lines: { points: THREE.Vector2[]; radius: number }[] = [
    { points: jadeOverwaterLayout().route, radius: 3.4 },
    { points: jadeBoardwalkPoints(entrance), radius: 2 },
  ]
  const disc = (id: string, radius: number) => {
    const placement = placementOf(landmarks, id)
    discs.push({ center: new THREE.Vector2(placement.position[0], placement.position[2]), radius })
  }
  for (const i of [1, 2, 3, 4]) disc(`jade-waterhouse-${i}`, 8.5)
  disc('jade-fishing-camp', 5)
  disc('jade-canoe', 4)
  for (const i of [1, 2, 3]) disc(`jade-driftwood-${i}`, 3.5)
  disc('jade-leaning-palm-1', 3)
  disc('jade-leaning-palm-2', 3)
  // 海滩火山黑岩：码头不能从石头堆里穿过去。
  for (const cluster of jadeVolcanicRockClusters(landmarks))
    discs.push({ center: new THREE.Vector2(cluster.x, cluster.z), radius: cluster.radius })
  JADE_PALM_GROVES.forEach((grove, index) => {
    const placement = placementOf(landmarks, grove.id)
    for (const { x, z } of jadeGroveTreeLayout(index))
      // 树冠半径约 2.5；码头从树冠下穿过去比擦过树干更显眼，所以按树冠圈。
      discs.push({ center: landmarkToWorld(placement, x, z), radius: 2.4 })
  })
  const seen = new Set<string>()
  const cells: GridCoordinate[] = []
  const add = (found: GridCoordinate[]) =>
    found.forEach((cell) => {
      const key = `${cell.x}:${cell.y}`
      if (seen.has(key)) return
      seen.add(key)
      cells.push(cell)
    })
  for (const { center, radius } of discs)
    add(
      obstacleCellsWhere(
        new THREE.Box2(center.clone().subScalar(radius), center.clone().addScalar(radius)),
        (x, z) => Math.hypot(x - center.x, z - center.y) < radius,
      ),
    )
  for (const { points, radius } of lines)
    add(
      obstacleCellsWhere(
        new THREE.Box2().setFromPoints(points).expandByScalar(radius),
        (x, z) => distanceToPolyline(new THREE.Vector2(x, z), points) < radius,
      ),
    )
  return cells
}

function placementOf(landmarks: readonly LandmarkPlacement[], id: string): LandmarkPlacement {
  const placement = landmarks.find((landmark) => landmark.id === id)
  if (!placement) throw new Error(`翡翠孤峰：缺少地标 ${id}`)
  return placement
}

/**
 * 由地标数据推导入口与全部保护区。顺序有讲究：
 *
 * 1. 先圈小舍庭院和树干——小舍正对浮桥，"离登岸点最近的可建格"就在它前院里；
 * 2. 再在剩下的格子里挑入口：离登岸点最近、且四邻里至少两格仍可建（不能被圈死）；
 * 3. 保留庭院外石径的铺路权限，圈定水岸实物后再检查连通性。
 *
 * 游客坐船来，从浮桥走上岸进园；默认镜头也正对这一侧。v1 的入口按"南半侧"挑，镜头改到
 * z<0 一侧后它落在孤峰背后，见 `jadePeakSaveMigrations`。
 */
export function jadeLivingFootprints(landmarks: readonly LandmarkPlacement[]): {
  entrance: GridCoordinate
  zones: ProtectedZone[]
} {
  const zones: ProtectedZone[] = []
  const claimed = new Set<string>()
  const noEntrance = { x: -1, y: -1 }
  const push = (id: string, name: string, cells: GridCoordinate[]) => {
    const own = cells.filter(({ x, y }) => !claimed.has(`${x}:${y}`))
    own.forEach(({ x, y }) => claimed.add(`${x}:${y}`))
    if (own.length) zones.push({ id, name, cells: own })
  }

  const cottage = placementOf(landmarks, 'jade-mountain-cottage')
  const corners = [
    [COTTAGE_GROUNDS.minX, COTTAGE_GROUNDS.minZ],
    [COTTAGE_GROUNDS.maxX, COTTAGE_GROUNDS.minZ],
    [COTTAGE_GROUNDS.maxX, COTTAGE_GROUNDS.maxZ],
    [COTTAGE_GROUNDS.minX, COTTAGE_GROUNDS.maxZ],
  ].map(([lx, lz]) => landmarkToWorld(cottage, lx!, lz!))
  push(
    'jade-cottage-grounds',
    '山岚小舍与庭院',
    cellsWhere(
      new THREE.Box2().setFromPoints(corners),
      (x, z) => {
        const local = worldToLandmark(cottage, x, z)
        return (
          local.x >= COTTAGE_GROUNDS.minX &&
          local.x <= COTTAGE_GROUNDS.maxX &&
          local.y >= COTTAGE_GROUNDS.minZ &&
          local.y <= COTTAGE_GROUNDS.maxZ
        )
      },
      noEntrance,
    ),
  )

  JADE_PALM_GROVES.forEach((grove, index) => {
    const placement = placementOf(landmarks, grove.id)
    const trunks = jadeGroveTreeLayout(index).map(({ x, z }) => landmarkToWorld(placement, x, z))
    // 只圈树干本身（半径 0.7）：树冠可以悬在路和设施上方，树干不能被建穿。
    const cells = trunks.flatMap((trunk) =>
      cellsWhere(
        new THREE.Box2(trunk.clone().subScalar(1), trunk.clone().addScalar(1)),
        (x, z) => Math.hypot(x - trunk.x, z - trunk.y) < 0.7,
        noEntrance,
      ),
    )
    push(`${grove.id}-trunks`, `椰林丛 ${index + 1} 树干`, cells)
  })

  const free = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= JADE_GRID.width || y >= JADE_GRID.height) return false
    const [wx, wz] = cellCentre(x, y)
    return jadeTerrainAt(wx, wz) === 'buildable' && !claimed.has(`${x}:${y}`)
  }
  const landing = jadeLandingPoint()
  let best: { x: number; y: number; distance: number } | null = null
  for (let y = 0; y < JADE_GRID.height; y++)
    for (let x = 0; x < JADE_GRID.width; x++) {
      if (!free(x, y)) continue
      // 扩建通道不移动既有入口，旧存档的道路与游客出生格保持原位。
      const [originalX, originalZ] = cellCentre(x, y)
      if (jadeTerrainAt(originalX, originalZ, jadeNaturalHeight) !== 'buildable') continue
      const originallyFree = (nx: number, ny: number) => {
        const [wx, wz] = cellCentre(nx, ny)
        return free(nx, ny) && jadeTerrainAt(wx, wz, jadeNaturalHeight) === 'buildable'
      }
      const open = [
        originallyFree(x + 1, y),
        originallyFree(x - 1, y),
        originallyFree(x, y + 1),
        originallyFree(x, y - 1),
      ].filter(Boolean)
      if (open.length < 2) continue
      const [wx, wz] = cellCentre(x, y)
      const distance = Math.hypot(wx - landing.x, wz - landing.y)
      if (!best || distance < best.distance) best = { x, y, distance }
    }
  if (!best) throw new Error('翡翠孤峰：没有可用的入口格')
  const entrance = { x: best.x, y: best.y }

  // 庭院外的贴地石径可以被玩家道路覆盖，不再把入口的另一侧封死。
  push(
    'jade-shore-obstacles',
    '水岸景观（码头与航道避让）',
    jadeShoreObstacleCells(landmarks, entrance),
  )
  // 被保护格和坡围死、从入口走不到的零星可建格：并入相邻保护区，不留一块永远用不上的空地。
  const reached = new Set<string>([`${entrance.x}:${entrance.y}`])
  const queue = [entrance]
  while (queue.length) {
    const { x, y } = queue.shift()!
    for (const [nx, ny] of [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ] as const) {
      const key = `${nx}:${ny}`
      if (reached.has(key) || !free(nx, ny)) continue
      reached.add(key)
      queue.push({ x: nx, y: ny })
    }
  }
  const zoneOf = new Map<string, ProtectedZone>()
  zones.forEach((zone) => zone.cells.forEach(({ x, y }) => zoneOf.set(`${x}:${y}`, zone)))
  for (let y = 0; y < JADE_GRID.height; y++)
    for (let x = 0; x < JADE_GRID.width; x++) {
      if (!free(x, y) || reached.has(`${x}:${y}`)) continue
      const neighbour = [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ]
        .map(([nx, ny]) => zoneOf.get(`${nx}:${ny}`))
        .find(Boolean)
      if (!neighbour) continue
      ;(neighbour.cells as GridCoordinate[]).push({ x, y })
      claimed.add(`${x}:${y}`)
    }
  return { entrance, zones }
}

/**
 * 地形覆盖：高度场推导的不可建格 + 保护格。保护格**覆盖**原分类——水岸障碍格本来就是
 * 水/滩坡，已在高度场覆盖表里，直接拼接会让同一格出现两次（`MapGrid` 拒绝重复）。
 */
export function jadeTerrainOverridesWith(zones: readonly ProtectedZone[]): CellTerrainOverride[] {
  const byCell = new Map<string, CellTerrainOverride>()
  for (const override of jadeTerrainOverrides())
    byCell.set(`${override.coordinate.x}:${override.coordinate.y}`, override)
  for (const zone of zones)
    for (const coordinate of zone.cells)
      byCell.set(`${coordinate.x}:${coordinate.y}`, {
        coordinate: { ...coordinate },
        terrain: 'protected',
      })
  return [...byCell.values()]
}
