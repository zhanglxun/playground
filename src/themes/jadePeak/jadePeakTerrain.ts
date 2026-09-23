import * as THREE from 'three'
import type { CellTerrain, CellTerrainOverride } from '../../domain/world/MapGrid'

/**
 * 翡翠孤峰的地形：一个高度场函数，**不是烘死的网格**。
 *
 * 崖岛要塞的地形是 Blender 烘出来的，想改一道缓坡就得回 Blender 重导，于是那条不自然的
 * 缓坡从立项到停摆都没解决。这里地形只是一个函数，改一个数字就能试十版，可建格也直接从它
 * 推导——不像崖岛那样把保护区写成硬编码矩形，模型一改就静默失配。
 *
 * 剖面（自岛心向外）：
 * ```
 *   r=0        孤峰顶 PEAK_Y
 *   r≈56       山脚，落到海岸带高度（山占陆地约 64%，与参考图一致）
 *   56～72     海岸带（可建造，平；宽 16 单位，B1 实测这个宽度装得下整份设施目录）
 *   72～88     沙滩，缓缓下到水面（坡比约 5.3:1）
 *   88～132    潟湖浅盘
 *   132～148   礁环（抬起，接近水面，破浪）
 *   >148      外海，快速收敛到定深
 * ```
 */

/**
 * 可建造地面的高度。海岸带是平的，设施都落在这个面上。
 *
 * 压到 3.0 是**沙滩缓不缓的关键**：珊瑚秘湾实测坡比约 2.3:1，而它的"缓"主要来自陆地只
 * 高出水面 1.35，不是靠超长坡道。初版 6.0 配 4 单位坡道是 0.67:1，陡了三倍半，岸线像
 * 被切了一刀。
 */
export const GROUND_Y = 3

/** 孤峰顶的高度。相对海岸带约 29，是全场唯一的竖向重音。 */
const PEAK_Y = 40

/** 外海收敛到的固定深度。一路斜下去会在半透明水面下读成远处的丘陵。 */
const ABYSS_Y = -13

export const JADE_RADII = {
  /** 山脚：由此向内起坡。山体要占住中央，不然就是一根锥子插在大绿饼上。 */
  peakFoot: 56,
  /** 海岸带外缘：由此向外入沙滩。 */
  coastEdge: 72,
  /** 沙滩外缘 = 岸线。坡道宽 16、落差 3，坡比约 5.3:1，比珊瑚秘湾（实测 2.3:1）还缓。 */
  shore: 88,
  /** 潟湖外缘，礁环内侧。 */
  lagoonEdge: 132,
  /** 礁环外缘，此外是外海。 */
  reefEdge: 148,
} as const

/**
 * 多倍频角向噪声，均值 0、幅度约 ±1。
 *
 * **自然形态靠它，不靠"摆特征"。** 初版的沙嘴是三个 `smoothstep` 摆出来的对称鼓包，
 * 礁环是把岛的轮廓等比放大一圈——同心、等宽、等高。两处的人工感都来自"参数是规则的"，
 * 加再多特征也盖不住。换成连续噪声之后，形态是**涌现**出来的：某个方位恰好噪声高就长出
 * 一条沙嘴，别处就只是海岸自然起伏。
 */
function angularNoise(angle: number, seed: number): number {
  return (
    Math.sin(angle * 2 + seed) * 0.5 +
    Math.sin(angle * 3.7 - seed * 1.3) * 0.28 +
    Math.sin(angle * 6.1 + seed * 2.1) * 0.15 +
    Math.sin(angle * 11.3 - seed * 0.7) * 0.07
  )
}

/** 二维值噪声，0～1。用来做礁斑这类**没有方向性**的形态。 */
function patchNoise(x: number, z: number, scale: number): number {
  const px = x * scale,
    pz = z * scale
  const ix = Math.floor(px),
    iz = Math.floor(pz)
  const fx = px - ix,
    fz = pz - iz
  const h = (a: number, b: number) => {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
    return n - Math.floor(n)
  }
  const u = fx * fx * (3 - 2 * fx),
    v = fz * fz * (3 - 2 * fz)
  return (
    h(ix, iz) * (1 - u) * (1 - v) +
    h(ix + 1, iz) * u * (1 - v) +
    h(ix, iz + 1) * (1 - u) * v +
    h(ix + 1, iz + 1) * u * v
  )
}

