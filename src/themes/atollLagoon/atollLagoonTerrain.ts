import type { CellTerrainOverride, GridCoordinate } from '../../domain/world/MapGrid'
import type { LandmarkPlacement } from '../types'
import { ATOLL_LAGOON_LANDMARKS } from './atollLagoonLandmarks'
import { isletCoastDistance } from './atollIsletShape'

/**
 * 热带环礁乐园的地形数据——**逻辑地形与视觉海岸线的唯一来源**。
 *
 * M12 §2.1 要求"水面、沙滩、礁石和可建造陆地必须从同一份地图数据生成，禁止只改
 * 模型、不改网格"。所以 `createAtollLagoonWorld()` 里的主岛、沙滩环、浅海环全部
 * 由这里的 `classifyCell()` / `islandSpans()` 推导，不允许另写一份轮廓。
 *
 * 形状是程序化的（M12 §13 D-1 选 a）：环礁本身规则对称，一条剖面公式就能生成得
 * 不错；参数集中在 `ATOLL` 里，调形状即调这几个数。
 *
 * 见 docs/planning/milestones/M12-环岛礁湖乐园场景规划.md §3。
 */

export const MAP_WIDTH = 100
export const MAP_HEIGHT = 100
export const CELL_SIZE = 2
/** 网格中心对齐世界原点：100 × 2 / 2 = 100。 */
export const ORIGIN_WORLD_X = -100
export const ORIGIN_WORLD_Z = -100

export type AtollTerrain = 'buildable' | 'water' | 'protected' | 'background'

/** 环礁的全部形状参数——调岛形就是调这几个数。 */
export const ATOLL = {
  center: { x: 49.5, y: 49.5 },
  /** 外海起点：超出这个半径全是深海背景。 */
  outerSeaRadius: 49,
  /**
   * 礁湖外缘：这一圈之内是浅水，之外是深海。
   *
   * 41 → 46：礁湖环宽从 12 格加到 17 格。加宽只能从外面加——主岛半径 29 已经贴着
   * §3.4 的可建面积下限（2,100 格），往里收 2 格就掉到 2,000 出头。
   */
  lagoonRadius: 46,
  /** 主岛平均半径。 */
  islandRadius: 29,
  /** 海岸线扰动幅度（格），让岛不是个正圆。 */
  coastWobble: 3.4,
  /** 南侧入口海湾的凹口深度（格）。 */
  southBayDepth: 7,
  /** 南侧海湾的角度宽度（弧度）。 */
  southBayWidth: 0.42,
} as const

/**
 * 三座外岛的原始名义半径（格，供规模等级使用）；实际岸线由 `atollIsletShape.ts`
 * 定义，面积为改造前实际陆地格面积的 115%。圆心在 `atollLagoonLandmarks.ts`，由场景
 * 编辑器拖动生成。
 *
 * 为什么圆心要放到地标数据里：外岛既是可拖的模型，又要决定哪些格子是 `protected`。
 * 如果两边各存一份圆心，拖完模型格子不跟着走，就又回到 E1 修掉的那类漂移
 * （地标坐标写两份、实测漂了 7 个）。这里让**地标摆放成为唯一真相**，网格从它反推。
 *
 * 五座缩到三座是刻意的：M12 §1 要的第五个视觉层次是"远处零星岛礁"，五个等距小点
 * 读成一圈装饰，三个不等大的岛礁才有主次。
 */
const ISLET_RADIUS: Record<string, number> = {
  'atoll-islet-north': 5.8,
  'atoll-islet-east': 4.8,
  'atoll-islet-southwest': 4.4,
}

const ISLET_NAMES: Record<string, string> = {
  'atoll-islet-north': '北礁椰林岛',
  'atoll-islet-east': '东礁花园岛',
  'atoll-islet-southwest': '西南礁石生态岛',
}

/** 世界坐标 → 网格坐标（`cellCenter()` 的逆运算）。 */
function cellFromWorld(worldX: number, worldZ: number): { x: number; y: number } {
  return {
    x: (worldX - ORIGIN_WORLD_X) / CELL_SIZE - 0.5,
    y: (worldZ - ORIGIN_WORLD_Z) / CELL_SIZE - 0.5,
  }
}

