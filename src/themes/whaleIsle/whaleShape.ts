/**
 * 鲸屿的形体数学——鲸身、鳍、尾、眼睛、岛的地形全部从这里取数，没有第二份。
 *
 * **两套坐标**
 * - *直体空间* `(s, y, n)`：鲸是笔直的。`s` 沿脊柱，头为正；`y` 向上；`n` 横向，朝镜头为正。
 * - *世界空间*：先按姿势弯头弯尾（竖直面内），再把整条脊柱沿一段圆弧弯成新月形（水平面内）。
 *
 * 弯曲用**常曲率圆弧**，因为它有闭式解：同一条公式在 GLSL（鲸身顶点着色器）和 TS
 * （眼睛、喷水孔、水花的落点）里各写一份，结果必须一致，`whaleShape.test.ts` 守住 TS 侧的性质。
 *
 * 岛的可建地面不随姿势动（`groundSurfaceY` 是契约）：只有 `s > HEAD_JOINT` 和
 * `s < TAIL_JOINT` 的部分会弯，岛整个落在两个关节之间。
 */

/**
 * 整头鲸和它背上的岛一起放大的倍数。直体空间的数字都是放大前的；只有房子、树、人不跟着变——
 * 鲸变大、房子不变，岛才放得下一座渔村，也才像一座真的岛。
 */
export const WHALE_SCALE = 1.5
/** 脊柱水平弯曲半径：鲸把海湾抱在怀里，头尾都朝镜头收拢。 */
export const PLAN_RADIUS = 150
export const HEAD_JOINT = 66
export const HEAD_ARC = 22
export const TAIL_JOINT = -66
export const TAIL_ARC = 42
export const FLUKE_ARC = 26
/** 弯曲的中性轴高度。 */
export const SPINE_Y = -8

export interface WhalePose {
  /** 抬头角（弧度）。 */
  head: number
  /** 尾柄上扬角。 */
  tail: number
  /** 尾鳍相对尾柄再弯的角。 */
  fluke: number
  /** 胸鳍拍动（弧度量级）。 */
  flap: number
  /** 颈部整体下沉：沉睡时让脖子没进水里，沙滩之外什么都不露。 */
  dip: number
}

export const RESTING_POSE: WhalePose = { head: 0, tail: 0, fluke: 0, flap: 0, dip: 0 }

/** 下沉只作用在沙滩边缘之外，岛下的身体不动。 */
export const DIP_FROM = 62
export const DIP_TO = 73
function sink(s: number, dip: number): number {
  const t = Math.min(1, Math.max(0, (s - DIP_FROM) / (DIP_TO - DIP_FROM)))
  return dip * t * t * (3 - 2 * t)
}

export type Point3 = [number, number, number]

/** 一段常曲率弧：走了 `u`（≤ length）之后的位置与切角。 */
function arc(u: number, angle: number, length: number): [number, number, number] {
  const t = Math.min(Math.max(u, 0), length)
  const k = angle / length
  const phi = k * t
  // 小角度走级数，避免除以零。
  if (Math.abs(angle) < 1e-3) return [t, 0.5 * k * t * t, phi]
  return [Math.sin(phi) / k, (1 - Math.cos(phi)) / k, phi]
}

/** 只弯头尾，不做平面弯曲：返回直体空间里的新位置与切角（尾部切角取负号约定见下）。 */
export function bendWhale(s: number, y: number, n: number, pose: WhalePose): [Point3, number] {
  const v = y - SPINE_Y
  if (s > HEAD_JOINT) {
    const u = s - HEAD_JOINT
    const [px, py, phi] = arc(u, pose.head, HEAD_ARC)
    const rest = Math.max(0, u - HEAD_ARC)
    const cx = px + rest * Math.cos(phi)
    const cy = py + rest * Math.sin(phi)
    return [[HEAD_JOINT + cx - v * Math.sin(phi), SPINE_Y + cy + v * Math.cos(phi), n], phi]
  }
  if (s < TAIL_JOINT) {
    const u = TAIL_JOINT - s
    const [ax, ay, phi1] = arc(u, pose.tail, TAIL_ARC)
    const u2 = Math.max(0, u - TAIL_ARC)
    const [bx, by, phi2] = arc(u2, pose.fluke, FLUKE_ARC)
    const rest = Math.max(0, u2 - FLUKE_ARC)
    const lx = bx + rest * Math.cos(phi2)
    const ly = by + rest * Math.sin(phi2)
    const c = Math.cos(phi1),
      k = Math.sin(phi1)
    const cx = ax + lx * c - ly * k
    const cy = ay + lx * k + ly * c
    const phi = phi1 + phi2
    return [[TAIL_JOINT - cx + v * Math.sin(phi), SPINE_Y + cy + v * Math.cos(phi), n], -phi]
  }
  return [[s, y, n], 0]
}

