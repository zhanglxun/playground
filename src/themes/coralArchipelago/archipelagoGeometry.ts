import * as THREE from 'three'

/**
 * 珊瑚群岛的地形真相：六座岛的岸线 + 浅滩沙晕 + 断崖 + 深海，全部是纯函数。
 *
 * 岛的剖面照搬珊瑚秘湾（`coralCove/coveGeometry.ts`）：陆地只高出水面 1.35，
 * 3 单位宽的正弦沙滩坡——那份「缓」是珊瑚秘湾被认可的地方。新增的是岸外：
 * 一圈宽窄不匀的亮青浅滩（礁坪），然后在约 -3.4 处陡降到深海，形成参考视频里
 * 看得见的深浅分界线。相邻的岛之间可以有一道水下沙脊把浅滩连起来。
 *
 * 布局 2026-10-27 由用户在阶段 A 灰模里选定「散列」（链式已删除）。
 * 见 docs/planning/珊瑚群岛-群岛探索场景与出海玩法-规划方案.md §4。
 */

export const GROUND_Y = 1.35
/** 沙滩坡宽（世界单位）。 */
export const BEACH_WIDTH = 3
/** 浅滩/礁坪在断崖前的最深处。 */
export const REEF_FLAT_DEPTH = 3
/**
 * 断崖下的深海海床。
 *
 * 不能太深：正交俯视下崖壁是整面受光的，-14 那一版崖高 10 个单位，浅滩被读成浮在
 * 海上的平顶台地、沙脊读成堤坝。参考视频里的分界是**颜色**的突变而不是一堵墙——
 * 崖只留约 4 个单位高。珊瑚秘湾的海床最深 -5.8。
 */
export const DEEP_FLOOR = -7
/**
 * 断崖的水平宽度：越小越陡。
 *
 * 2026-10-27 用户定「像珊瑚秘湾那样柔和过渡」（规划 §12 第 1 条）：从 4 放宽到 10，
 * 浅滩外沿是一道缓坡，颜色在坡上慢慢沉到深青（见 `seabedColor`），不再是一条硬线。
 */
const DROP_WIDTH = 10

export type ArchipelagoIslandId =
  'build' | 'palm-crown' | 'bird' | 'lookout' | 'reef-rocks' | 'sandbar'

export interface ArchipelagoIsland {
  id: ArchipelagoIslandId
  center: readonly [number, number]
  /** 平均岸线半径（世界单位）。 */
  radius: number
  /** 局部 z 轴压扁比例，让岛不是正圆。 */
  aspect: number
  rotation: number
  /** 岸线谐波 `[k, 振幅(半径比例), 相位]`：低频出湾和岬，高频出碎边。 */
  lobes: readonly (readonly [number, number, number])[]
  /** 岸线外浅滩宽度（到断崖起点）。 */
  halo: number
  /** 布景岛内陆的缓丘高度；建造岛必须为 0（`groundSurfaceY` 是契约）。 */
  crown: number
}

/** 两座岛之间的水下沙脊：把两圈浅滩连成一条浅色水道。 */
export interface ArchipelagoRidge {
  from: ArchipelagoIslandId
  to: ArchipelagoIslandId
  /** 脊顶水深（正数）。 */
  depth: number
  width: number
}

export interface ArchipelagoLayout {
  id: 'scatter'
  islands: readonly ArchipelagoIsland[]
  ridges: readonly ArchipelagoRidge[]
}

const ISLAND_SHAPES: Record<
  ArchipelagoIslandId,
  Omit<ArchipelagoIsland, 'id' | 'center' | 'rotation'>
