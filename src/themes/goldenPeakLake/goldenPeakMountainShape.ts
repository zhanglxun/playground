import * as THREE from 'three'

/**
 * 两座主峰的形体：**高度场函数**，渲染网格与地表查询共用（同翡翠孤峰）。
 *
 * 前两版的教训：R3 的竖向岩板与等高线棱锥读成"刀砍的折面"，太尖太硬；R4/R5 的三角控制点 +
 * Loop 细分又把山磨成一团没有骨架的泥。翡翠孤峰之所以耐看，是因为
 * 1. 先设计骨架（左山：山脚轮廓 + 三级岩壁的位置；右山：主脊、岩肩、鞍部、副峰）；
 * 2. 剖面一律用 smoothstep——崖顶是圆肩、崖脚是圆角，没有一处是折线；
 * 3. 再刻放射状的侵蚀沟，沟底积土长树、沟脊露岩；
 * 4. 岩、草、雪、树都从同一份"坡度 / 台面 / 沟"的判断里长出来，过渡是连续的。
 *
 * 高度都是相对谷底（`GROUND_Y`）的值。+z 朝南，正对开局镜头。
 */

export interface MountainSample {
  height: number
  slope: number
  dx: number
  dz: number
}

export interface MountainSurface {
  /** 相对谷底的高度；山外为 0。 */
  height(x: number, z: number): number
  sample(x: number, z: number): MountainSample
  /** 网格取样范围（世界坐标）。 */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
}

const smooth = THREE.MathUtils.smoothstep
const lerp = THREE.MathUtils.lerp
const TAU = Math.PI * 2

/** 多项式平滑并集：两座山脊相交处不留硬折痕（max 会留下一条 V 形交线）。 */
function smax(a: number, b: number, k: number): number {
  // 圆角半径不超过较高者的一半：两边都贴地（0）时不能凭空鼓出一圈。
  const kk = Math.min(k, Math.max(a, b) * 0.5)
  if (kk <= 1e-6) return Math.max(a, b)
  const h = Math.max(kk - Math.abs(a - b), 0) / kk
  return Math.max(a, b) + h * h * kk * 0.25
}

/** 周期 Catmull-Rom：按方位角插值山脚半径，轮廓上没有折角（线性插值会在每个控制方位折一下）。 */
function periodicSpline(values: readonly number[], angle: number): number {
  const n = values.length
  const f = (((angle / TAU) % 1) + 1) % 1
  const t = f * n
  const i = Math.floor(t)
  const u = t - i
  const p0 = values[(i - 1 + n) % n]!,
    p1 = values[i % n]!,
    p2 = values[(i + 1) % n]!,
    p3 = values[(i + 2) % n]!
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * u +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u +
      (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u)
  )
}

/** 角度差，落在 (-π, π]。 */
function angleDelta(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b))
}

function sampler(height: (x: number, z: number) => number) {
  return (x: number, z: number): MountainSample => {
    const e = 0.5
    const dx = (height(x + e, z) - height(x - e, z)) / (2 * e)
    const dz = (height(x, z + e) - height(x, z - e)) / (2 * e)
    return { height: height(x, z), slope: Math.hypot(dx, dz), dx, dz }
  }
}

/**
 * 方形软垫：山站底座处把高度压平。比底座高的山面在 `fade` 单位内缓缓削下来；比底座低的
 * 一侧只留 3 单位的圆沿——站台前面自然落下去，缆线从空中进站，不是被一圈平台垫着。
 */
function pad(
  h: number,
  x: number,
  z: number,
  centre: readonly [number, number],
  half: readonly [number, number],
  level: number,
  fade: number,
): number {
  const d = Math.max(Math.abs(x - centre[0]) - half[0], Math.abs(z - centre[1]) - half[1], 0)
  return lerp(level, h, smooth(d, 0, h > level ? fade : Math.min(fade, 4)))
}

// ─── 左山：退台圆顶（优胜美地式花岗岩墙 + 植被台地） ─────────────────────────────

export const MASSIF_CENTRE = { x: -62, z: -112 } as const

