import type { CellTerrain, MapGrid, WorldCoordinate } from '../world/MapGrid'
import type { FacilityDefinition, FacilityInstance } from './Facility'
import { getRotatedFootprint } from './Facility'

/**
 * 水上设施的"岸上基座 + 水面动作"约束（翡翠孤峰阶段 D）。
 *
 * 设施本体（售票亭、排队区、入口）照常占岸上的可建格；码头从占地边缘伸出去，越过沙滩
 * 进到水里，船/飞机在码头端外的一条航道上活动。可建带只有海岸那一圈，所以这类设施
 * **只能建在海岸带外缘**——往哪边伸码头由地形自己决定，玩家只管把入口朝向道路。
 *
 * 全部判断只用 `MapGrid` 的地形分类：码头经过的格必须是 `background`（沙滩坡）或
 * `water`，不能压到可建格或保护格（压到可建格就会穿过玩家的道路和设施）；航道必须
 * 整片是 `water`。水上的景观地标（水屋、浮桥……）由主题圈成 `protected`，航道自然避开。
 */
export interface WaterfrontRequirement {
  /** 码头最长能伸多远：从占地边缘量到码头端，世界单位。 */
  maxPierLength: number
  /** 码头端要伸进水里多深（从第一个水面采样点量起），浮筒和船底不至于搁在沙上。 */
  dockReach: number
  /**
   * 码头端外必须整片是开阔水面的航道，写在航道局部坐标里：原点是码头端，+Z 朝外海，
   * X 是与之垂直的横向（`minX`/`maxX` 可以不对称——拖曳伞的回程只往一侧绕）。
   */
  lane: { length: number; minX: number; maxX: number }
  /**
   * 沿岸远足：出港后开到离码头 `offset` 远的外侧水面，再顺着绕岛的弧线横向开出去、
   * 折返回来。弧线上 `[radius - bandInner, radius + bandOuter]` 这条带必须整片是水，
   * 能开多远（最多 `maxSweep` 弧度）由渲染器沿弧线逐段检查决定——碰到浮桥、水屋、
   * 沙洲就停。不是放置条件：开不出去的位置退回航道里的小圈。
   */
  excursion?: {
    /**
     * 弧线离码头端的距离：从 `offsetMax` 往里逐档试，取第一档"出港通道整片是水、弧线上能横向
     * 开出去"的——多数位置能越过礁环开到外海深处，被沙洲挡住的位置自动退到潟湖里。
     */
    offsetMin: number
    offsetMax: number
    bandInner: number
    bandOuter: number
    maxSweep: number
  }
}

export interface WaterfrontRoute {
  /** 码头朝向的世界偏航角，`atan2(dx, dz)`：0 朝 +Z，与所有模型的建模约定一致。 */
  heading: number
  /** 占地中心（世界坐标）。以下两个距离都从这里沿 `heading` 量。 */
  center: WorldCoordinate
  /** 码头起点：射线离开占地的位置。 */
  pierStart: number
  /** 码头端：船停靠、航道开始的位置。 */
  dock: number
}

/** 候选朝向数：每 22.5° 一个。更密只会让码头出现难看的零碎角度，不会多出可建的位置。 */
const HEADING_CANDIDATES = 16
const PIER_STEP = 0.5
/** 码头横向采样：甲板半宽约 1.1，两侧各探一点，免得甲板边擦进可建格。 */
const PIER_LATERAL = [-1.2, 0, 1.2] as const
const LANE_STEP = 1

function terrainAt(grid: MapGrid, x: number, z: number): CellTerrain | null {
  const cell = grid.worldToGrid({ x, z })
  return cell ? grid.getTerrain(cell) : null
}

/**
 * 找一条从占地通往开阔水面的码头 + 航道；找不到返回 `null`（即"这里不临海"）。
 *
 * 在所有可行的朝向里取**码头最短**的那个：玩家把设施贴着海岸摆，码头就该笔直地
 * 伸向最近的水面，而不是绕远去找一片更开阔的海。
 */