export interface IsletPatch {
  readonly id: string
  readonly name: string
  /** 网格坐标系里的圆心（可以是半格，比如 49.5 表示第 49/50 格的交界）。 */
  readonly x: number
  readonly y: number
  readonly radius: number
  readonly rotationY: number
  readonly scale: number
}

/**
 * 三座外岛：礁湖外缘的保护区，玩家不可建造。M12 §3.1 表格第四行。
 *
 * 圆心从 `ATOLL_LAGOON_LANDMARKS` 反推，所以在场景编辑器里拖动外岛 → 保存 → 刷新，
 * `protected` 格会跟着一起走。
 */
export const CORAL_PATCHES: readonly IsletPatch[] = Object.keys(ISLET_RADIUS).map((id) => {
  const placement: LandmarkPlacement | undefined = ATOLL_LAGOON_LANDMARKS.find(
    (landmark) => landmark.id === id,
  )
  if (!placement) throw new Error(`外岛缺少地标摆放: ${id}`)
  const cell = cellFromWorld(placement.position[0], placement.position[2])
  return {
    id,
    name: ISLET_NAMES[id] ?? id,
    x: cell.x,
    y: cell.y,
    radius: ISLET_RADIUS[id]!,
    rotationY: placement.rotationY ?? 0,
    scale: placement.scale ?? 1,
  }
})

/**
 * 北侧坡地：划为 `background`，**不可建造**。
 *
 * ⚠ 这不是美术偏好，是架构约束：放置逻辑锚定单一常量高度，可建造格之上不能有
 * 起伏，否则设施会漂浮或陷进地里。新西兰的丘陵同理被划成 `background`，代价是
 * 可建格从 7,582 掉到 5,825。M12 §4.2 记录了这条。
 */
const NORTH_SLOPE_MAX_Y = 30

/**
 * 坡脚线不是直线：叠一层低频正弦，让它随经度起伏 ±3 格。
 *
 * 一条笔直的东西向分界在俯视镜头下会读成"画上去的线"——正是新西兰地表贴图栽过的
 * 那类痕迹（M12 §4.2）。坡脚起伏后，山脚与海岸线的走向才像同一块地貌。
 *
 * 振幅从 ±3.3 加到 ±5.1：坡地铺上树林之后，林线成了画面上最长的一条边界，±3 的
 * 起伏在那个尺度上仍然读成一条斜直线。改振幅不动均值，可建面积基本不变。
 */
export function northSlopeLimitAt(x: number): number {
  const t = (x - ATOLL.center.x) / ATOLL.islandRadius
  return NORTH_SLOPE_MAX_Y + Math.sin(t * 2.3) * 3.4 + Math.sin(t * 5.1 + 1.1) * 1.7
}

/** 确定性伪随机：同一坐标永远得到同一个值，不依赖 `Math.random()`。 */
function hashUnit(a: number, b: number, salt: number): number {
  const n = Math.sin(a * 127.1 + b * 311.7 + salt * 74.7) * 43758.5453
  return n - Math.floor(n)
}

function angleOf(dx: number, dy: number): number {
  return Math.atan2(dy, dx)
}

/**
 * 主岛在某个方向上的半径。
 *
 * 两层扰动叠加：一层低频（三个正弦，让岛有大的凹凸），一层高频（哈希，让海岸线
 * 不至于光滑得像几何图形）；南侧再挖一个海湾作为入口。
 *
 * 导出是给世界文件铺浪花环与浅水色带用的：它们必须贴着**真实岸线**走，而不是贴着
 * 一个平均半径的正圆——第一版浪花环就是用平均半径，在凸出的岸段被岛体埋掉，
 * 只剩西侧一段弧（M12 §8 B）。
 */
