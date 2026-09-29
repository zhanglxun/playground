import * as THREE from 'three'
import type { CellTerrain, CellTerrainOverride } from '../../domain/world/MapGrid'
import { jadeMotuRaise } from './jadePeakMotu'
import { jadeStreamChannel } from './jadePeakStream'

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
 *   56～77     海岸带（可建造，平；向沙滩多让出约 2～3 格）
 *   77～96     沙滩，缓缓下到水面（坡比约 6.3:1）
 *   96～132    潟湖浅盘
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

/** 孤峰顶的高度。主脊、地标与地形共用这一真值。 */
const PEAK_Y = 48

/** 外海收敛到的固定深度。一路斜下去会在半透明水面下读成远处的丘陵。 */
const ABYSS_Y = -13

export const JADE_RADII = {
  /** 山脚：由此向内起坡。山体要占住中央，不然就是一根锥子插在大绿饼上。 */
  peakFoot: 56,
  /** 海岸带外缘：由此向外入沙滩。 */
  coastEdge: 77,
  /**
   * 沙滩外缘 = 岸线。坡道宽 19、落差 3，坡比约 6.3:1。
   *
   * 原来是 88（宽 11、3.7:1）。珊瑚秘湾的"缓"主要来自陆地只高出水面 1.35，本主题的
   * `GROUND_Y` 是 3 且不能动（可建面都落在那个平面上），所以只能靠拉长坡道补偿。
   * **加宽沙滩不占可建面**：可建带在 `coastEdge`(77) 以内，这 8 个单位是从潟湖借的。
   */
  shore: 96,
  /** 潟湖外缘，礁环内侧。 */
  lagoonEdge: 132,
  /** 礁环外缘，此外是外海。 */
  reefEdge: 148,
} as const

/**
 * 多倍频角向噪声，均值 0、幅度约 ±1。
 *
 * 岸线细化使用周期噪声；整数倍角保证 atan2 的 ±π 接缝处连续。
 * 大尺度海湾、山脊与水道仍应有明确的设计骨架，噪声只负责打散规则边缘。
 */
