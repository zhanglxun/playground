import type { GridCoordinate } from '../../domain/world/MapGrid'
import {
  BUILDABLE_TERRACE_LEVELS,
  TerraceField,
  type TerraceRegion,
} from '../shared/terraceTerrain'

/**
 * 红岩峡谷的地貌——**唯一真相**。地形覆盖、世界几何、河道全部从这里派生，
 * 和新西兰 `newZealandTerrain.ts` 是同一条纪律：手抄坐标就是海岸线和可建格漂移的成因。
 *
 * ## 地貌读法（对着纪念碑谷那张参考图）
 *
 * | 层 | 是什么 | 可建 |
 * | --- | --- | --- |
 * | `-2` | 河床，科罗拉多式的窄河谷 | ✗ |
 * | `-1` | 峡谷台阶，河与平原之间的那道宽台 | ✗ |
 * | `0` | 红土平原，**主建设面** | ✓ |
 * | `+1` | 台地裙摆，孤峰坐落其上的缓坡基座 | ✗ |
 * | `+3`/`+4` | 孤峰主体，纪念碑谷的那几座平顶巨岩 | ✗ |
 *
 * ## 两条布局上的硬约束
 *
 * 1. **峡谷贴西缘，绝不横穿地图。** v1 没有层间坡道（见实施计划 D5），横穿的峡谷会
 *    把对岸的可建格变成永远走不到的孤岛。贴边就只是景观边界。
 * 2. **孤峰全部压在北缘（`y` 小的一侧 = 离镜头最远）。** 默认机位仰角约 34°，一座
 *    +3 层（12 单位）的孤峰会遮住身后约 18 单位 ≈ 9 格；放在近处等于凭空吃掉一片
 *    建设区。放最远端时被遮的是图外。
 */

export const MAP_WIDTH = 56
export const MAP_HEIGHT = 56
export const CELL_SIZE = 2
export const ORIGIN_WORLD_X = -56
export const ORIGIN_WORLD_Z = -56

/** 与 `MapGrid.gridToWorld` 一致；场景必须和网格用同一套换算。 */
export function cellCenter(x: number, y: number): { x: number; z: number } {
  return {
    x: ORIGIN_WORLD_X + (x + 0.5) * CELL_SIZE,
    z: ORIGIN_WORLD_Z + (y + 0.5) * CELL_SIZE,
  }
}

/**
 * 台地区域。**顺序即图层顺序，后写的覆盖先写的。**
 *
 * 峡谷先写、孤峰后写，两者不重叠；孤峰的裙摆先于峰体，好让峰体在裙摆里挖出更高的
 * 一块——这正是"裙摆 + 平顶"那个剪影的来源，反过来写会把裙摆整个盖掉。
 */
export const RED_ROCK_TERRAIN_REGIONS: readonly TerraceRegion[] = [
  // —— 西侧峡谷。
  //
  // **两侧都留出平原，不碰任何一条图边。** 第一版让它贴着西缘跑出图外，结果峡谷的
  // 横截面在地图边界上是敞口的——`cliffs()` 刻意不给图边生成崖面（那里由天际线收边），
  // 于是从镜头看过去是一道被切开的沟。收进图内之后四面自动都有壁，它才真的是"切进
  // 高原的峡"，而不是"地图缺了一角"。
  //
  // 南北两端在图内收口。收口的代价是这条河没有来处也没有去处；敞着口的代价是画面上
  // 有个洞。前者靠雾和距离盖得住，后者盖不住。
  {
    id: 'west-canyon-rim',
    level: -1,
    shape: {
      kind: 'polygon',
      points: [
        [8, 2],
        [15, 6],
        [13, 16],
        [16, 26],
        [14, 36],
        [17, 44],
        [12, 52],
        [7, 50],
        [4, 40],
        [6, 28],
        [3, 18],
        [5, 8],
      ],
    },
  },
  // 河床再深一层：从平原望过去是"崖 → 台 → 河"两级跌落，科罗拉多的剖面就是这样。
  {
    id: 'canyon-riverbed',
    level: -2,
    shape: {
      kind: 'polygon',
      points: [
        [10, 6],
        [13, 9],
        [11, 18],
        [14, 27],
        [12, 36],
        [14, 43],
        [11, 48],
        [7, 45],
        [6, 36],
        [8, 27],
        [5, 18],
        [7, 10],
      ],
    },
  },

  // —— 北缘三座孤峰。裙摆在前、峰体在后：反过来写会把裙摆整个盖掉。
  //
  // 裙摆刻意收小并留出间隔。上一版 rx 到 9、三座连成一条山脊，参考图里它们是三座
  // **各自独立**站在平原上的巨岩，连起来就变成了一道普通的山脊线。
  //
  // 三座高度不同（+3 / +3 / +4），最高的那座放在最东——同高的三座并排是布景，
  // 高低错落才有主次。
  { id: 'west-mitten-apron', level: 1, shape: { kind: 'ellipse', cx: 20, cy: 9, rx: 6, ry: 4.5 } },
  { id: 'west-mitten', level: 3, shape: { kind: 'ellipse', cx: 20, cy: 8, rx: 3.5, ry: 2.5 } },
  { id: 'east-mitten-apron', level: 1, shape: { kind: 'ellipse', cx: 34, cy: 7, rx: 5, ry: 4 } },
  { id: 'east-mitten', level: 3, shape: { kind: 'ellipse', cx: 34, cy: 6, rx: 3, ry: 2.5 } },
  {
    id: 'merrick-butte-apron',
    level: 1,
    shape: { kind: 'ellipse', cx: 47, cy: 11, rx: 6.5, ry: 5 },
  },
  { id: 'merrick-butte', level: 4, shape: { kind: 'ellipse', cx: 47, cy: 10, rx: 4, ry: 3 } },
] as const