/**
 * 山脚半径，从正东起每 36° 一个（atan2(z, x)，+z 朝南）。东南两个方位收得紧：瀑布那面
 * 墙要直落湖湾、西隧道口贴着墙脚；西面和北面舒展开，做成缓缓落下去的林坡。
 */
const MASSIF_FOOT = [64, 54, 52, 60, 80, 92, 86, 76, 70, 66] as const

/**
 * 三级岩壁：`at` 是崖面在山脚半径里的位置（0 山心、1 山脚），`rise` 是这一级崖高。
 * 每级的位置用**各自不同**的谐波起伏——同步起伏会读成同心的婚礼蛋糕。
 */
const MASSIF_TIERS = [
  { at: 0.93, rise: 15, wobble: (a: number) => 0.022 * Math.sin(3 * a + 0.4) + 0.012 * Math.sin(7 * a - 1) },
  { at: 0.79, rise: 14, wobble: (a: number) => 0.03 * Math.sin(2 * a + 2.1) + 0.015 * Math.sin(5 * a + 0.3) },
  { at: 0.65, rise: 14, wobble: (a: number) => 0.025 * Math.sin(3 * a - 0.8) + 0.015 * Math.sin(6 * a + 1.7) },
  { at: 0.51, rise: 12, wobble: (a: number) => 0.025 * Math.sin(2 * a + 1.1) + 0.012 * Math.sin(5 * a - 2.3) },
] as const

/** 山脚碎石裙与台面整体外倾、山顶圆穹的高度。 */
const MASSIF_APRON = 5
const MASSIF_TILT = 4
const MASSIF_CAP = 13

/** 瀑布那面主岩壁的方位（弧度，atan2(z, x)）：三级在这里并成一面跨越中段的大墙。 */
export const MASSIF_WALL_BEARING = 1.08
/** 瀑布方位：主岩壁偏西，从镜头看在西隧道口左边。这里几级岩带合成一面直上直下的崖。 */
export const MASSIF_FALL_BEARING = MASSIF_WALL_BEARING + 0.24

/** 主岩壁权重：瀑布方位附近为 1。 */
function wallWeight(angle: number): number {
  const d = angleDelta(angle, MASSIF_WALL_BEARING) / 0.42
  return Math.exp(-d * d)
}

/** 竖向侵蚀纹：花岗岩墙面上一道道竖沟。返回半径偏移（世界单位）。 */
export function massifFlute(angle: number): number {
  const u = 11 * angle + 1.1 * Math.sin(3 * angle + 0.6)
  return 1.8 * (Math.pow(Math.abs(Math.sin(u)), 0.8) - 0.55) + 0.55 * Math.sin(23 * angle + 0.7)
}

/**
 * 某一级崖带上的圆岩柱：半径方向的外鼓（世界单位，正值往外）。`|sin|^0.85` 的截面接近半圆，阳光下一侧亮一侧暗、
 * 两柱之间收成一道窄缝——花岗岩柱状节理风化后的样子。约 16 根一圈，正面看是六七块大岩垛。
 */
export function massifPillar(angle: number, tier: number): number {
  const u = massifPillarPhase(angle, tier)
  return 5 * (Math.pow(Math.abs(Math.sin(u)), 0.85) - 0.62) + 0.5 * Math.sin(29 * angle + tier * 4.6)
}

/** 岩柱的相位：`floor(u / π)` 是第几块岩垛（上色时每块各自偏冷偏暖）。 */
export function massifPillarPhase(angle: number, tier: number): number {
  return 8 * angle + tier * 2.3 + 0.4 + 0.9 * Math.sin(3 * angle + tier)
}

/**
 * 断台：某一级台面在这些方位上收没，上下两段崖并成一面高墙——台层不再是一圈圈的同心环。
 * `tier` 是被并掉的那一级（并到它下面一级的崖身后）。
 */