export function resolveWaterfrontRoute(
  grid: MapGrid,
  instance: Pick<FacilityInstance, 'gridPosition' | 'rotation'>,
  definition: Pick<FacilityDefinition, 'footprint' | 'waterfront'>,
): WaterfrontRoute | null {
  const requirement = definition.waterfront
  if (!requirement) return null
  const footprint = getRotatedFootprint(definition.footprint, instance.rotation)
  const halfX = (footprint.width * grid.cellSize) / 2
  const halfZ = (footprint.height * grid.cellSize) / 2
  const center = {
    x: grid.originWorldX + instance.gridPosition.x * grid.cellSize + halfX,
    z: grid.originWorldZ + instance.gridPosition.y * grid.cellSize + halfZ,
  }

  let best: WaterfrontRoute | null = null
  for (let index = 0; index < HEADING_CANDIDATES; index += 1) {
    const heading = (index / HEADING_CANDIDATES) * Math.PI * 2
    const dx = Math.sin(heading)
    const dz = Math.cos(heading)
    const pierStart = Math.min(
      Math.abs(dx) > 1e-9 ? halfX / Math.abs(dx) : Infinity,
      Math.abs(dz) > 1e-9 ? halfZ / Math.abs(dz) : Infinity,
    )
    const dock = findDock(grid, center, dx, dz, pierStart, requirement)
    if (dock === null) continue
    if (!laneIsOpen(grid, center, dx, dz, dock, requirement.lane)) continue
    if (!best || dock - pierStart < best.dock - best.pierStart - 1e-9) {
      best = { heading, center, pierStart, dock }
    }
  }
  return best
}

/** 沿码头方向走，返回码头端到占地中心的距离；码头压到可建/保护格或太长则返回 `null`。 */
function findDock(
  grid: MapGrid,
  center: WorldCoordinate,
  dx: number,
  dz: number,
  pierStart: number,
  requirement: WaterfrontRequirement,
): number | null {
  // 横向单位向量（航道局部 +X），与 three.js 绕 Y 旋转后 (1,0,0) 的朝向一致。
  const sx = dz
  const sz = -dx
  let firstWater: number | null = null
  // 第一步离开占地一点点：边界上的采样点会落回设施自己的格子里。
  for (
    let t = pierStart + PIER_STEP / 2;
    t <= pierStart + requirement.maxPierLength;
    t += PIER_STEP
  ) {
    for (const lateral of PIER_LATERAL) {
      const terrain = terrainAt(
        grid,
        center.x + dx * t + sx * lateral,
        center.z + dz * t + sz * lateral,
      )
      if (terrain === 'buildable' || terrain === 'protected') return null
    }
    const centreTerrain = terrainAt(grid, center.x + dx * t, center.z + dz * t)
    // 网格之外一律当外海——翡翠孤峰的网格罩住整个潟湖，走到这里已经是深水。
    const isWater = centreTerrain === 'water' || centreTerrain === null
    if (!isWater) {
      // 中途又冒出一块沙洲：水深不算数，从下一片水重新量。
      firstWater = null
      continue
    }
    firstWater ??= t
    if (t - firstWater >= requirement.dockReach) return t
  }
  return null
}

function laneIsOpen(
  grid: MapGrid,
  center: WorldCoordinate,
  dx: number,
  dz: number,
  dock: number,
  lane: WaterfrontRequirement['lane'],
): boolean {
  const sx = dz
  const sz = -dx
  const originX = center.x + dx * dock
  const originZ = center.z + dz * dock
  const xs: number[] = []
  for (let x = lane.minX; x < lane.maxX; x += LANE_STEP) xs.push(x)
  xs.push(lane.maxX)
  for (let z = 0; z <= lane.length; z += LANE_STEP) {
    for (const x of xs) {
      const terrain = terrainAt(grid, originX + dx * z + sx * x, originZ + dz * z + sz * x)
      if (terrain !== null && terrain !== 'water') return false
    }
  }
  return true
}