/**
 * `minIslandCells: 3` 清掉椭圆尖端的 1~2 格残渣。不清的话平原正中会立着一根 1 格
 * 见方、4 单位高的孤柱——实测出现过，见 `TerraceFieldOptions.minIslandCells`。
 */
export const RED_ROCK_TERRAIN_FIELD = new TerraceField(
  MAP_WIDTH,
  MAP_HEIGHT,
  RED_ROCK_TERRAIN_REGIONS,
  { minIslandCells: 3 },
)

/**
 * 河床里真正有水的那一段——**贴着河床的西壁**。
 *
 * 为什么不是居中：镜头在 +x/+z 一侧，默认仰角约 34°，一道 4 单位高的崖遮住身后
 * 约 6 单位。峡谷有两级崖（0→−1、−1→−2），合计遮掉河床东侧约 12 单位——把河摆在
 * 河床正中，它整条都落在看不见的那半边。实测第一版就是这样：数据上每行都有水、
 * 逐行连通，画面上却只在拐弯处露出几截。
 *
 * 靠西壁走同时也更真实：河总是切向凹岸。
 */
export function isRiverCell(x: number, y: number): boolean {
  if (RED_ROCK_TERRAIN_FIELD.levelAt(x, y) !== -2) return false
  let minX = MAP_WIDTH
  for (let probe = 0; probe < MAP_WIDTH; probe += 1) {
    if (RED_ROCK_TERRAIN_FIELD.levelAt(probe, y) === -2) {
      minX = probe
      break
    }
  }
  return x - minX <= 1
}

/**
 * 地图最外圈不可建。
 *
 * 留白本身是常规做法（悉尼靠 `buildableHalfWidth` 做同样的事），但**必须写在
 * `classifyCell` 里而不是网格配置里**：写在网格配置里就有了两份真相——`MapGrid`
 * 认为外圈不可建、`classifyCell` 认为可建，实测正是这条对不上。所以主题的
 * `buildableHalfWidth` 放到整张图那么大，边界由这里说了算。
 */
const BORDER_MARGIN_CELLS = 1

export type RedRockTerrainKind = 'buildable' | 'background' | 'water' | 'protected'

/**
 * 每一格的地形分类。
 *
 * **可建 = 层号 0**，没有第二个判据——v1 只有主建设面能盖东西（`BUILDABLE_TERRACE_LEVELS`）。
 * 放开台顶时改的是那个常量，这里跟着自动生效，不需要在这个文件里再记一遍规则。
 */
export function classifyCell(x: number, y: number): RedRockTerrainKind {
  if (isRiverCell(x, y)) return 'water'
  if (
    x < BORDER_MARGIN_CELLS ||
    y < BORDER_MARGIN_CELLS ||
    x >= MAP_WIDTH - BORDER_MARGIN_CELLS ||
    y >= MAP_HEIGHT - BORDER_MARGIN_CELLS
  ) {
    return 'background'
  }
  return BUILDABLE_TERRACE_LEVELS.includes(RED_ROCK_TERRAIN_FIELD.levelAt(x, y))
    ? 'buildable'
    : 'background'
}

/** 每个非可建格恰好一条——校验器会拒绝重复。 */
export function createTerrainOverrides(): ReadonlyArray<{
  coordinate: GridCoordinate
  terrain: Exclude<RedRockTerrainKind, 'buildable'>
}> {
  const overrides: Array<{
    coordinate: GridCoordinate
    terrain: Exclude<RedRockTerrainKind, 'buildable'>
  }> = []
  for (let y = 0; y < MAP_HEIGHT; y += 1) {
    for (let x = 0; x < MAP_WIDTH; x += 1) {
      const terrain = classifyCell(x, y)
      if (terrain === 'buildable') continue
      overrides.push({ coordinate: { x, y }, terrain })
    }
  }
  return overrides
}

/** 可建格数与占比——布局调整时用它确认还留着够用的建设空间。 */
export function buildableCellStats(): { buildable: number; total: number; ratio: number } {
  let buildable = 0
  for (let y = 0; y < MAP_HEIGHT; y += 1) {
    for (let x = 0; x < MAP_WIDTH; x += 1) {
      if (classifyCell(x, y) === 'buildable') buildable += 1
    }
  }
  const total = MAP_WIDTH * MAP_HEIGHT
  return { buildable, total, ratio: buildable / total }
}