/**
 * 礁斑：潟湖外段与礁环一带**没有方向性**的浅滩块。
 *
 * 参考的环礁乐园地图里，礁是水里深浅不一的斑块，不是一条凸起的带子。把它做成二维噪声
 * 抬高海床，而不是沿半径做一条带——后者无论怎么加噪声，读出来都还是"一圈东西"。
 */
export function reefPatchDensity(x: number, z: number): number {
  const coarse = patchNoise(x, z, 0.035)
  const fine = patchNoise(x + 91, z - 47, 0.085)
  // 只有噪声高的那部分才抬起来，低的地方保持深水——斑块之间要有真正的沟。
  const blob = Math.max(0, coarse * 0.72 + fine * 0.28 - 0.52) / 0.48
  return Math.pow(blob, 0.8)
}

/** 某个方位上礁外缘的实际半径。浪花带要贴着它——用常数的话浪就浮在礁外面了。 */
export function reefEdgeAt(angle: number): number {
  return JADE_RADII.reefEdge + angularNoise(angle, 2.2) * 11
}

/**
 * 某个方位上岸线相对基准的外推距离。
 *
 * 线性项让整条海岸缓缓起伏；三次项只在噪声的高峰处才显著，于是**沙嘴是自己长出来的**，
 * 而不是我在某几个角度上摆了三个鼓包。
 */
export function shoreDrift(angle: number): number {
  const n = angularNoise(angle, 1.7)
  return n * 13 + Math.max(0, n) ** 3 * 34
}

/** 让正圆变成不规则岛形：三个低频谐波，不加噪声，灰模阶段要能一眼看懂。 */
function lobe(angle: number): number {
  return (
    1 +
    0.13 * Math.sin(angle * 2 + 0.7) +
    0.08 * Math.sin(angle * 3 - 1.4) +
    0.05 * Math.sin(angle * 5 + 2.1)
  )
}

/** 山脊：孤峰不是一个圆锥，是几道放射状山脊夹着沟谷。 */
function ridge(angle: number): number {
  return 0.82 + 0.18 * Math.cos(angle * 4 + 0.5) + 0.06 * Math.cos(angle * 7 - 1.1)
}

/**
 * 主峰与次峰。
 *
 * 初版用一条剖面曲线 `f(r)` 生成山体——凸曲线出来是一根锥子，改成凹曲线又塌成一张带沟的
 * 饼。**单一剖面曲线做不出火山岛的体量**：参考图里是一座主峰带两道次级峰，脊线是锯齿状的。
 * 所以改成几个峰的高度场取 `max`，再叠一层基座把它们连成一体。
 */
const SUMMITS = [
  { x: 0, z: -10, height: 40, reach: 54 },
  { x: -26, z: 20, height: 31, reach: 38 },
  { x: 28, z: 18, height: 26, reach: 33 },
] as const

/** 绕峰的放射状沟脊：让侧坡有棱有沟，不是光滑的圆锥面。 */
function flutes(angle: number, seed: number): number {
  return 0.86 + 0.14 * Math.cos(angle * 6 + seed) + 0.05 * Math.cos(angle * 11 - seed * 1.7)
}

/** 山体高度（绝对值，含 `GROUND_Y` 基面）。 */
function mountainHeight(x: number, z: number): number {
  let top = GROUND_Y
  for (const [i, s] of SUMMITS.entries()) {
    const dx = x - s.x,
      dz = z - s.z
    const d = Math.hypot(dx, dz)
    const flute = flutes(Math.atan2(dz, dx), i * 2.1)
    const u = d / (s.reach * flute)
    if (u >= 1) continue
    // 凸falloff：山脚收得住，峰顶才立得起来。
    const profile = Math.pow(1 - u, 1.35)
    top = Math.max(top, GROUND_Y + (s.height - GROUND_Y) * profile)
  }
  return top
}