const MASSIF_MERGES = [
  { tier: 1, at: 2.4, width: 0.22 },
  { tier: 2, at: 1.5, width: 0.18 },
  { tier: 3, at: 2.05, width: 0.2 },
  { tier: 2, at: -2.9, width: 0.3 },
] as const

/**
 * 各级崖高随方位变化、三级之和不变：台面高低错落（不是一圈等高的平台），山顶仍是同一个点。
 */
function tierRises(angle: number): number[] {
  const v = [
    0.18 * Math.sin(2 * angle + 0.7) + 0.07 * Math.sin(5 * angle - 1.2),
    0.16 * Math.sin(3 * angle + 2.4) + 0.06 * Math.sin(4 * angle),
    0.14 * Math.sin(2 * angle - 1.9) + 0.06 * Math.sin(6 * angle + 0.5),
  ]
  const rises = MASSIF_TIERS.map((t, i) => t.rise * (1 + (v[i] ?? 0)))
  const last = MASSIF_TIERS.length - 1
  rises[last] = MASSIF_TIERS.reduce((sum, t) => sum + t.rise, 0) - rises.slice(0, last).reduce((a, b) => a + b, 0)
  return rises
}

/** 某方位的山脚半径。 */
export function massifFoot(angle: number): number {
  return periodicSpline(MASSIF_FOOT, angle)
}

/** 左山的背坡程度（0 正面 ～ 1 正北背坡）：背坡是连续林坡，林线与露岩都按它放宽。 */
export function massifBackness(x: number, z: number): number {
  const angle = Math.atan2(z - MASSIF_CENTRE.z, x - MASSIF_CENTRE.x)
  return Math.max(smooth(-Math.sin(angle), -0.1, 0.8), 0.6 * smooth(-Math.cos(angle), 0.5, 1))
}

/** 左山在某点的形体参数：相对半径、方位，以及该方位上的崖面松紧。 */
function massifFrame(x: number, z: number) {
  const dx = x - MASSIF_CENTRE.x,
    dz = z - MASSIF_CENTRE.z
  const angle = Math.atan2(dz, dx)
  const front = smooth(Math.sin(angle), -0.2, 0.7) // 朝南（朝镜头）的一面
  const r = Math.hypot(dx, dz) + massifFlute(angle) * (0.45 + 0.55 * front)
  return { angle, rho: r / massifFoot(angle), front }
}