> = {
  // 建造岛：最大，一个小湾（k=2 的负瓣）和一条沙嘴（k=3 的正瓣），平顶。
  build: {
    radius: 31,
    aspect: 0.86,
    lobes: [
      [2, 0.07, 0.4],
      [3, 0.06, 2.1],
      [5, 0.025, -1],
      [9, 0.008, 0.7],
    ],
    halo: 13,
    crown: 0,
  },
  // 布景岛的尺寸以珊瑚秘湾为尺子：它的主岛平均半径约 10.5，上面摆得下一间小屋、
  // 四棵椰树和一片花园。阶段 A 第一版只有 4.5～10，用户指出种不下椰树、也没有
  // 海鸟活动的地方（2026-10-27），整体放大约一半。
  // 椰冠岛：圆胖，树冠穹顶靠植被做，地形只给一点隆起。
  'palm-crown': {
    radius: 15,
    aspect: 0.9,
    lobes: [
      [3, 0.07, 0.5],
      [5, 0.04, -1],
    ],
    halo: 11,
    crown: 0.6,
  },
  // 鸟岛：狭长、碎边，内陆起两三个低丘，荒凉；要给成群的鸟留出栖息的空地。
  bird: {
    radius: 14,
    aspect: 0.68,
    lobes: [
      [2, 0.1, 1.3],
      [4, 0.07, 0.2],
      [7, 0.04, 2.6],
    ],
    halo: 10,
    crown: 1.4,
  },
  // 瞭望岛：一端翘起的岬角，瞭望台放在高的一端。
  lookout: {
    radius: 11,
    aspect: 0.8,
    lobes: [
      [1, 0.16, 0.3],
      [3, 0.06, 1.7],
      [6, 0.03, -0.4],
    ],
    halo: 9,
    // 2026-10-27 用户要把瞭望岛也开放建造：可建地面必须正好是 GROUND_Y 那一档平地，
    // 原来的缓丘（1.1）压平。岬角的轮廓靠岸线谐波保留。
    crown: 0,
  },
  // 礁石滩：低平，浅滩最宽——主钓场和珊瑚最密的地方。
  'reef-rocks': {
    radius: 11,
    aspect: 0.82,
    lobes: [
      [2, 0.09, -0.6],
      [5, 0.05, 1.1],
    ],
    halo: 15,
    crown: 0,
  },
  // 漂流沙洲：最小的一座，两棵倒伏椰树的位置要够。
  sandbar: {
    radius: 7,
    aspect: 0.6,
    lobes: [[3, 0.08, 0.9]],
    halo: 8,
    crown: 0,
  },
}

function island(
  id: ArchipelagoIslandId,
  center: readonly [number, number],
  rotation: number,
): ArchipelagoIsland {
  return { id, center, rotation, ...ISLAND_SHAPES[id] }
}

/**
 * 自然散列：两三个小团，团内靠近、团间隔开阔深海。建造岛在左下一团，
 * 不在群岛几何中心，也不被别的岛环绕（规划 D3）。
 */
export const ARCHIPELAGO_LAYOUT: ArchipelagoLayout = {
  id: 'scatter',
  islands: [
    island('build', [-22, 39], -0.2),
    island('palm-crown', [-17.3, -22.1], 0.3),
    island('sandbar', [-78.6, 41], 1.2),
    island('bird', [22.3, -77.9], -0.5),
    // 鸟岛放大后，瞭望岛往外让一点，两岛之间仍隔着一道沙脊而不是粘成一块。
    island('lookout', [62, -68], 2.2),
    island('reef-rocks', [72.5, 9], 0.8),
  ],
  ridges: [
    { from: 'build', to: 'palm-crown', depth: 2.7, width: 12 },
    { from: 'bird', to: 'lookout', depth: 2.5, width: 10 },
  ],
}

export function findIsland(layout: ArchipelagoLayout, id: ArchipelagoIslandId): ArchipelagoIsland {
  const found = layout.islands.find((candidate) => candidate.id === id)
  if (!found) throw new Error(`布局 ${layout.id} 缺少岛 ${id}`)
  return found
}

/** 世界坐标 → 岛的局部坐标（去旋转、去压扁）。 */
function toLocal(island: ArchipelagoIsland, x: number, z: number): [number, number] {
  const dx = x - island.center[0],
    dz = z - island.center[1]
  const c = Math.cos(island.rotation),
    s = Math.sin(island.rotation)
  return [dx * c + dz * s, (-dx * s + dz * c) / island.aspect]
}

export function shoreRadius(island: ArchipelagoIsland, angle: number): number {
  let factor = 1
  for (const [k, amplitude, phase] of island.lobes)
    factor += amplitude * Math.sin(k * angle + phase)
  return island.radius * factor
}

/** 断崖起点离岸的距离随角度变化，浅滩不会是一个规整的圆环。 */
function haloWidth(island: ArchipelagoIsland, angle: number): number {
  const seed = island.center[0] * 0.13 + island.center[1] * 0.07
  return (
    island.halo * (1 + 0.24 * Math.sin(2 * angle + seed) + 0.12 * Math.sin(5 * angle - seed * 2))
  )
}

/** 岸线上一点（`offset` 沿径向外推，负数往陆地里收）。 */
export function shorePoint(island: ArchipelagoIsland, angle: number, offset = 0): [number, number] {
  const radius = shoreRadius(island, angle) + offset
  const lx = Math.cos(angle) * radius,
    lz = Math.sin(angle) * radius * island.aspect
  const c = Math.cos(island.rotation),
    s = Math.sin(island.rotation)
  return [island.center[0] + lx * c - lz * s, island.center[1] + lx * s + lz * c]
}