export function islandRadiusAt(angle: number): number {
  const lowFrequency =
    Math.sin(angle * 2 + 0.6) * 0.55 + Math.sin(angle * 3 - 1.2) * 0.3 + Math.sin(angle * 5) * 0.15
  let radius = ATOLL.islandRadius + lowFrequency * ATOLL.coastWobble

  // 南侧海湾：+Y 是南（网格 y 增大方向），对应角度 +π/2。
  const southward = Math.PI / 2
  let delta = Math.abs(angle - southward)
  if (delta > Math.PI) delta = Math.PI * 2 - delta
  if (delta < ATOLL.southBayWidth) {
    const t = 1 - delta / ATOLL.southBayWidth
    radius -= ATOLL.southBayDepth * t * t
  }
  return radius
}

function isIslandLand(x: number, y: number): boolean {
  const dx = x + 0.5 - ATOLL.center.x
  const dy = y + 0.5 - ATOLL.center.y
  const distance = Math.hypot(dx, dy)
  const jitter = (hashUnit(x, y, 3) - 0.5) * 0.9
  return distance + jitter <= islandRadiusAt(angleOf(dx, dy))
}

function coralAt(x: number, y: number): boolean {
  for (const patch of CORAL_PATCHES) {
    // patch.x/y already use cell-center coordinates; no extra half-cell shift.
    const dx = ((x - patch.x) * CELL_SIZE) / patch.scale
    const dz = ((y - patch.y) * CELL_SIZE) / patch.scale
    const cos = Math.cos(patch.rotationY)
    const sin = Math.sin(patch.rotationY)
    if (isletCoastDistance(patch.id, cos * dx - sin * dz, sin * dx + cos * dz) <= 0) return true
  }
  return false
}

/**
 * 单元格地形分类——全主题唯一的地形判据。
 *
 * 顺序有意义：外岛先判定，不让外海圆形界线切掉真实岛形；外海随后，北坡最后
 * 覆盖陆地判定。
 */
export function classifyCell(x: number, y: number): AtollTerrain {
  const dx = x + 0.5 - ATOLL.center.x
  const dy = y + 0.5 - ATOLL.center.y
  const distance = Math.hypot(dx, dy)

  if (coralAt(x, y)) return 'protected'
  if (distance > ATOLL.outerSeaRadius) return 'background'
  if (isIslandLand(x, y)) {
    return y <= northSlopeLimitAt(x) ? 'background' : 'buildable'
  }
  return 'water'
}

/** 礁湖范围（浅水）判定，供世界文件铺第二层水色用。深海在此之外。 */
export function isLagoon(x: number, y: number): boolean {
  const distance = Math.hypot(x + 0.5 - ATOLL.center.x, y + 0.5 - ATOLL.center.y)
  return distance <= ATOLL.lagoonRadius
}

/**
 * 每座外岛的逐行列区间，供世界文件给它们建岛体。
 *
 * 与 `protectedZoneCells()` 同源（都走 `classifyCell`），保证"看得见的岛礁"和
 * "不可建造的格子"逐格一致——§2.1 的同源要求对外岛同样成立。
 */
export function coralPatchSpans(): {
  id: string
  spans: { y: number; minX: number; maxX: number }[]
}[] {
  const perPatch = CORAL_PATCHES.map(
    () => new Map<number, { y: number; minX: number; maxX: number }>(),
  )
  for (let y = 0; y < MAP_HEIGHT; y += 1) {
    for (let x = 0; x < MAP_WIDTH; x += 1) {
      if (classifyCell(x, y) !== 'protected') continue
      const rows = perPatch[nearestPatchIndex(x, y)]!
      const existing = rows.get(y)
      if (!existing) rows.set(y, { y, minX: x, maxX: x })
      else existing.maxX = Math.max(existing.maxX, x)
    }
  }
  return CORAL_PATCHES.map((patch, index) => ({
    id: patch.id,
    spans: [...perPatch[index]!.values()].sort((a, b) => a.y - b.y),
  }))
}

/** 一个格子归哪座外岛——两处分组（岛体与保护区）必须用同一条规则。 */
function nearestPatchIndex(x: number, y: number): number {
  let best = 0
  let bestDistance = Infinity
  for (const [index, patch] of CORAL_PATCHES.entries()) {
    const distance = Math.hypot(x + 0.5 - patch.x, y + 0.5 - patch.y)
    if (distance < bestDistance) {
      bestDistance = distance
      best = index
    }
  }
  return best
}