/** 左山高度（相对谷底，未压山站底座）。 */
function massifRaw(x: number, z: number): number {
  const { angle, rho } = massifFrame(x, z)
  if (rho > 1.2) return 0
  const north = smooth(-Math.sin(angle), -0.1, 0.9)
  const west = smooth(-Math.cos(angle), 0.2, 0.9)
  const wall = wallWeight(angle)
  // 崖面松紧（相对半径单位）：正面是陡崖，西面是带草的缓台，背坡几乎拉成一整面连续坡。
  // 瀑布槽里几级崖叠成一面，崖脚稍放圆一点（叠起来的折角会更硬）。
  const fallSlot = Math.exp(-((angleDelta(angle, MASSIF_FALL_BEARING) / 0.17) ** 2))
  const width = (0.027 * (1 + 0.8 * west) + 0.22 * north) * (1 + 0.3 * fallSlot)
  const at = MASSIF_TIERS.map((tier) => tier.at + tier.wobble(angle))
  // 主岩壁：第二、三级在瀑布方位并到第一级身后，三段崖连成一面大墙。
  at[1] = lerp(at[1]!, at[0]! - 0.03, wall)
  at[2] = lerp(at[2]!, at[0]! - 0.06, wall * 0.9)
  at[3] = lerp(at[3]!, at[0]! - 0.09, wall * 0.8)
  // 瀑布槽：几级岩带收成一面直崖，水帘贴着它竖直落下。
  for (let i = 1; i < at.length; i++) at[i] = lerp(at[i]!, at[0]! - 0.02 * i, fallSlot)
  for (const merge of MASSIF_MERGES) {
    const d = angleDelta(angle, merge.at) / merge.width
    const k = Math.exp(-d * d)
    at[merge.tier] = lerp(at[merge.tier]!, at[merge.tier - 1]! - 0.04, k)
  }
  const rises = tierRises(angle)
  // 朝湖的一面（东南到南）：碎石裙压低、外缘收短，墙脚直接落进水里。
  const lakeward = Math.exp(-((angleDelta(angle, 1.25) / 0.6) ** 2))
  let h = MASSIF_APRON * (1 - 0.75 * lakeward) * (1 - smooth(rho, 0.8, 1.02))
  // 每一级崖带各有一排圆鼓的岩柱，相位错开：上下两级的岩垛不对齐，读成一块块花岗岩，
  // 而不是从顶到底一条条贯通的竖线。主岩壁上收小，大墙保持整面。
  const foot = massifFoot(angle)
  const pillarAmp = 1 - 0.6 * wall
  MASSIF_TIERS.forEach((_, i) => {
    const pillar = massifPillar(angle, i) * pillarAmp
    h += rises[i]! * smooth(at[i]! - rho - pillar / foot, -width, width)
  })
  h += MASSIF_TILT * Math.max(0, 1 - rho)
  // 圆穹：山顶不是平台，是一块慢慢鼓起来的穹顶（半穹顶的那种圆）。
  const capEdge = at[3]! - 0.04
  const cap = Math.max(0, 1 - rho / capEdge)
  h += MASSIF_CAP * (1 - (1 - cap) * (1 - cap))
  // 台面的小起伏：不是一级级的平板。
  h += 0.9 * Math.sin(x * 0.11 + z * 0.07) * Math.sin(z * 0.09 - x * 0.05) * smooth(h, 6, 20)
  // 外缘一圈连续裙摆：再远就落回谷底（朝湖一面收短）。
  // 山顶溪：从林间一路流到瀑布崖沿，刻一道浅槽（只在圆穹与顶台上，不切崖面）。
  const channel = 1 - smooth(massifStreamDistance(x, z), 0.8, 2.6)
  if (channel > 0) h -= 1.1 * channel * smooth(h, 44, 54)
  return h * (1 - smooth(rho, 1.0 - 0.04 * lakeward, 1.16 - 0.11 * lakeward))
}

/**
 * 山顶溪的折线（世界 xz）：从圆穹上的泉眼顺着瀑布方位弯弯曲曲流到崖沿外，瀑布的水从这里来。
 * 末端越过崖沿一点，刻槽在崖沿处收住（只刻高处）。
 */
export const MASSIF_STREAM: readonly (readonly [number, number])[] = Array.from(
  { length: 15 },
  (_, i) => {
    const r = 16 + i * 2.25
    const a = MASSIF_FALL_BEARING + 0.07 * Math.sin(r * 0.21 + 0.6) + 0.035 * Math.sin(r * 0.53)
    return [MASSIF_CENTRE.x + Math.cos(a) * r, MASSIF_CENTRE.z + Math.sin(a) * r] as const
  },
)

/** 到山顶溪的水平距离。 */
export function massifStreamDistance(x: number, z: number): number {
  let best = Infinity
  for (let i = 0; i < MASSIF_STREAM.length - 1; i++) {
    const [ax, az] = MASSIF_STREAM[i]!,
      [bx, bz] = MASSIF_STREAM[i + 1]!
    const ex = bx - ax,
      ez = bz - az
    const t = THREE.MathUtils.clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez), 0, 1)
    best = Math.min(best, Math.hypot(x - ax - ex * t, z - az - ez * t))
  }
  return best
}

/** 圆顶山顶站底座。 */
export const MASSIF_PAD = { x: -62, z: -111 } as const
const MASSIF_PAD_LEVEL = massifRaw(MASSIF_PAD.x, MASSIF_PAD.z)

function massifHeight(x: number, z: number): number {
  return pad(massifRaw(x, z), x, z, [MASSIF_PAD.x, MASSIF_PAD.z], [6, 5], MASSIF_PAD_LEVEL, 7)
}