/** 极坐标半径，按方位做不规则化之后的"等效半径"。 */
export function shapedRadius(x: number, z: number): number {
  const angle = Math.atan2(z, x)
  return Math.hypot(x, z) / lobe(angle)
}

/**
 * 任意点的地面高度。水面在 0。
 *
 * 海岸带刻意做成**平的**：设施要落在同一个面上，斜坡上的建造面是另一个系统的问题
 * （见台地地形系统），本主题不碰。
 */
export function jadePeakHeight(x: number, z: number): number {
  const r = shapedRadius(x, z)
  const angle = Math.atan2(z, x)
  const { peakFoot, coastEdge, shore, lagoonEdge, reefEdge } = JADE_RADII

  if (r < peakFoot) {
    // 山体：几个峰取 max，再叠一层缓基座把它们连到平坦海岸带上。
    const t = 1 - r / peakFoot
    // 基座要抬得起来：0.22×t^2.1 在半山腰只有 5 的高度，山和海岸带之间留下一圈平绿饼。
    const apron = GROUND_Y + (PEAK_Y - GROUND_Y) * 0.45 * Math.pow(t, 1.6) * ridge(angle)
    return Math.max(mountainHeight(x, z), apron)
  }
  if (r < coastEdge) return GROUND_Y // 海岸带：平

  // 岸线按角向噪声连续漂移；噪声高峰处自然拉出沙嘴。
  const shoreR = shore + shoreDrift(angle)

  if (r < shoreR) {
    // 沙滩：海岸带边缘下到水面。
    const t = (r - coastEdge) / (shoreR - coastEdge)
    return GROUND_Y * (1 - THREE.MathUtils.smoothstep(t, 0, 1)) - 0.25 * t
  }
  // 以下各段都以**相邻段的端点值**为起止，段与段之间必须连续：
  // 初版潟湖外缘收在 -0.40、礁环起点却是 -3.00，接缝处是一圈 2.6 单位的断崖。
  const LAGOON_FLOOR = -3.2
  const REEF_INNER = -1.1
  const REEF_OUTER = -9

  // 礁环**不能是岛轮廓的等比放大**——同心等宽的一圈凸起，一眼就是人工的。
  // 给它自己的一套噪声：内外缘各自漂移，宽度因此处处不同。
  const lagoonEdgeR = lagoonEdge + angularNoise(angle, 8.9) * 13
  const reefEdgeR = reefEdge + angularNoise(angle, 2.2) * 11

  if (r < lagoonEdgeR) {
    // 潟湖浅盘：近岸浅 → 中段最深 → 靠礁环一侧回升。起点跟着岸线漂移，
    // 否则沙舌根部会和潟湖底对不上，接缝处出现台阶。
    const t = THREE.MathUtils.clamp((r - shoreR) / (lagoonEdgeR - shoreR), 0, 1)
    const base =
      t < 0.45
        ? THREE.MathUtils.lerp(-0.25, LAGOON_FLOOR, THREE.MathUtils.smoothstep(t / 0.45, 0, 1))
        : THREE.MathUtils.lerp(
            LAGOON_FLOOR,
            REEF_INNER,
            THREE.MathUtils.smoothstep((t - 0.45) / 0.55, 0, 1),
          )
    // 潟湖外半段也撒礁斑，整片均匀的绿松石才不会读成一块塑料。
    return base + reefPatchDensity(x, z) * 2.2 * THREE.MathUtils.smoothstep(t, 0.3, 0.8)
  }
  if (r < reefEdgeR) {
    // 礁区底面：整体还是内浅外深，但**礁斑由二维噪声抬起来**，斑块之间留深沟。
    const t = (r - lagoonEdgeR) / (reefEdgeR - lagoonEdgeR)
    const floor = THREE.MathUtils.lerp(
      REEF_INNER,
      REEF_OUTER,
      THREE.MathUtils.smoothstep(t, 0.2, 1),
    )
    // 靠外缘礁斑逐渐消失，不然礁会一直长到深海里。
    const fade = 1 - THREE.MathUtils.smoothstep(t, 0.55, 1)
    return floor + reefPatchDensity(x, z) * 3.4 * fade
  }
  // 外海：出礁环之后快速收敛到定深，不再继续下斜——一路斜下去会在半透明水面下
  // 读成远处的丘陵，参考图里的外海是一片平整的深蓝。
  const t = (r - reefEdgeR) / 26
  return THREE.MathUtils.lerp(REEF_OUTER, ABYSS_Y, THREE.MathUtils.smoothstep(t, 0, 1))
}