/**
 * 北坡的格子清单：既在岛上、又被 `classifyCell()` 判成 `background` 的格。
 *
 * 逐格给（而不是逐行区间）：坡地的高度要随 x **和** y 变化，逐行区间只能给一行
 * 一个高度，那正是第一版读成灯芯绒条纹的原因——整行等高，行与行之间一道等距的
 * 台阶，条纹密度还刚好和网格同频。
 */
export function northSlopeCells(): { x: number; y: number }[] {
  const cells: { x: number; y: number }[] = []
  for (const span of islandSpans()) {
    for (let x = span.minX; x <= span.maxX; x += 1) {
      if (classifyCell(x, span.y) === 'background') cells.push({ x, y: span.y })
    }
  }
  return cells
}

/** 每行主岛陆地的列区间（含端点），供世界文件生成岛体、沙滩环与浅海环。 */
export function islandSpans(): { y: number; minX: number; maxX: number }[] {
  const spans: { y: number; minX: number; maxX: number }[] = []
  for (let y = 0; y < MAP_HEIGHT; y += 1) {
    let minX = -1
    let maxX = -1
    for (let x = 0; x < MAP_WIDTH; x += 1) {
      if (!isIslandLand(x, y)) continue
      if (minX < 0) minX = x
      maxX = x
    }
    if (minX >= 0) spans.push({ y, minX, maxX })
  }
  return spans
}

/** 每个非 `buildable` 的格子，恰好一次——校验器会拒绝重复坐标。 */
export function createTerrainOverrides(): readonly CellTerrainOverride[] {
  const overrides: CellTerrainOverride[] = []
  for (let y = 0; y < MAP_HEIGHT; y += 1) {
    for (let x = 0; x < MAP_WIDTH; x += 1) {
      const terrain = classifyCell(x, y)
      if (terrain === 'buildable') continue
      overrides.push({ coordinate: { x, y }, terrain })
    }
  }
  return overrides
}

/** 各地形的格数——`atollLagoonTerrain.test.ts` 用它守住 §3.4 的可建面积目标。 */
export function countTerrain(): Record<AtollTerrain, number> {
  const counts: Record<AtollTerrain, number> = {
    buildable: 0,
    water: 0,
    protected: 0,
    background: 0,
  }
  for (let y = 0; y < MAP_HEIGHT; y += 1) {
    for (let x = 0; x < MAP_WIDTH; x += 1) counts[classifyCell(x, y)] += 1
  }
  return counts
}

/** 网格坐标 → 该格中心的世界坐标。 */
export function cellCenter(x: number, y: number): { x: number; z: number } {
  return {
    x: ORIGIN_WORLD_X + (x + 0.5) * CELL_SIZE,
    z: ORIGIN_WORLD_Z + (y + 0.5) * CELL_SIZE,
  }
}

/** 南侧海湾里的入口格——主码头广场。 */
export const ENTRANCE: GridCoordinate = { x: 50, y: 70 }

/** 保护区分组：每座外岛一个 `ProtectedZone`，格子直接来自 `classifyCell`。
 * 校验器要求 `protectedZones` 的每一格地形都是 `protected`，从同一判据反推可以
 * 保证两者永远一致——手写坐标必然漂移。 */
export function protectedZoneCells(): { id: string; name: string; cells: GridCoordinate[] }[] {
  const zones = CORAL_PATCHES.map((patch) => ({
    id: `${patch.id}-reef`,
    name: `${patch.name}保护区`,
    cells: [] as GridCoordinate[],
  }))
  for (let y = 0; y < MAP_HEIGHT; y += 1) {
    for (let x = 0; x < MAP_WIDTH; x += 1) {
      if (classifyCell(x, y) !== 'protected') continue
      zones[nearestPatchIndex(x, y)]!.cells.push({ x, y })
    }
  }
  return zones.filter((zone) => zone.cells.length > 0)
}