export const MASSIF_SURFACE: MountainSurface = {
  height: massifHeight,
  sample: sampler(massifHeight),
  bounds: { minX: -164, maxX: 12, minZ: -206, maxZ: -46 },
}

// ─── 右山：马特洪式尖峰群（主峰 + 岩肩 + 鞍部 + 副峰 + 绿色山裙） ─────────────────

interface RidgeNode {
  x: number
  z: number
  /** 脊线高度（相对谷底）。 */
  h: number
  /** 横截面半宽：脊上圆、脚下缓，smoothstep 剖面。 */
  w: number
}

/**
 * 主峰向外伸出的五道山脊，每道从峰尖起。两条朝镜头（西南、东南）的脊撑起山站岩肩与东隧道
 * 所在的山裙；东脊经高鞍部接副峰；北脊与西脊是背面与峡谷一侧的轮廓。
 */
const HORN_TIP = { x: 68, z: -142, h: 93 } as const
/** 峰尖的设计位置（上色按它分东西坡）。 */
export const HORN_APEX_POINT = HORN_TIP
/**
 * 主峰向外伸出的五道山脊，每道从峰尖起。高处的脊也有 20 多单位宽——峰体是一座饱满的
 * 角峰，不是一根针。西南脊在 73 高处有一段宽缓的山肩，索道中间站坐在山肩的西南角上，
 * 背靠主峰、前面与西侧自然落下去。东脊经高鞍部接副峰。
 */
const HORN_RIDGES: readonly (readonly RidgeNode[])[] = [
  // 西南脊：峰尖 → 山肩（索道中间站）→ 一路下到峡谷口。
  [
    { x: 68, z: -142, h: 93, w: 40 },
    { x: 63, z: -133, h: 81, w: 38 },
    { x: 58, z: -125, h: 73, w: 36 },
    { x: 50, z: -113, h: 54, w: 36 },
    { x: 39, z: -99, h: 28, w: 36 },
    { x: 28, z: -88, h: 7, w: 30 },
  ],
  // 东南脊：一路下到东隧道口一带的山裙。
  [
    { x: 68, z: -142, h: 93, w: 38 },
    { x: 79, z: -127, h: 70, w: 34 },
    { x: 87, z: -112, h: 46, w: 34 },
    { x: 93, z: -97, h: 25, w: 34 },
    { x: 98, z: -84, h: 7, w: 28 },
  ],
  // 东脊：高鞍部 → 副峰 → 东坡。
  [
    { x: 68, z: -142, h: 93, w: 34 },
    { x: 82, z: -142, h: 64, w: 26 },
    { x: 96, z: -146, h: 77, w: 28 },
    { x: 112, z: -141, h: 52, w: 30 },
    { x: 131, z: -131, h: 16, w: 32 },
  ],
  // 北脊：背面。
  [
    { x: 68, z: -142, h: 93, w: 38 },
    { x: 64, z: -160, h: 68, w: 34 },
    { x: 55, z: -180, h: 32, w: 34 },
    { x: 47, z: -197, h: 8, w: 30 },
  ],
  // 西脊：峡谷一侧。
  [
    { x: 68, z: -142, h: 93, w: 36 },
    { x: 51, z: -150, h: 60, w: 30 },
    { x: 35, z: -156, h: 28, w: 30 },
    { x: 22, z: -160, h: 7, w: 24 },
  ],
]

/** 绿色山裙：连起各道脊的脚，整座山落到谷底的那一圈缓坡。 */
const HORN_APRON = { x: 72, z: -132, h: 44, foot: [66, 60, 56, 54, 62, 72, 76, 72, 68, 68] } as const

function ridgeHeight(ridge: readonly RidgeNode[], x: number, z: number): number {
  let best = 0
  for (let i = 0; i < ridge.length - 1; i++) {
    const a = ridge[i]!,
      b = ridge[i + 1]!
    const ex = b.x - a.x,
      ez = b.z - a.z
    const length2 = ex * ex + ez * ez
    const t = THREE.MathUtils.clamp(((x - a.x) * ex + (z - a.z) * ez) / length2, 0, 1)
    const d = Math.hypot(x - a.x - ex * t, z - a.z - ez * t)
    // 沿脊的高度用 smoothstep 过渡，脊上的节点不是一个个折点。
    const s = t * t * (3 - 2 * t)
    const crest = lerp(a.h, b.h, s)
    const width = lerp(a.w, b.w, t)
    const profile = 1 - smooth(d / width, 0, 1)
    best = smax(best, crest * profile, 4)
  }
  return best
}

