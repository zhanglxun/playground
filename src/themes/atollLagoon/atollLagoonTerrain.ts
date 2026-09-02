import type { CellTerrainOverride, GridCoordinate } from '../../domain/world/MapGrid'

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
  /** 礁湖外缘：这一圈之内是浅水，之外是深海。 */
  lagoonRadius: 41,
  /** 主岛平均半径。 */
  islandRadius: 29,
  /** 海岸线扰动幅度（格），让岛不是个正圆。 */
  coastWobble: 3.4,
  /** 南侧入口海湾的凹口深度（格）。 */
  southBayDepth: 7,
  /** 南侧海湾的角度宽度（弧度）。 */
  southBayWidth: 0.42,
} as const

/** 珊瑚礁与小岛：礁湖里的保护区，玩家不可建造。M12 §3.1 表格第四行。 */
export const CORAL_PATCHES: readonly { x: number; y: number; radius: number }[] = [
  { x: 49.5, y: 13.5, radius: 6 }, // 北侧珊瑚小岛
  { x: 13.5, y: 40.5, radius: 4.6 }, // 西礁石（浮潜湾外）
  { x: 85.5, y: 45.5, radius: 4.6 }, // 东礁石（码头湾外）
  { x: 22.5, y: 76.5, radius: 3.6 }, // 西南潮池
  { x: 76.5, y: 78.5, radius: 3.6 }, // 东南潮池
]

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
 */
function northSlopeLimitAt(x: number): number {
  const t = (x - ATOLL.center.x) / ATOLL.islandRadius
  return NORTH_SLOPE_MAX_Y + Math.sin(t * 2.3) * 2.2 + Math.sin(t * 5.1 + 1.1) * 1.1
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
 */
function islandRadiusAt(angle: number): number {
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
    const distance = Math.hypot(x + 0.5 - patch.x, y + 0.5 - patch.y)
    if (distance + (hashUnit(x, y, 7) - 0.5) * 0.8 <= patch.radius) return true
  }
  return false
}

/**
 * 单元格地形分类——全主题唯一的地形判据。
 *
 * 顺序有意义：外海最先短路，珊瑚礁优先于陆地（保证珊瑚不会落在岛上），北坡最后
 * 覆盖陆地判定。
 */
export function classifyCell(x: number, y: number): AtollTerrain {
  const dx = x + 0.5 - ATOLL.center.x
  const dy = y + 0.5 - ATOLL.center.y
  const distance = Math.hypot(dx, dy)

  if (distance > ATOLL.outerSeaRadius) return 'background'
  if (coralAt(x, y)) return 'protected'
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
 * 每片珊瑚礁的逐行列区间，供世界文件给它们建岛体。
 *
 * 与 `protectedZoneCells()` 同源（都走 `classifyCell`），保证"看得见的礁石"和
 * "不可建造的格子"逐格一致——§2.1 的同源要求对小岛同样成立。
 */
export function coralPatchSpans(): { y: number; minX: number; maxX: number }[][] {
  const perPatch = CORAL_PATCHES.map(
    () => new Map<number, { y: number; minX: number; maxX: number }>(),
  )
  for (let y = 0; y < MAP_HEIGHT; y += 1) {
    for (let x = 0; x < MAP_WIDTH; x += 1) {
      if (classifyCell(x, y) !== 'protected') continue
      let best = 0
      let bestDistance = Infinity
      for (const [index, patch] of CORAL_PATCHES.entries()) {
        const distance = Math.hypot(x + 0.5 - patch.x, y + 0.5 - patch.y)
        if (distance < bestDistance) {
          bestDistance = distance
          best = index
        }
      }
      const rows = perPatch[best]!
      const existing = rows.get(y)
      if (!existing) rows.set(y, { y, minX: x, maxX: x })
      else existing.maxX = Math.max(existing.maxX, x)
    }
  }
  return perPatch.map((rows) => [...rows.values()].sort((a, b) => a.y - b.y))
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

/** 保护区分组：每片珊瑚一个 `ProtectedZone`，格子直接来自 `classifyCell`。
 * 校验器要求 `protectedZones` 的每一格地形都是 `protected`，从同一判据反推可以
 * 保证两者永远一致——手写坐标必然漂移。 */
export function protectedZoneCells(): { id: string; name: string; cells: GridCoordinate[] }[] {
  const zones = CORAL_PATCHES.map((patch, index) => ({
    id: `atoll-coral-${index}`,
    name: ['北侧珊瑚小岛', '西礁石', '东礁石', '西南潮池', '东南潮池'][index] ?? `珊瑚区 ${index}`,
    cells: [] as GridCoordinate[],
    patch,
  }))
  for (let y = 0; y < MAP_HEIGHT; y += 1) {
    for (let x = 0; x < MAP_WIDTH; x += 1) {
      if (classifyCell(x, y) !== 'protected') continue
      let best = zones[0]!
      let bestDistance = Infinity
      for (const zone of zones) {
        const distance = Math.hypot(x + 0.5 - zone.patch.x, y + 0.5 - zone.patch.y)
        if (distance < bestDistance) {
          bestDistance = distance
          best = zone
        }
      }
      best.cells.push({ x, y })
    }
  }
  return zones
    .filter((zone) => zone.cells.length > 0)
    .map(({ id, name, cells }) => ({ id, name, cells }))
}