/** 平面弯曲（放大前）：脊柱成圆弧，`n > 0` 一侧是圆弧内侧（海湾、镜头那边）。 */
function planCurve(s: number, n: number): [number, number] {
  const a = s / PLAN_RADIUS
  return [(PLAN_RADIUS - n) * Math.sin(a), PLAN_RADIUS - (PLAN_RADIUS - n) * Math.cos(a)]
}

export function planToWorld(s: number, n: number): [number, number] {
  const [x, z] = planCurve(s, n)
  return [x * WHALE_SCALE, z * WHALE_SCALE]
}

/** {@link planToWorld} 的反函数。 */
export function worldToPlan(wx: number, wz: number): [number, number] {
  const x = wx / WHALE_SCALE,
    z = wz / WHALE_SCALE
  const dz = PLAN_RADIUS - z
  return [Math.atan2(x, dz) * PLAN_RADIUS, PLAN_RADIUS - Math.hypot(x, dz)]
}

/** 直体空间的点在某个姿势下的位置，放大前（鲸身那个组自己带缩放）。 */
export function whaleLocal(s: number, y: number, n: number, pose: WhalePose): Point3 {
  const [[bs, by, bn]] = bendWhale(s, y, n, pose)
  const [x, z] = planCurve(bs, bn)
  return [x, by - sink(s, pose.dip), z]
}

/** 同上，世界坐标：水花、海面取这个。 */
export function whalePoint(s: number, y: number, n: number, pose: WhalePose): Point3 {
  const [x, h, z] = whaleLocal(s, y, n, pose)
  return [x * WHALE_SCALE, h * WHALE_SCALE, z * WHALE_SCALE]
}

/** 单调三次插值（Fritsch–Carlson）：关键点之间平滑、不过冲，平的段严格是平的。 */
export function monotoneCurve(points: readonly (readonly [number, number])[]) {
  const n = points.length
  const slopes: number[] = []
  const secant = (i: number) =>
    (points[i + 1]![1] - points[i]![1]) / (points[i + 1]![0] - points[i]![0])
  for (let i = 0; i < n; i++) {
    if (i === 0 || i === n - 1) slopes.push(0)
    else {
      const a = secant(i - 1),
        b = secant(i)
      slopes.push(a * b <= 0 ? 0 : (2 * a * b) / (a + b))
    }
  }
  return (x: number): number => {
    if (x <= points[0]![0]) return points[0]![1]
    if (x >= points[n - 1]![0]) return points[n - 1]![1]
    let i = 0
    while (x > points[i + 1]![0]) i++
    const [x0, y0] = points[i]!,
      [x1, y1] = points[i + 1]!
    const h = x1 - x0,
      t = (x - x0) / h,
      t2 = t * t,
      t3 = t2 * t
    return (
      (2 * t3 - 3 * t2 + 1) * y0 +
      (t3 - 2 * t2 + t) * h * slopes[i]! +
      (3 * t2 - 2 * t3) * y1 +
      (t3 - t2) * h * slopes[i + 1]!
    )
  }
}

/** 鲸身从尾柄末端到吻端。 */
export const BODY_FROM = -118
export const BODY_TO = 133

export const bodyHalfWidth = monotoneCurve([
  [-118, 2.2],
  [-104, 3.6],
  [-86, 8.5],
  [-66, 17],
  [-36, 29],
  [0, 35],
  [34, 36],
  [62, 33.5],
  [84, 29],
  [104, 22.5],
  [120, 14.5],
  [129, 7.5],
  [133, 0.6],
])
export const bodyTop = monotoneCurve([
  [-118, -5.4],
  [-104, -3.6],
  [-86, -2.2],
  [-70, -0.9],
  [-52, 1],
  [-36, 1.7],
  [34, 1.8],
  [58, 1.3],
  [66, 0.45],
  [75, 1.6],
  [90, 3.2],
  [104, 3],
  [118, 1.4],
  [128, -1.6],
  [133, -5],
])
export const bodyBottom = monotoneCurve([
  [-118, -9],
  [-104, -12.5],
  [-86, -20],
  [-66, -30],
  [-36, -42],
  [0, -49],
  [34, -49],
  [62, -45],
  [84, -38],
  [104, -28],
  [120, -18],
  [129, -11.5],
  [133, -7],
])