/** 尖峰的侵蚀沟 / 雪槽：从峰尖放射下来，沟距不等。返回 { mask, groove }，groove 在沟底为 1。 */
export function hornCouloir(x: number, z: number, h: number): { mask: number; groove: number } {
  const dx = x - HORN_TIP.x,
    dz = z - HORN_TIP.z
  const rs = Math.hypot(dx, dz)
  const mask = smooth(h, 26, 46) * smooth(rs, 4, 12)
  if (mask <= 0) return { mask: 0, groove: 0 }
  const theta = Math.atan2(dz, dx)
  const u = theta * 7 + 2.1 * Math.sin(theta * 3 + 0.8) + 0.9 * Math.sin(theta * 5 - 2) + 0.04 * rs
  return { mask, groove: 1 - Math.pow(Math.abs(Math.sin(u)), 0.7) }
}

/**
 * 角峰的四个面：每个面是一张从峰尖往外倾的斜面（方向、坡度各不相同——南面朝镜头较缓，
 * 西面朝峡谷最陡，东面是铺雪原的缓面，北面背阴）。四张斜面取平滑最小值：面与面相交处收成
 * 一道圆棱，读成"金字塔的四条棱"，而不是五道脊叠出来的圆馒头。
 */
const HORN_FACES = [
  { dir: 1.62, slope: 1.45 }, // 南偏西（朝镜头）
  { dir: 0.28, slope: 1.6 }, // 东（雪原）
  { dir: -1.45, slope: 1.6 }, // 北
  { dir: 2.95, slope: 1.75 }, // 西（峡谷一侧，最陡）
] as const

/** 角峰面：返回高度、"离棱多近"（0 在面中、1 在棱上）与所在的面。 */
export function hornPyramid(x: number, z: number): { h: number; edge: number; face: number } {
  const dx = x - HORN_TIP.x,
    dz = z - HORN_TIP.z
  // 每张面的下降量；所在的面是下降量最大的那张（金字塔 = 各张斜面的最小值）。
  let first = -Infinity,
    second = -Infinity,
    face = 0
  HORN_FACES.forEach((f, i) => {
    const drop = (dx * Math.cos(f.dir) + dz * Math.sin(f.dir)) * f.slope
    if (drop > first) {
      second = first
      first = drop
      face = i
    } else if (drop > second) second = drop
  })
  const edge = 1 - smooth(first - second, 0, 7)
  // 棱收圆：两面下降量接近处用平滑最大值，棱线往下圆 ~1.75。
  const k = 7
  const hh = Math.max(k - (first - second), 0) / k
  const drop = first + hh * hh * k * 0.25
  return { h: HORN_TIP.h + 1.75 - drop, edge, face }
}