function angularNoise(angle: number, seed: number): number {
  return (
    Math.sin(angle * 2 + seed) * 0.5 +
    Math.sin(angle * 4 - seed * 1.3) * 0.28 +
    Math.sin(angle * 6 + seed * 2.1) * 0.15 +
    Math.sin(angle * 11 - seed * 0.7) * 0.07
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
  // 近景海岸不用细碎高频尖角，避免高度场采样后读成锯齿。
  const n =
    Math.sin(angle * 2 + 1.7) * 0.5 +
    Math.sin(angle * 4 - 2.21) * 0.25 +
    Math.sin(angle * 6 + 3.57) * 0.1
  return n * 12 + Math.max(0, n) ** 3 * 18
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
 * 手工设计的主脊、鞍部与支脊；各节点控制局部高度和背坡宽度。
 * 共享给地形和节理岩片，避免装饰岩石与实际山势脱节。
 */
export const JADE_RIDGE = [
  { x: -34, z: 25, height: 13, width: 19 },
  { x: -25, z: 14, height: 34, width: 26 },
  { x: -14, z: 1, height: 28, width: 28 },
  { x: -4, z: -13, height: PEAK_Y, width: 30 },
  { x: 8, z: -20, height: 35, width: 26 },
  { x: 22, z: -12, height: 29, width: 23 },
  { x: 34, z: 3, height: 12, width: 20 },
] as const

/**
 * 侵蚀沟（fluting）：沟从峰顶放射下来，V 形沟底、圆钝沟脊。
 *
 * 原来的山面只有两个低频正弦叠成的 `gullies`，读成一整块光滑的绿锥。火山岛的山面真正的识别特征是
 * **从峰顶顺坡而下的竖向沟**：沟底积土长苔、沟脊露岩，光线一斜就有明暗节奏。
 *
 * - **沟距不等**：相位里叠了两个不同频率的谐波，沟不是等分的辐条；越往下沟略向一侧偏转（`0.05·rs`）。
 * - **两档尺度**：主沟 12 条左右 + 细沟，细沟只给主沟壁加碎变化。
 * - **遮罩**：峰顶附近（`rs<5..15`）为 0，所以峰顶高度不变；离地面不到 4～16 的低处为 0，
 *   山脚与海岸带不受影响；远端支脊（`rs>34`）渐弱，免得支脊被沟切碎。
 */
function fluteField(
  x: number,
  z: number,
  height: number,
): { mask: number; main: number; fine: number } {
  const dx = x - JADE_SUMMIT[0]
  const dz = z - JADE_SUMMIT[2]
  const rs = Math.hypot(dx, dz)
  const mask =
    THREE.MathUtils.smoothstep(height - GROUND_Y, 4, 16) *
    THREE.MathUtils.smoothstep(rs, 5, 15) *
    (1 - 0.55 * THREE.MathUtils.smoothstep(rs, 34, 58))
  if (mask <= 0) return { mask: 0, main: 0, fine: 0 }
  const theta = Math.atan2(dz, dx)
  const u =
    theta * 6 + 2.3 * Math.sin(theta * 3 + 0.8) + 1.1 * Math.sin(theta * 5 - 2.0) + 0.05 * rs
  const v = theta * 10 + 1.7 * Math.sin(theta * 4 + 0.3) + 0.09 * rs + 2
  // 细沟间距要 ≥ 网格步长的两倍才采得出来；离峰顶近处周长短，细沟会混叠成噪点，所以只在 rs 大处才出现。
  const fineMask = THREE.MathUtils.smoothstep(rs, 14, 26)
  return { mask, main: Math.abs(Math.sin(u)), fine: 0.6 + (Math.abs(Math.sin(v)) - 0.6) * fineMask }
}

/** 侵蚀沟造成的高度增量（世界单位，沟底为负、沟脊为正）。 */
export function jadeMountainFlutes(x: number, z: number, height: number): number {
  const { mask, main, fine } = fluteField(x, z, height)
  if (mask <= 0) return 0
  return mask * (5.5 * (Math.pow(main, 0.85) - 0.62) + 1.4 * (fine - 0.6))
}

/** 山体高度（绝对值，含 `GROUND_Y` 基面）。 */
function mountainHeight(x: number, z: number): number {
  let top = GROUND_Y
  for (let i = 0; i < JADE_RIDGE.length - 1; i++) {
    const a = JADE_RIDGE[i]!,
      b = JADE_RIDGE[i + 1]!
    const dx = b.x - a.x,
      dz = b.z - a.z
    const length = Math.hypot(dx, dz)
    const t = THREE.MathUtils.clamp(((x - a.x) * dx + (z - a.z) * dz) / (length * length), 0, 1)
    const rx = x - THREE.MathUtils.lerp(a.x, b.x, t)
    const rz = z - THREE.MathUtils.lerp(a.z, b.z, t)
    const side = (dx * rz - dz * rx) / length
    // 临海侧陡、背坡宽；脊线与鞍部先设计，再加低幅沟槽。
    const width = THREE.MathUtils.lerp(a.width, b.width, t) * (side > 0 ? 0.61 : 1.12)
    const d = Math.hypot(rx, rz) / width
    const profile = 1 - THREE.MathUtils.smoothstep(d, 0, 1)
    const crest = THREE.MathUtils.lerp(a.height, b.height, t)
    const gullies = Math.sin(x * 0.31 + z * 0.17) * Math.sin(z * 0.22 - x * 0.09)
    const relief = gullies * 1.35 * THREE.MathUtils.smoothstep(d, 0.1, 0.45) * profile
    top = Math.max(top, GROUND_Y + (crest - GROUND_Y) * profile + relief)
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
export function jadeNaturalHeight(x: number, z: number): number {
  const r = shapedRadius(x, z)
  const angle = Math.atan2(z, x)
  const { peakFoot, coastEdge, shore, lagoonEdge } = JADE_RADII

  if (r < peakFoot) {
    // 脊线骨架与缓基座相交，再平滑收回海岸带。
    const t = 1 - r / peakFoot
    // 基座要抬得起来：0.22×t^2.1 在半山腰只有 5 的高度，山和海岸带之间留下一圈平绿饼。
    const apron = GROUND_Y + (PEAK_Y - GROUND_Y) * 0.45 * Math.pow(t, 1.6) * ridge(angle)
    // 支脊曾越过 r=56 后被直接切到 y=3，产生 11.26 单位断崖。
    // 在保护的可建环带之前归零，边界两侧高度和一阶变化连续。
    const envelope = 1 - THREE.MathUtils.smoothstep(r, peakFoot - 12, peakFoot)
    const base = Math.max(mountainHeight(x, z), apron)
    // 沟只刻在山体上（遮罩保证峰顶与山脚不动），并且不许切穿到基面以下。
    const carved = Math.max(GROUND_Y, base + jadeMountainFlutes(x, z, base))
    return GROUND_Y + (carved - GROUND_Y) * envelope
  }
  if (r < coastEdge) return GROUND_Y // 海岸带：平

  // 岸线按角向噪声连续漂移；噪声高峰处自然拉出沙嘴。
  const shoreR = shore + shoreDrift(angle)

  if (r < shoreR) {
    // 沙滩：海岸带边缘下到水面。
    const t = (r - coastEdge) / (shoreR - coastEdge)
    const slope = GROUND_Y * (1 - THREE.MathUtils.smoothstep(t, 0, 1)) - 0.25 * t
    // 溪口：只在沙滩坡段冲出一道浅槽。`coastEdge` 处权重为 0，海岸带（平、可建）不受影响；
    // 到 `shoreR`（沙滩分支的终点，下一段是水下剖面）之前收回 0，否则岸线处会有一道断层。
    const cut =
      THREE.MathUtils.smoothstep(r, coastEdge, coastEdge + 4) *
      (1 - THREE.MathUtils.smoothstep(r, shoreR - 5, shoreR))
    return slope - 0.34 * cut * jadeStreamChannel(x, z)
  }
  // 一条连续海床剖面：礁斑在内外坡共用同一包络，避免两段抬升系数不同造成断层。
  const crest = Math.max(shoreR + 28, lagoonEdge + angularNoise(angle, 8.9) * 13)
  const basin = THREE.MathUtils.lerp(shoreR, crest, 0.43)
  const channel = THREE.MathUtils.smoothstep(Math.sin(angle * 3 + 0.7), 0.25, 0.95)
  const reefFloor = -1.25 - channel * 2.1
  let floor: number
  if (r < basin) {
    floor = THREE.MathUtils.lerp(-0.25, -3.2, THREE.MathUtils.smoothstep(r, shoreR, basin))
  } else if (r < crest) {
    floor = THREE.MathUtils.lerp(-3.2, reefFloor, THREE.MathUtils.smoothstep(r, basin, crest))
  } else {
    // 宽缓外坡替代窄带骤降；水道处更宽，轮廓不再是一条等宽蓝色边界。
    const outer = crest + 56 + channel * 22 + angularNoise(angle, 2.2) * 9
    floor = THREE.MathUtils.lerp(reefFloor, ABYSS_Y, THREE.MathUtils.smoothstep(r, crest, outer))
  }
  const innerFade = THREE.MathUtils.smoothstep(r, basin, crest - 3)
  const outerFade = 1 - THREE.MathUtils.smoothstep(r, crest + 3, crest + 29)
  // 沙洲（礁环上的小沙岛）：在礁斑抬升之后再把选定的几处抬到刚出水，见 `jadePeakMotu.ts`。
  return jadeMotuRaise(
    x,
    z,
    floor + reefPatchDensity(x, z) * 2.9 * innerFade * outerFade * (1 - channel * 0.65),
  )
}

/** 小舍外围的连续陆上通道；边缘平滑接回山脚，网格与模型共用同一高度场。 */
export function jadePeakHeight(x: number, z: number): number {
  const natural = jadeNaturalHeight(x, z)
  if (x < 40 || x > 60 || z < -36 || z > -12) return natural
  const distanceToBox = (minX: number, maxX: number, minZ: number, maxZ: number) =>
    Math.hypot(Math.max(minX - x, 0, x - maxX), Math.max(minZ - z, 0, z - maxZ))
  const distance = Math.min(
    distanceToBox(42, 44, -34, -22),
    distanceToBox(44, 46, -24, -18),
    distanceToBox(46, 48, -20, -14),
    distanceToBox(48, 58, -16, -14),
  )
  const weight = 1 - THREE.MathUtils.smoothstep(distance, 0, 2)
  return THREE.MathUtils.lerp(natural, GROUND_Y, weight)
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
export function cellCentre(x: number, y: number): [number, number] {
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
export function jadeTerrainAt(
  worldX: number,
  worldZ: number,
  heightAt = jadePeakHeight,
): CellTerrain {
  const half = JADE_GRID.cellSize / 2
  let lowest = Infinity
  let highest = -Infinity
  for (const dx of [-half, half])
    for (const dz of [-half, half]) {
      const h = heightAt(worldX + dx, worldZ + dz)
      lowest = Math.min(lowest, h)
      highest = Math.max(highest, h)
    }
  // "水"要整格都有一点深度：刚没过水面的冲浪带归滩坡。水上设施的码头端和航道只认
  // `water` 格（`resolveWaterfrontRoute`），按 0.05 判时浅滩舌带也算水，飞机会停在
  // 0.1 深的沙上。
  if (highest <= -0.15) return 'water'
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
export const JADE_SUMMIT: readonly [number, number, number] = [-4, PEAK_Y, -13]

/**
 * 岩壁、植被与地表配色共用坡度/露岩判断，避免树长进主岩面。
 *
 * `valley` / `crest` 是侵蚀沟的明暗因子（0～1）：沟底积土长苔，沟脊露岩。
 * `rock` 已把它们算进去——沟脊更容易露岩、沟底更容易留住植被，树因此自然长在沟里而不是沟脊上。
 */
export function jadeMountainSurface(
  x: number,
  z: number,
): { height: number; slope: number; rock: number; valley: number; crest: number } {
  const height = jadePeakHeight(x, z)
  const dx = (jadePeakHeight(x + 0.6, z) - jadePeakHeight(x - 0.6, z)) / 1.2
  const dz = (jadePeakHeight(x, z + 0.6) - jadePeakHeight(x, z - 0.6)) / 1.2
  const slope = Math.hypot(dx, dz)
  const steep =
    THREE.MathUtils.smoothstep(slope, 0.8, 1.65) * THREE.MathUtils.smoothstep(height, 10, 22)
  const summitCrest = THREE.MathUtils.smoothstep(height, 35, 46)
  const { mask, main } = fluteField(x, z, height)
  const valley = mask * (1 - THREE.MathUtils.smoothstep(main, 0.05, 0.55))
  const crest = mask * THREE.MathUtils.smoothstep(main, 0.72, 1)
  const exposure = THREE.MathUtils.clamp(
    Math.max(steep, summitCrest) + crest * 0.32 - valley * 0.4,
    0,
    1,
  )
  return { height, slope, rock: exposure, valley, crest }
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