/**
 * 剖面：绕一圈的角 `a`（0 = 背中线，π/2 = +n 侧，π = 腹中线）。
 * 最宽处在上三分之一，背平腹圆——座头鲸浮着的时候就是这样。
 */
export function bodySection(s: number, a: number): Point3 {
  const w = bodyHalfWidth(s),
    top = bodyTop(s),
    bottom = bodyBottom(s)
  const mid = top - (top - bottom) * 0.36
  const c = Math.cos(a),
    k = Math.sin(a)
  const n = w * Math.sign(k) * Math.pow(Math.abs(k), 0.86)
  const y = c > 0 ? mid + (top - mid) * Math.pow(c, 0.8) : mid + (mid - bottom) * c
  return [s, y, n]
}

/** 高度 `y` 处鲸身的半宽；不在身体范围内返回 0。 */
export function bodyWidthAt(s: number, y: number): number {
  if (s < BODY_FROM || s > BODY_TO) return 0
  const top = bodyTop(s),
    bottom = bodyBottom(s)
  if (y >= top || y <= bottom) return 0
  const mid = top - (top - bottom) * 0.36
  const c = y > mid ? Math.pow((y - mid) / (top - mid), 1 / 0.8) : (y - mid) / (mid - bottom)
  return bodyHalfWidth(s) * Math.pow(Math.sqrt(Math.max(0, 1 - c * c)), 0.86)
}

/** 眼睛：沉睡时刚好没在水面下，抬头后露出来。朝镜头的一侧（+n）。 */
export const EYE = { s: 94, y: -4.2, radius: 2.2 } as const
export const BLOWHOLE = { s: 82 } as const

/** 尾鳍：两叶、前缘后掠、中间有缺口。`v ∈ [-1, 1]` 横向，`c ∈ [0, 1]` 前缘→后缘。 */
export const FLUKE_SPAN = 44
export function flukePoint(v: number, c: number, side: 1 | -1): Point3 {
  const a = Math.abs(v)
  const lead = -107 - 27 * Math.pow(a, 1.35)
  const notch = Math.exp(-Math.pow(a / 0.1, 2)) * 7
  const trail =
    -127 - 9 * Math.sin(Math.min(1, a * 1.12) * Math.PI * 0.78) - 1.2 * Math.sin(a * 26) * a + notch
  const s = lead + (Math.min(trail, lead - 0.4) - lead) * c
  const thick = 1.9 * (1 - a * 0.86) * Math.pow(Math.sin(Math.PI * Math.pow(c, 0.62)), 0.8)
  // 叶尖微微上翘，正面看是一道海鸥翼的弧线。
  return [s, -7.2 + side * thick + 3.4 * a * a - 1.5 * a, v * FLUKE_SPAN]
}

/** 胸鳍：座头鲸的招牌长鳍，前缘有节瘤。`f ∈ [0, 1]` 从根到尖。 */
export const FIN_LENGTH = 60
export function pectoralPoint(f: number, c: number, side: 1 | -1, flank: 1 | -1): Point3 {
  const chord = 17 * Math.pow(1 - f * f * 0.92, 0.7) * (1 - 0.32 * f)
  const knob = 0.75 * Math.max(0, Math.sin(f * 30)) * (1 - f) + 0.35
  const sweep = 72 - (flank > 0 ? 24 : 40) * Math.pow(f, 1.3)
  const s = sweep + (0.42 - c) * chord + (c < 0.12 ? knob : 0)
  const thick = 1.7 * (1 - f * 0.75) * Math.pow(Math.sin(Math.PI * Math.pow(c, 0.6)), 0.8)
  return [s, -8.4 - 2.2 * Math.sin(f * Math.PI) + side * thick, flank * (19 + f * (FIN_LENGTH + 9))]
}