function hornRaw(x: number, z: number): number {
  const dx = x - HORN_APRON.x,
    dz = z - HORN_APRON.z
  const angle = Math.atan2(dz, dx)
  const rho = Math.hypot(dx, dz) / periodicSpline(HORN_APRON.foot, angle)
  let h = HORN_APRON.h * Math.pow(Math.max(0, 1 - rho), 1.7)
  for (const ridge of HORN_RIDGES) h = smax(h, ridgeHeight(ridge, x, z), 6)
  // 东隧道口的岩壁：洞口处山体陡起一面 26 高的崖，洞门直接嵌进崖面（同西洞口）——
  // 不然洞口落在缓坡上，路堑要挖成一道很深的 V 形缺口。
  {
    const rx = x - EAST_PORTAL.x,
      rz = z - EAST_PORTAL.z
    const along = rx * EAST_PORTAL.ix + rz * EAST_PORTAL.iz
    const across = Math.abs(-rx * EAST_PORTAL.iz + rz * EAST_PORTAL.ix)
    const cliff =
      26 *
      smooth(along, -1.2, 2.5) *
      (1 - smooth(across, 8 + 0.3 * along, 15 + 0.4 * along)) *
      (1 - smooth(along, 16, 30))
    if (cliff > 0) h = smax(h, cliff, 3)
  }
  // 角峰的块面压在山脊之上（只在高处起作用）。
  // 只在离峰尖 28 以内起作用、往外平滑淡出，低处仍由山脊和山裙决定。
  const reach = 1 - smooth(Math.hypot(x - HORN_TIP.x, z - HORN_TIP.z), 10, 28)
  if (reach > 0) h = lerp(h, smax(h, hornPyramid(x, z).h, 5), reach)
  // 峰尖收成一个圆润的尖，而不是一根针。
  const top = HORN_TIP.h - 12
  if (h > top) h = top + 12 * Math.tanh((h - top) / 12)
  // 雪槽：沟底下凹（≤ 4），沟脊不动；再叠一档细沟打散大面。
  const { mask, groove } = hornCouloir(x, z, h)
  const fine = Math.sin(Math.atan2(z - HORN_TIP.z, x - HORN_TIP.x) * 19 + Math.hypot(x - HORN_TIP.x, z - HORN_TIP.z) * 0.07)
  h -= mask * (4 * groove * groove + 0.8 * (1 - Math.abs(fine)))
  return Math.max(0, h)
}

/** 东隧道口（与 `TUNNELS` 一致，单测守着）。 */
export const EAST_PORTAL = { x: 79.5, z: -96, ix: 0.275, iz: -0.962 } as const

/** 尖峰西南脊岩肩上的索道中间站底座。 */
export const HORN_PAD = { x: 56.5, z: -125 } as const
const HORN_PAD_LEVEL = hornRaw(HORN_PAD.x, HORN_PAD.z)

/**
 * 山肩：站台处一个缓圆的小山包（不对称抛物面），平滑并进西南脊——把一道窄岩脊撑成能坐下一座
 * 站房的圆山肩，而不是站房立在一根岩柱顶上。
 */
function hornShoulder(x: number, z: number): number {
  // 不对称：朝峰体（北、东）宽缓，朝南面上来的缆线一侧收得快，不挡吊厢。
  const dx = x - HORN_PAD.x,
    dz = z - HORN_PAD.z
  return HORN_PAD_LEVEL - 0.045 * dx * dx - (dz > 0 ? 0.14 : 0.04) * dz * dz
}

function hornHeight(x: number, z: number): number {
  const h = smax(hornRaw(x, z), hornShoulder(x, z), 5)
  return pad(h, x, z, [HORN_PAD.x, HORN_PAD.z], [6, 5], HORN_PAD_LEVEL, 7)
}

export const HORN_SURFACE: MountainSurface = {
  height: hornHeight,
  sample: sampler(hornHeight),
  bounds: { minX: 6, maxX: 150, minZ: -212, maxZ: -62 },
}

/** 峰尖（取样求得，含圆尖与雪槽）。 */
export const MOUNTAIN_APEX = (() => {
  let best: { x: number; z: number; h: number } = { x: HORN_TIP.x, z: HORN_TIP.z, h: 0 }
  for (let dx = -4; dx <= 4; dx += 0.25)
    for (let dz = -4; dz <= 4; dz += 0.25) {
      const h = hornHeight(HORN_TIP.x + dx, HORN_TIP.z + dz)
      if (h > best.h) best = { x: HORN_TIP.x + dx, z: HORN_TIP.z + dz, h }
    }
  return best
})()

/** 主岩壁方位上的山心距离 → 世界坐标（瀑布、隧道口取样用）。 */
export function massifBearingPoint(angle: number, r: number): [number, number] {
  return [MASSIF_CENTRE.x + Math.cos(angle) * r, MASSIF_CENTRE.z + Math.sin(angle) * r]
}