export const JADE_GRID = {
  width: 176,
  height: 176,
  cellSize: 2,
  originWorldX: -176,
  originWorldZ: -176,
  buildableRadius: 300,
}

/** 格心的世界坐标。 */
function cellCentre(x: number, y: number): [number, number] {
  return [
    JADE_GRID.originWorldX + (x + 0.5) * JADE_GRID.cellSize,
    JADE_GRID.originWorldZ + (y + 0.5) * JADE_GRID.cellSize,
  ]
}

/**
 * 地形分类**由高度场推导**，不写坐标字面量。
 *
 * 判定用整格的四角而不只是格心：半个格子悬在沙滩上的设施同样是穿帮。
 */
export function jadeTerrainAt(worldX: number, worldZ: number): CellTerrain {
  const half = JADE_GRID.cellSize / 2
  let lowest = Infinity
  let highest = -Infinity
  for (const dx of [-half, half])
    for (const dz of [-half, half]) {
      const h = jadePeakHeight(worldX + dx, worldZ + dz)
      lowest = Math.min(lowest, h)
      highest = Math.max(highest, h)
    }
  if (highest <= 0.05) return 'water'
  // 整格必须完整落在平坦海岸带上：山坡和沙滩都不可建。
  if (lowest < GROUND_Y - 0.01 || highest > GROUND_Y + 0.01) return 'background'
  return 'buildable'
}

export function jadeTerrainOverrides(): CellTerrainOverride[] {
  const result: CellTerrainOverride[] = []
  for (let y = 0; y < JADE_GRID.height; y++)
    for (let x = 0; x < JADE_GRID.width; x++) {
      const [wx, wz] = cellCentre(x, y)
      const terrain = jadeTerrainAt(wx, wz)
      if (terrain !== 'buildable') result.push({ coordinate: { x, y }, terrain })
    }
  return result
}

/** 峰顶，相机聚焦与引导的目标。 */
export const JADE_SUMMIT: readonly [number, number, number] = [0, PEAK_Y, 0]

/**
 * 入口格**从高度场推导**，不写坐标字面量。
 *
 * 初版手写了一个 `{x:64,y:86}`，实际落在沙滩坡道上（判定 background）——正是约定里
 * 要避免的那类"猜出来的坐标"。这里取南侧海岸带上离岛心最近的可建格。
 */
export function jadeEntranceCell(): { x: number; y: number } {
  let best: { x: number; y: number; score: number } | null = null
  for (let y = 0; y < JADE_GRID.height; y++)
    for (let x = 0; x < JADE_GRID.width; x++) {
      const [wx, wz] = cellCentre(x, y)
      if (wz <= 0) continue // 只在南半侧找，入口朝向镜头初始方位
      if (jadeTerrainAt(wx, wz) !== 'buildable') continue
      // 越靠正南、越靠海岸带外缘越好：入口该在临海一侧。
      const score = wz - Math.abs(wx) * 0.6
      if (!best || score > best.score) best = { x, y, score }
    }
  if (!best) throw new Error('翡翠孤峰：没有可用的入口格')
  return { x: best.x, y: best.y }
}

/** 可建格数与面积——阶段 B 的填充验证要先看这两个数。 */
export function jadeBuildableStats(): { cells: number; area: number; ratio: number } {
  let cells = 0
  for (let y = 0; y < JADE_GRID.height; y++)
    for (let x = 0; x < JADE_GRID.width; x++) {
      const [wx, wz] = cellCentre(x, y)
      if (jadeTerrainAt(wx, wz) === 'buildable') cells++
    }
  return {
    cells,
    area: cells * JADE_GRID.cellSize * JADE_GRID.cellSize,
    ratio: cells / (JADE_GRID.width * JADE_GRID.height),
  }
}