/** 离岸距离（世界单位，近似）：负数在陆地内。 */
export function shoreDistance(island: ArchipelagoIsland, x: number, z: number): number {
  const [lx, lz] = toLocal(island, x, z)
  const angle = Math.atan2(lz, lx)
  return Math.hypot(lx, lz) - shoreRadius(island, angle)
}

export function islandSurfaceHeight(island: ArchipelagoIsland, x: number, z: number): number {
  const [lx, lz] = toLocal(island, x, z)
  const angle = Math.atan2(lz, lx)
  const d = Math.hypot(lx, lz) - shoreRadius(island, angle)
  if (d < -BEACH_WIDTH) {
    if (island.crown <= 0) return GROUND_Y
    // 布景岛的缓丘：两个错位的鼓包，避免读成一个锥。
    const inland = -d - BEACH_WIDTH
    const rise = THREE.MathUtils.smoothstep(inland, 0, island.radius * 0.55)
    const ripple = 0.75 + 0.25 * Math.sin(angle * 2 + island.rotation * 3)
    return GROUND_Y + island.crown * rise * ripple
  }
  if (d < 0) return GROUND_Y * Math.sin(((-d / BEACH_WIDTH) * Math.PI) / 2)
  const halo = haloWidth(island, angle)
  const dropping = THREE.MathUtils.smoothstep(d, halo, halo + DROP_WIDTH)
  // 礁坪不是一张平板：外半段叠一层低频起伏，深浅斑块就是参考视频里的礁斑。
  // 过了断崖必须归零，否则深海整片带噪声——既不平，也会让海床网格全部细分。
  const patches =
    0.4 *
    THREE.MathUtils.smoothstep(d, 4, 9) *
    (1 - dropping) *
    Math.sin(x * 0.23 + z * 0.11) *
    Math.cos(z * 0.19 - x * 0.08)
  const shallow = -Math.min(REEF_FLAT_DEPTH, d * 0.28 + d * d * 0.012) + patches
  return shallow - (-DEEP_FLOOR - REEF_FLAT_DEPTH) * dropping
}

function segmentDistance(
  x: number,
  z: number,
  a: readonly [number, number],
  b: readonly [number, number],
): number {
  const abx = b[0] - a[0],
    abz = b[1] - a[1]
  const t = THREE.MathUtils.clamp(
    ((x - a[0]) * abx + (z - a[1]) * abz) / (abx * abx + abz * abz),
    0,
    1,
  )
  return Math.hypot(x - a[0] - abx * t, z - a[1] - abz * t)
}

function ridgeHeight(layout: ArchipelagoLayout, ridge: ArchipelagoRidge, x: number, z: number) {
  const a = findIsland(layout, ridge.from).center,
    b = findIsland(layout, ridge.to).center
  // 脊线轻微摆动，读起来是自然沙脊而不是一条笔直的堤。
  const wobble = Math.sin(x * 0.09 + z * 0.05) * ridge.width * 0.25
  const s = segmentDistance(x, z, a, b) + wobble
  const half = ridge.width * 0.5
  return (
    -ridge.depth -
    (-DEEP_FLOOR - ridge.depth) * THREE.MathUtils.smoothstep(s, half, half + DROP_WIDTH)
  )
}

/** 群岛高度场：各岛取 max，再与水下沙脊取 max。远海收敛到固定深度，不会读成远丘。 */
export function archipelagoHeight(layout: ArchipelagoLayout, x: number, z: number): number {
  let height = DEEP_FLOOR
  for (const candidate of layout.islands)
    height = Math.max(height, islandSurfaceHeight(candidate, x, z))
  // 沙脊比礁坪浅，必须无条件参与 max；只在深处才算会在 -3.4 处留一道台阶。
  if (height >= 0) return height
  for (const ridge of layout.ridges) height = Math.max(height, ridgeHeight(layout, ridge, x, z))
  return height
}

/** 岸线周长（世界单位），岸浪按它换算纹理重复次数。 */
export function shorePerimeter(island: ArchipelagoIsland): number {
  let length = 0
  let previous = shorePoint(island, 0)
  for (let i = 1; i <= 256; i++) {
    const point = shorePoint(island, (i / 256) * Math.PI * 2)
    length += Math.hypot(point[0] - previous[0], point[1] - previous[1])
    previous = point
  }
  return length
}
