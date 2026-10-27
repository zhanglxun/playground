import * as THREE from 'three'
import type { LowPolyModelContext, Vec3 } from '../shared/lowPolyModelContext'
import type { BoatPose } from '../shared/boatNavigation'
import { random } from '../coralCove/coveGeometry'
import {
  archipelagoHeight,
  findIsland,
  shoreDistance,
  shorePoint,
  type ArchipelagoIslandId,
  type ArchipelagoLayout,
} from './archipelagoGeometry'
import { jettyFor } from './archipelagoJetties'

/**
 * 珊瑚群岛的生态（规划 §4.4 / §4.5，阶段 F）：鸟岛的五种海鸟、受惊的鱼群、海龟、钓点旁的跃鱼。
 *
 * 做法沿用珊瑚秘湾 `coveEcology.ts`：所有动物都是低面球、三角翼拼出来的零件，画进同一组
 * 实例化网格（身体 / 翼与尾 / 水花圈 / 水花点，四次绘制），每帧不分配对象。
 *
 * 和珊瑚秘湾不同的地方——§4.5 的诊断表逐条对应：
 * - 海鸟是**航线驱动**的连续飞行：起飞、爬升、绕岛盘旋、滑翔落回原位，位置和速度在每段的
 *   接缝处都连续（三次贝塞尔的切线对齐圆周速度），不是原地往上跳一下。船靠近鸟岛时整群
 *   错开相位起飞。
 * - 鱼群按**群体**运动：受惊时整群朝背离小艇的方向加速、划一道弧，速度衰减后慢慢聚拢回家。
 * - 海龟船近了就下潜、变暗、往旁边让，船走了再浮上来。
 * - 跃鱼的位置和时机跟着活跃钓点走，是钓点的提示；鲣鸟也爱往钓点上扎。
 *
 * 所有运动都走渲染帧的真实时间（不走 20Hz 固定步长）。
 */

export type SeabirdSpecies = 'gull' | 'booby' | 'frigatebird' | 'tern' | 'pelican'

interface BirdPart {
  offset: Vec3
  scale: Vec3
  color: number
  /** 头部零件：跟着转头、低头啄羽。 */
  head?: boolean
}

interface BirdLook {
  /** 整只鸟的放大倍数：群岛画幅比珊瑚秘湾大，按珊瑚秘湾尺寸做的鸟只剩几个像素。 */
  size: number
  parts: readonly BirdPart[]
  /** 转头的枢轴（脖子）。 */
  neck: Vec3
  wing: { root: Vec3; span: number; chord: number; color: number }
  /** 分叉尾（军舰鸟、燕鸥）：两片朝后的三角。 */
  tail?: { span: number; color: number }
  /** 扇翅频率（弧度/秒）与是否擅长滑翔（滑翔时几乎不扇）。 */
  flapRate: number
  glider: boolean
}

/**
 * 五种海鸟靠剪影和配色区分（规划 §4.4），白色海鸥就是珊瑚秘湾那只（同样的零件比例和配色）。
 * 局部坐标：+z 朝前、+y 朝上。
 */
export const SEABIRD_LOOKS: Record<SeabirdSpecies, BirdLook> = {
  gull: {
    size: 1.5,
    parts: [
      { offset: [0, 0, 0], scale: [0.13, 0.13, 0.28], color: 0xf5f3df },
      { offset: [0, 0.09, 0.21], scale: [0.095, 0.095, 0.12], color: 0xffffff, head: true },
      { offset: [0, 0.07, 0.33], scale: [0.035, 0.04, 0.095], color: 0xd2a458, head: true },
    ],
    neck: [0, 0.07, 0.14],
    wing: { root: [0, 0.04, 0], span: 0.75, chord: 1, color: 0xe6ebe3 },
    flapRate: 10,
    glider: false,
  },
  // 褐鲣鸟：褐背白腹、淡蓝灰的长喙；俯冲入水捕鱼。
  booby: {
    size: 1.5,
    parts: [
      { offset: [0, 0, 0], scale: [0.14, 0.12, 0.3], color: 0x7d5c43 },
      { offset: [0, -0.045, 0.04], scale: [0.115, 0.085, 0.22], color: 0xf1ede2 },
      { offset: [0, 0.08, 0.22], scale: [0.085, 0.085, 0.11], color: 0x6e5038, head: true },
      { offset: [0, 0.06, 0.34], scale: [0.03, 0.035, 0.13], color: 0xa9bcc4, head: true },
    ],
    neck: [0, 0.06, 0.15],
    wing: { root: [0, 0.04, 0], span: 0.85, chord: 0.85, color: 0x6a4f3b },
    flapRate: 9,
    glider: false,
  },
  // 军舰鸟：全黑、红喉囊、极长的窄翼和剪刀尾；高空盘旋，几乎不扇翅。
  frigatebird: {
    size: 1.6,
    parts: [
      { offset: [0, 0, 0], scale: [0.1, 0.09, 0.32], color: 0x24272c },
      { offset: [0, -0.035, 0.17], scale: [0.065, 0.06, 0.075], color: 0xd8443a },
      { offset: [0, 0.06, 0.24], scale: [0.07, 0.07, 0.09], color: 0x24272c, head: true },
      { offset: [0, 0.05, 0.36], scale: [0.022, 0.025, 0.15], color: 0x8b8f8a, head: true },
    ],
    neck: [0, 0.05, 0.17],
    wing: { root: [0, 0.03, 0.02], span: 1.45, chord: 0.55, color: 0x2c3036 },
    tail: { span: 0.42, color: 0x24272c },
    flapRate: 5,
    glider: true,
  },
  // 小燕鸥：小、白身黑顶、橙喙、叉尾；成群贴着水面低飞。
  tern: {
    size: 1.5,
    parts: [
      { offset: [0, 0, 0], scale: [0.075, 0.075, 0.18], color: 0xf7f7f2 },
      { offset: [0, 0.055, 0.14], scale: [0.06, 0.06, 0.07], color: 0x2b2b2e, head: true },
      { offset: [0, 0.045, 0.22], scale: [0.018, 0.022, 0.08], color: 0xe8813a, head: true },
    ],
    neck: [0, 0.04, 0.1],
    wing: { root: [0, 0.03, 0], span: 0.6, chord: 0.6, color: 0xdfe6e9 },
    tail: { span: 0.22, color: 0xe9eef0 },
    flapRate: 15,
    glider: false,
  },
  // 鹈鹕：大个子、米白身、长橙喙下挂喉囊；停在岸边礁石上，偶尔起飞。
  pelican: {
    size: 1.5,
    parts: [
      { offset: [0, 0, 0], scale: [0.24, 0.2, 0.4], color: 0xe9e6dc },
      { offset: [0, 0.17, 0.25], scale: [0.065, 0.13, 0.065], color: 0xf0ede4 },
      { offset: [0, 0.31, 0.31], scale: [0.09, 0.09, 0.12], color: 0xf4f1ea, head: true },
      { offset: [0, 0.29, 0.52], scale: [0.05, 0.035, 0.24], color: 0xe8a24a, head: true },
      { offset: [0, 0.24, 0.49], scale: [0.045, 0.05, 0.18], color: 0xdcae62, head: true },
    ],
    neck: [0, 0.25, 0.26],
    wing: { root: [0, 0.08, 0], span: 1.2, chord: 0.85, color: 0xd6d2c6 },
    flapRate: 6,
    glider: true,
  },
}

// ---------------------------------------------------------------------------------------------
// 飞行航线：纯函数，便于单测连续性。

function bezier(a: Vec3, b: Vec3, c: Vec3, d: Vec3, u: number, out: number[]) {
  const v = 1 - u
  for (let i = 0; i < 3; i++)
    out[i] = v * v * v * a[i]! + 3 * v * v * u * b[i]! + 3 * v * u * u * c[i]! + u * u * u * d[i]!
  return out
}

const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]

/** 鸟群受惊后的一趟：起飞爬升 → 绕岛盘旋 → 滑翔落回原处。 */
export const COLONY_FLIGHT = { takeoff: 1.8, landing: 2.6 } as const

interface Circle {
  cx: number
  cz: number
  radius: number
  height: number
  /** 角速度（弧度/秒，正 = 从 +x 转向 +z）。 */
  omega: number
}

function circlePoint(c: Circle, theta: number): Vec3 {
  return [
    c.cx + Math.cos(theta) * c.radius,
    c.height + Math.sin(theta * 2) * 0.4,
    c.cz + Math.sin(theta) * c.radius,
  ]
}
function circleVelocity(c: Circle, theta: number): Vec3 {
  return [
    -Math.sin(theta) * c.radius * c.omega,
    Math.cos(theta * 2) * 0.8 * c.omega,
    Math.cos(theta) * c.radius * c.omega,
  ]
}

/** 每只鸟的盘旋圈：半径、高度、圈数随种子错开，整群不叠成一个圆。 */
export function colonyCircle(centre: readonly [number, number], seed: number): Circle {
  return {
    cx: centre[0],
    cz: centre[1],
    radius: 10 + seed * 6,
    height: 4 + seed * 3.5,
    omega: 0.42 + seed * 0.1,
  }
}

export function colonyFlightDuration(seed: number): number {
  return COLONY_FLIGHT.takeoff + 8 + seed * 5 + COLONY_FLIGHT.landing
}

/**
 * 受惊起飞后第 `s` 秒的位置；`s` 不在这一趟里（还没起飞或已经落回）返回 `null`。
 * 起飞段的终点切线 = 圆周速度，落地段的起点切线 = 圆周速度：接缝处位置、速度都连续。
 */
export function colonyFlight(
  perch: Vec3,
  centre: readonly [number, number],
  seed: number,
  s: number,
  out: number[] = [0, 0, 0],
): number[] | null {
  const total = colonyFlightDuration(seed)
  if (!(s >= 0 && s <= total)) return null
  const { takeoff, landing } = COLONY_FLIGHT
  const circle = colonyCircle(centre, seed)
  const theta0 = Math.atan2(perch[2] - centre[1], perch[0] - centre[0]) + 0.5
  const loop = total - takeoff - landing
  if (s < takeoff) {
    const c0 = circlePoint(circle, theta0)
    return bezier(
      perch,
      add(perch, [(c0[0] - perch[0]) * 0.15, 1.4, (c0[2] - perch[2]) * 0.15]),
      add(c0, circleVelocity(circle, theta0), -takeoff / 3),
      c0,
      s / takeoff,
      out,
    )
  }
  if (s < takeoff + loop) {
    const p = circlePoint(circle, theta0 + circle.omega * (s - takeoff))
    out[0] = p[0]
    out[1] = p[1]
    out[2] = p[2]
    return out
  }
  const theta1 = theta0 + circle.omega * loop
  const c1 = circlePoint(circle, theta1)
  return bezier(
    c1,
    add(c1, circleVelocity(circle, theta1), landing / 3),
    add(perch, [0, 1.1, 0]),
    perch,
    (s - takeoff - loop) / landing,
    out,
  )
}

/** 往返的鸟：一个周期里在家歇着 → 飞去目的地 → 在那儿歇着 → 飞回来 → 歇着。 */
export const COMMUTE_PERIOD = 60

export function commuterFlight(
  home: Vec3,
  destinations: readonly Vec3[],
  seed: number,
  t: number,
  out: number[] = [0, 0, 0],
): { flying: boolean; destination: number } {
  const local = t + seed * COMMUTE_PERIOD
  const cycle = Math.floor(local / COMMUTE_PERIOD)
  const s = local - cycle * COMMUTE_PERIOD
  const destination = Math.floor(random(cycle * 13 + seed * 977) * destinations.length)
  const target = destinations[destination]!
  const distance = Math.hypot(target[0] - home[0], target[2] - home[2])
  const flight = THREE.MathUtils.clamp(distance / 7, 3, 18)
  const restHome = 6 + seed * 4,
    restAway = 7
  const leg = (from: Vec3, to: Vec3, u: number) => {
    const dx = (to[0] - from[0]) * 0.25,
      dz = (to[2] - from[2]) * 0.25
    const lift = 3 + distance * 0.04
    // 从静止起飞、落地时收住：时间按 smoothstep 走，两端速度为 0。
    return bezier(
      from,
      add(from, [dx, lift, dz]),
      add(to, [-dx, lift, -dz]),
      to,
      u * u * (3 - 2 * u),
      out,
    )
  }
  const copy = (p: Vec3) => {
    out[0] = p[0]
    out[1] = p[1]
    out[2] = p[2]
  }
  if (s < restHome) copy(home)
  else if (s < restHome + flight) {
    leg(home, target, (s - restHome) / flight)
    return { flying: true, destination }
  } else if (s < restHome + flight + restAway) copy(target)
  else if (s < restHome + 2 * flight + restAway) {
    leg(target, home, (s - restHome - flight - restAway) / flight)
    return { flying: true, destination }
  } else copy(home)
  return { flying: false, destination }
}

/** 鲣鸟捕鱼：一个周期里盘旋 → 俯冲入水 → 浮在水面 → 振翅回到圈上。 */
export const BOOBY_CYCLE = { period: 14, dive: 8.5, splash: 9.2, rise: 10.8 } as const

export function boobyFlight(
  circle: Circle,
  phase: number,
  t: number,
  target: readonly [number, number] | null,
  out: number[] = [0, 0, 0],
): { stage: 'circle' | 'dive' | 'float' | 'rise'; cycle: number; diveAt: number } {
  const { period, dive, splash, rise } = BOOBY_CYCLE
  const local = t + phase * period
  const cycle = Math.floor(local / period)
  const s = local - cycle * period
  const theta = (time: number) => circle.omega * time + phase * 7
  const start = t - s
  const diveAt = start + dive
  const from = circlePoint(circle, theta(diveAt))
  const fallback: [number, number] = [(from[0] + circle.cx) / 2, (from[2] + circle.cz) / 2]
  const [wx, wz] = target ?? fallback
  const water: Vec3 = [wx, 0.12, wz]
  if (s < dive) {
    const p = circlePoint(circle, theta(t))
    out[0] = p[0]
    out[1] = p[1]
    out[2] = p[2]
    return { stage: 'circle', cycle, diveAt }
  }
  if (s < splash) {
    // 收翅俯冲：先顺着圆周切线滑出去，再几乎垂直扎下去。
    bezier(
      from,
      add(from, circleVelocity(circle, theta(diveAt)), (splash - dive) / 3),
      add(water, [0, 3, 0]),
      water,
      (s - dive) / (splash - dive),
      out,
    )
    return { stage: 'dive', cycle, diveAt }
  }
  if (s < rise) {
    out[0] = water[0]
    out[1] = water[1] + Math.sin(t * 3) * 0.03
    out[2] = water[2]
    return { stage: 'float', cycle, diveAt }
  }
  const back = start + period
  const to = circlePoint(circle, theta(back))
  bezier(
    water,
    add(water, [0, 1.6, 0]),
    add(to, circleVelocity(circle, theta(back)), -(period - rise) / 3),
    to,
    (s - rise) / (period - rise),
    out,
  )
  return { stage: 'rise', cycle, diveAt }
}

/**
 * 小燕鸥：一小群贴着鸟岛和瞭望岛之间的沙脊低飞，走 8 字，一只跟一只。
 *
 * 8 字沿两岛连线的幅度只能到 ±7：沙脊上只有中间约 ±8 是水面，再往外就是两座岛的沙滩
 * 和缓丘（地面最高 2.2）。第一版幅度 ±16，燕鸥贴水的高度只有 0.9～1.4，飞到两头一串
 * 钻进地里，看着像「落地就消失」。高度再按地面兜底：任何地方都比地面高至少 1。
 */
export const TERN_COUNT = 7
const TERN_CENTRE = [42, -73] as const
const TERN_AXIS = Math.atan2(-68 + 77.9, 62 - 22.3)
const TERN_REACH = 7
const TERN_CLEARANCE = 1

export function ternFlight(
  index: number,
  t: number,
  heightAt: (x: number, z: number) => number,
  out: number[] = [0, 0, 0],
): number[] {
  const u = (t - index * 0.22) * 0.33
  const along = Math.sin(u) * TERN_REACH,
    across = Math.sin(u * 2) * 5 + Math.sin(u * 3 + index) * 0.6
  const c = Math.cos(TERN_AXIS),
    s = Math.sin(TERN_AXIS)
  out[0] = TERN_CENTRE[0] + c * along - s * across
  out[2] = TERN_CENTRE[1] + s * along + c * across
  const skim = 0.9 + Math.sin(t * 1.3 + index) * 0.25 + index * 0.05
  out[1] = Math.max(skim, heightAt(out[0], out[2]) + TERN_CLEARANCE)
  return out
}

// ---------------------------------------------------------------------------------------------
// 鱼群：整群一个状态，受惊时整群逃。

export interface FishSchool {
  homeX: number
  homeZ: number
  x: number
  z: number
  vx: number
  vz: number
  heading: number
  /** 逃逸剩余秒数；> 0 时整群在逃。 */
  flee: number
  /** 逃逸时弧线的转向（弧度/秒）。 */
  turn: number
  seed: number
}

export const SCHOOL_TUNING = {
  /** 船离鱼群中心多近就受惊。 */
  fearRadius: 7,
  fleeSpeed: 7.5,
  fleeSeconds: 2.6,
  /** 逃逸速度每秒衰减到 e^-k。 */
  fleeDecay: 0.9,
  /** 平时绕家游动的半径与回家的弹簧强度。 */
  wander: 3.5,
  spring: 0.5,
  damping: 1.4,
} as const

const DEEP_ENOUGH = -1.1

/** 推进一个鱼群 `dt` 秒（就地修改）。只在水够深的地方游：要撞上浅滩就沿等深线转开。 */
export function stepSchool(
  school: FishSchool,
  dt: number,
  t: number,
  boat: Pick<BoatPose, 'x' | 'z' | 'heading'> | null,
  depthAt: (x: number, z: number) => number,
): void {
  const T = SCHOOL_TUNING
  if (boat) {
    const dx = school.x - boat.x,
      dz = school.z - boat.z
    const distance = Math.hypot(dx, dz)
    if (distance < T.fearRadius && school.flee <= 0) {
      // 背离小艇，再往船头的反侧偏一点：不往船要去的方向逃。
      const away = Math.atan2(dx, dz)
      const bow = boat.heading
      const side = Math.sin(away - bow) >= 0 ? 1 : -1
      const direction = away + side * 0.35
      school.vx = Math.sin(direction) * T.fleeSpeed
      school.vz = Math.cos(direction) * T.fleeSpeed
      school.flee = T.fleeSeconds
      school.turn = side * (0.6 + school.seed * 0.5)
    }
  }
  if (school.flee > 0) {
    school.flee -= dt
    // 弧线：速度向量匀速转向，同时衰减。
    const c = Math.cos(school.turn * dt),
      s = Math.sin(school.turn * dt)
    const vx = school.vx * c + school.vz * s,
      vz = -school.vx * s + school.vz * c
    const decay = Math.exp(-T.fleeDecay * dt)
    school.vx = vx * decay
    school.vz = vz * decay
  } else {
    const a = t * 0.11 + school.seed * 40
    const tx = school.homeX + Math.sin(a) * T.wander,
      tz = school.homeZ + Math.cos(a * 1.3) * T.wander * 0.7
    school.vx += ((tx - school.x) * T.spring - school.vx * T.damping) * dt
    school.vz += ((tz - school.z) * T.spring - school.vz * T.damping) * dt
  }
  let nx = school.x + school.vx * dt,
    nz = school.z + school.vz * dt
  if (depthAt(nx, nz) > DEEP_ENOUGH) {
    // 前面浅了：依次试着往左右转开，找一个够深的方向；都不行就停下。
    const speed = Math.hypot(school.vx, school.vz)
    const base = Math.atan2(school.vx, school.vz)
    let moved = false
    for (const turn of [0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) {
      const vx = Math.sin(base + turn) * speed,
        vz = Math.cos(base + turn) * speed
      if (depthAt(school.x + vx * dt, school.z + vz * dt) <= DEEP_ENOUGH) {
        school.vx = vx
        school.vz = vz
        nx = school.x + vx * dt
        nz = school.z + vz * dt
        moved = true
        break
      }
    }
    if (!moved) {
      school.vx = school.vz = 0
      nx = school.x
      nz = school.z
    }
  }
  school.x = nx
  school.z = nz
  const speed = Math.hypot(school.vx, school.vz)
  if (speed > 0.05) {
    const target = Math.atan2(school.vx, school.vz)
    const delta = Math.atan2(Math.sin(target - school.heading), Math.cos(target - school.heading))
    school.heading += delta * (1 - Math.exp(-dt * (school.flee > 0 ? 10 : 3)))
  }
}

// ---------------------------------------------------------------------------------------------
// 布置：从地形推导，不手写坐标。

/** 沿世界方向从岛心往外，找到海床深度落在 [min, max] 的第一点。 */
function waterAt(
  layout: ArchipelagoLayout,
  id: ArchipelagoIslandId,
  direction: number,
  min: number,
  max: number,
): [number, number] {
  const island = findIsland(layout, id)
  const dx = Math.cos(direction),
    dz = Math.sin(direction)
  for (let r = 0; r < 80; r += 0.25) {
    const x = island.center[0] + dx * r,
      z = island.center[1] + dz * r
    const y = archipelagoHeight(layout, x, z)
    if (y < -min && y > -max) return [x, z]
  }
  return [island.center[0] + dx * 30, island.center[1] + dz * 30]
}

/** 鸟岛上的栖位：海鸥散在内陆空地，鹈鹕在岸边，两只鲣鸟靠近岸。 */
export function birdPerches(layout: ArchipelagoLayout) {
  const island = findIsland(layout, 'bird')
  const perches: { species: SeabirdSpecies; x: number; z: number; y: number; yaw: number }[] = []
  const land = (angle: number, inset: number) => {
    let [x, z] = shorePoint(island, angle, -inset)
    for (let k = 0; k < 10 && shoreDistance(island, x, z) > -0.4; k++)
      [x, z] = shorePoint(island, angle, -inset - k * 0.5)
    return [x, z] as const
  }
  const push = (species: SeabirdSpecies, angle: number, inset: number, i: number) => {
    const [x, z] = land(angle, inset)
    perches.push({ species, x, z, y: archipelagoHeight(layout, x, z), yaw: random(i * 17) * 6.28 })
  }
  for (let i = 0; i < 7; i++) push('gull', i * 0.9 + 0.3, 2 + random(i * 5) * 4, i)
  for (let i = 0; i < 3; i++) push('pelican', 3.6 + i * 0.32, 0.7, i + 20)
  for (let i = 0; i < 2; i++) push('booby', 5.2 + i * 0.4, 1.1, i + 30)
  return perches
}

/** 鱼群的家：每座岛外的礁坪上一两群（漂流沙洲太小，不放）。 */
export function schoolHomes(layout: ArchipelagoLayout): [number, number][] {
  return (
    [
      ['build', 2.2],
      ['build', -2.6],
      ['palm-crown', 3.6],
      ['bird', 1.2],
      ['lookout', -0.5],
      ['reef-rocks', 0.4],
      ['reef-rocks', 2.4],
    ] as const
  ).map(([id, direction]) => waterAt(layout, id, direction, 1.8, 3.2))
}

/** 鲣鸟的三块渔场（盘旋圈心）：断崖外深一点的水面上。 */
export function huntingGrounds(layout: ArchipelagoLayout): [number, number][] {
  return [
    waterAt(layout, 'bird', 1.6, 3.5, 6),
    waterAt(layout, 'reef-rocks', -0.3, 3.5, 6),
    waterAt(layout, 'palm-crown', 3.3, 3.5, 6),
  ]
}

/** 海龟的巡游圈：沿岛岸外浅滩的一圈。 */
export const TURTLE_LOOPS: readonly [ArchipelagoIslandId, number, number][] = [
  ['palm-crown', 5.5, 0.02],
  ['reef-rocks', 7, -0.018],
  ['lookout', 5, 0.024],
]

// ---------------------------------------------------------------------------------------------

const MAX_BODIES = 300,
  MAX_WINGS = 170,
  MAX_RINGS = 12,
  MAX_SPRAY = 48
const FISH_PER_SCHOOL = 9
const SCHOOL_COLORS = [0x245c66, 0x2c6470, 0x1f505c] as const
const DEEP_WATER = new THREE.Color(0x1d5f6c)

export function createArchipelagoEcology(
  ctx: LowPolyModelContext,
  root: THREE.Object3D,
  layout: ArchipelagoLayout,
) {
  const group = new THREE.Group()
  group.name = 'archipelago-ecology'
  group.userData.species = [
    'gull',
    'booby',
    'frigatebird',
    'tern',
    'pelican',
    'reef-fish-school',
    'sea-turtle',
    'leaping-fish',
  ]
  root.add(group)
  const heightAt = (x: number, z: number) => archipelagoHeight(layout, x, z)

  // 6×4 的低面球：一只鸟四五个零件、一群鱼九条，全场两三百个零件，面数要省。
  const lowRound = ctx.geometry(new THREE.SphereGeometry(1, 6, 4))
  const wingGeometry = ctx.geometry(new THREE.BufferGeometry())
  wingGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0, 0.9, 0, -0.24, 0.55, 0, 0.24], 3),
  )
  wingGeometry.setIndex([0, 2, 1])
  wingGeometry.computeVertexNormals()
  const bodies = new THREE.InstancedMesh(lowRound, ctx.solid, MAX_BODIES)
  const wings = new THREE.InstancedMesh(wingGeometry, ctx.foliage, MAX_WINGS)
  const splashMaterial = ctx.material(
    new THREE.MeshStandardMaterial({
      color: 0xd8f7ed,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  )
  const rings = new THREE.InstancedMesh(ctx.ring, splashMaterial, MAX_RINGS)
  const spray = new THREE.InstancedMesh(lowRound, splashMaterial, MAX_SPRAY)
  bodies.name = 'Archipelago wildlife bodies'
  wings.name = 'Archipelago wildlife wings and tails'
  rings.name = 'Archipelago wildlife splash rings'
  spray.name = 'Archipelago wildlife splash spray'
  const meshes = [bodies, wings, rings, spray] as const
  group.add(...meshes)
  for (const mesh of meshes) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false
  }
  bodies.castShadow = wings.castShadow = true
  rings.renderOrder = spray.renderOrder = 5

  const matrix = new THREE.Matrix4(),
    position = new THREE.Vector3(),
    quaternion = new THREE.Quaternion(),
    partQuaternion = new THREE.Quaternion(),
    scale = new THREE.Vector3(),
    euler = new THREE.Euler(0, 0, 0, 'YXZ'),
    offset = new THREE.Vector3(),
    color = new THREE.Color()
  let bodyIndex = 0,
    wingIndex = 0,
    ringIndex = 0,
    sprayIndex = 0

  function put(mesh: THREE.InstancedMesh, index: number, q: THREE.Quaternion, tint?: number) {
    mesh.setMatrixAt(index, matrix.compose(position, q, scale))
    if (tint !== undefined) mesh.setColorAt(index, color.setHex(tint))
  }
  /** 局部偏移 → 世界位置（绕 `q` 转）。 */
  function place(base: readonly number[], local: Vec3, q: THREE.Quaternion, size: number) {
    offset.set(local[0] * size, local[1] * size, local[2] * size).applyQuaternion(q)
    position.set(base[0]! + offset.x, base[1]! + offset.y, base[2]! + offset.z)
  }
  function splash(x: number, z: number, age: number, size = 1) {
    if (age < 0 || age > 1.25 || ringIndex >= MAX_RINGS || sprayIndex + 4 > MAX_SPRAY) return
    const radius = (0.12 + age * 0.7) * size
    position.set(x, 0.085, z)
    scale.set(radius, radius, 0.08 * (1 - age / 1.3))
    quaternion.setFromEuler(euler.set(Math.PI / 2, 0, 0))
    put(rings, ringIndex++, quaternion)
    for (let j = 0; j < 4; j++) {
      const a = (j * Math.PI) / 2,
        height = Math.max(0, Math.sin((age / 1.25) * Math.PI)) * 0.45 * size
      const s = Math.max(0.002, (1 - age / 1.25) * 0.055 * size)
      position.set(
        x + Math.cos(a) * age * 0.5 * size,
        0.1 + height,
        z + Math.sin(a) * age * 0.5 * size,
      )
      scale.set(s, s * 1.6, s)
      quaternion.identity()
      put(spray, sprayIndex++, quaternion)
    }
  }

  /**
   * 画一只鸟。`open` 0 = 收翅（栖息），1 = 展翅；`flap` 是翅膀此刻绕身体纵轴的角度。
   * `headYaw` / `headDip` 是转头、低头啄羽。
   */
  function bird(
    look: BirdLook,
    at: readonly number[],
    yaw: number,
    pitch: number,
    bank: number,
    open: number,
    flap: number,
    headYaw = 0,
    headDip = 0,
  ) {
    if (bodyIndex + look.parts.length > MAX_BODIES || wingIndex + 4 > MAX_WINGS) return
    const size = look.size
    quaternion.setFromEuler(euler.set(pitch, yaw, bank))
    const head = new THREE.Quaternion().setFromEuler(new THREE.Euler(headDip, headYaw, 0, 'YXZ'))
    for (const part of look.parts) {
      if (part.head) {
        // 头部零件绕脖子转：先换到脖子坐标，转头，再加回来。
        offset
          .set(
            part.offset[0] - look.neck[0],
            part.offset[1] - look.neck[1],
            part.offset[2] - look.neck[2],
          )
          .applyQuaternion(head)
        const local: Vec3 = [
          offset.x + look.neck[0],
          offset.y + look.neck[1],
          offset.z + look.neck[2],
        ]
        place(at, local, quaternion, size)
        partQuaternion.copy(quaternion).multiply(head)
      } else {
        place(at, part.offset, quaternion, size)
        partQuaternion.copy(quaternion)
      }
      scale.set(part.scale[0] * size, part.scale[1] * size, part.scale[2] * size)
      put(bodies, bodyIndex++, partQuaternion, part.color)
    }
    const span = THREE.MathUtils.lerp(0.4, 1, open) * look.wing.span * size
    for (const side of [-1, 1]) {
      place(at, look.wing.root, quaternion, size)
      partQuaternion
        .copy(quaternion)
        .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), flap * side))
      scale.set(span * side, size, look.wing.chord * size * THREE.MathUtils.lerp(0.7, 1, open))
      put(wings, wingIndex++, partQuaternion, look.wing.color)
    }
    if (look.tail) {
      // 叉尾：两片窄三角朝后张开。
      for (const side of [-1, 1]) {
        place(at, [0, 0, -0.28], quaternion, size)
        partQuaternion
          .copy(quaternion)
          .multiply(
            new THREE.Quaternion().setFromAxisAngle(
              new THREE.Vector3(0, 1, 0),
              Math.PI / 2 + side * 0.25,
            ),
          )
        scale.set(look.tail.span * size * side, size, 0.35 * size)
        put(wings, wingIndex++, partQuaternion, look.tail.color)
      }
    }
  }

  /** 一条鱼：身体 + 竖着摆的尾鳍。 */
  function fish(
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    tint: number,
    wag: number,
    length = 1,
  ) {
    if (bodyIndex >= MAX_BODIES || wingIndex >= MAX_WINGS) return
    quaternion.setFromEuler(euler.set(pitch, yaw, 0))
    position.set(x, y, z)
    scale.set(0.07 * length, 0.075 * length, 0.24 * length)
    put(bodies, bodyIndex++, quaternion, tint)
    place([x, y, z], [0, 0, -0.2 * length], quaternion, 1)
    partQuaternion
      .copy(quaternion)
      .multiply(
        new THREE.Quaternion().setFromEuler(
          new THREE.Euler(0, Math.PI / 2 + wag, Math.PI / 2, 'YXZ'),
        ),
      )
    scale.set(0.22 * length, 1, 0.5 * length)
    put(wings, wingIndex++, partQuaternion, tint)
  }

  // --- 布置 ---------------------------------------------------------------------------------
  const birdIsland = findIsland(layout, 'bird')
  const birdCentre = birdIsland.center
  const colony = birdPerches(layout).map((perch, i) => ({
    ...perch,
    seed: random(i * 31 + 5),
    look: SEABIRD_LOOKS[perch.species],
  }))
  const colonyStart = colony.map(() => -Infinity)
  let colonyStartedAt = -Infinity

  const jetty = jettyFor(layout, 'build')
  const commuteTargets: Vec3[] = [
    ...(['lookout', 'reef-rocks', 'palm-crown'] as const).map((id) => {
      const island = findIsland(layout, id)
      const [x, z] = shorePoint(island, 2 + id.length, -0.8)
      return [x, archipelagoHeight(layout, x, z), z] as Vec3
    }),
    // 建造岛码头的 T 形平台（甲板高 0.78）：海鸟会飞过来歇脚。
    ...(jetty
      ? [
          [
            jetty.x + Math.sin(jetty.rotationY) * 8.6,
            0.8,
            jetty.z + Math.cos(jetty.rotationY) * 8.6,
          ] as Vec3,
        ]
      : []),
    // 开阔水面：浮在水上。
    [42, 0.12, -40],
    [5, 0.12, -50],
  ]
  const commuters = [0, 1, 2].map((i) => {
    const [x, z] = shorePoint(birdIsland, 1 + i * 2.1, -1.4)
    return { home: [x, archipelagoHeight(layout, x, z), z] as Vec3, seed: random(i * 41 + 3) }
  })

  const grounds = huntingGrounds(layout)
  const hunters = grounds.map(([cx, cz], i) => ({
    circle: { cx, cz, radius: 6 + i, height: 7, omega: 0.55 - i * 0.05 } as Circle,
    phase: random(i * 7 + 11),
    latched: { cycle: -1, target: null as [number, number] | null },
  }))

  const frigates = [0, 1, 2].map((i) => ({ seed: random(i * 19 + 2), phase: i * 2.1 }))

  const schools: FishSchool[] = schoolHomes(layout).map(([x, z], i) => ({
    homeX: x,
    homeZ: z,
    x,
    z,
    vx: 0,
    vz: 0,
    heading: random(i * 3) * 6.28,
    flee: 0,
    turn: 0,
    seed: random(i * 23 + 7),
  }))
  const formation = Array.from({ length: FISH_PER_SCHOOL }, (_, i) => ({
    lateral: (random(i * 5 + 1) - 0.5) * 1.8,
    along: (random(i * 9 + 2) - 0.5) * 2.4,
    depth: random(i * 13 + 3) * 0.35,
    seed: random(i * 29 + 4),
  }))

  const turtles = TURTLE_LOOPS.map(([id, halo, omega], i) => ({
    island: findIsland(layout, id),
    halo,
    omega,
    angle: i * 2.1,
    dive: 0,
    awayX: 0,
    awayZ: 0,
    seed: random(i * 37 + 9),
  }))

  const scratch = [0, 0, 0],
    ahead = [0, 0, 0]
  let previousTime = -1

  function headingOf(from: readonly number[], to: readonly number[]) {
    const dx = to[0]! - from[0]!,
      dy = to[1]! - from[1]!,
      dz = to[2]! - from[2]!
    return {
      yaw: Math.atan2(dx, dz),
      pitch: -Math.atan2(dy, Math.hypot(dx, dz)),
      speed: Math.hypot(dx, dy, dz),
    }
  }

  /**
   * @param boat 小艇此刻的位姿。
   * @param interactive 玩家在开船：鸟、鱼、龟才会被船惊动（预览巡游时只按时间表演）。
   * @param spots 活跃钓点：跃鱼和鲣鸟往这些地方去。
   */
  function update(
    elapsed: number,
    boat: BoatPose,
    interactive: boolean,
    spots: readonly { x: number; z: number }[] = [],
  ) {
    const t = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0
    const jumped = t < previousTime || t - previousTime > 1
    const dt = jumped ? 0 : t - previousTime
    previousTime = t
    if (jumped) {
      colonyStart.fill(-Infinity)
      colonyStartedAt = -Infinity
      for (const school of schools) {
        school.x = school.homeX
        school.z = school.homeZ
        school.vx = school.vz = school.flee = 0
      }
      for (const turtle of turtles) turtle.dive = turtle.awayX = turtle.awayZ = 0
    }
    for (const mesh of meshes) mesh.instanceMatrix.array.fill(0)
    bodyIndex = wingIndex = ringIndex = sprayIndex = 0

    // --- 鸟岛上的鸟群：栖息，被惊起后整群绕岛飞一圈再落回 ---------------------------------
    const longest = Math.max(...colony.map((member) => colonyFlightDuration(member.seed))) + 1
    const near = shoreDistance(birdIsland, boat.x, boat.z) < 10
    const scheduled = interactive ? near : t >= 20 && (t - 20) % 55 < 0.5
    if (scheduled && t - colonyStartedAt > longest + 3) {
      colonyStartedAt = t
      colony.forEach((member, i) => {
        // 离船近的先飞，其余错开零点几秒陆续跟上。
        const distance = Math.hypot(member.x - boat.x, member.z - boat.z)
        colonyStart[i] = t + (interactive ? Math.min(1.2, distance * 0.05) : 0) + member.seed * 0.7
      })
    }
    colony.forEach((member, i) => {
      const perch: Vec3 = [member.x, member.y + 0.15 * member.look.size, member.z]
      const s = t - colonyStart[i]!
      const p = colonyFlight(perch, birdCentre, member.seed, s, scratch)
      if (!p) {
        // 栖息：转头张望，偶尔低头啄羽，偶尔抖一下翅膀。
        const look = Math.sin(t * 0.7 + member.seed * 9) * 0.7
        const preen = Math.max(0, Math.sin(t * 0.37 + member.seed * 20) - 0.85) * 4
        const shuffle = Math.max(0, Math.sin(t * 0.29 + member.seed * 31) - 0.95) * 20
        bird(
          member.look,
          perch,
          member.yaw,
          0,
          0,
          shuffle * 0.5,
          -0.6 + shuffle * Math.sin(t * 14) * 0.5,
          look,
          preen * 0.9,
        )
        return
      }
      colonyFlight(perch, birdCentre, member.seed, s + 0.05, ahead)
      const { yaw, pitch } = headingOf(p, ahead)
      const climbing = ahead[1]! - p[1]! > 0.01
      const flapping = member.look.glider
        ? climbing
        : climbing || Math.sin(t * 0.8 + member.seed * 5) > -0.2
      const flap = flapping ? Math.sin(t * member.look.flapRate + i) * 0.65 : 0.12
      bird(member.look, p, yaw, pitch * 0.6, -0.3, 1, flap)
    })

    // --- 往返的海鸥：飞去别的岛、码头、海面歇一会儿再回来 -------------------------------------
    commuters.forEach((commuter, i) => {
      const { flying } = commuterFlight(commuter.home, commuteTargets, commuter.seed, t, scratch)
      const p = [scratch[0]!, scratch[1]! + 0.15 * SEABIRD_LOOKS.gull.size, scratch[2]!]
      if (!flying) {
        bird(
          SEABIRD_LOOKS.gull,
          p,
          commuter.seed * 6,
          0,
          0,
          0,
          -0.6,
          Math.sin(t * 0.6 + i * 2) * 0.6,
        )
        return
      }
      commuterFlight(commuter.home, commuteTargets, commuter.seed, t + 0.05, ahead)
      const { yaw, pitch } = headingOf(scratch, ahead)
      bird(SEABIRD_LOOKS.gull, p, yaw, pitch * 0.6, 0, 1, Math.sin(t * 10 + i) * 0.6)
    })

    // --- 鲣鸟：盘旋 → 俯冲扎进水里 → 浮一会儿 → 振翅回圈；爱往钓点上扎 -------------------------
    hunters.forEach((hunter, i) => {
      const probe = boobyFlight(hunter.circle, hunter.phase, t, null, scratch)
      if (probe.cycle !== hunter.latched.cycle) {
        hunter.latched.cycle = probe.cycle
        let best: [number, number] | null = null,
          bestDistance = 22
        for (const spot of spots) {
          const d = Math.hypot(spot.x - hunter.circle.cx, spot.z - hunter.circle.cz)
          if (d < bestDistance) {
            bestDistance = d
            best = [
              spot.x + (random(probe.cycle + i) - 0.5) * 3,
              spot.z + (random(probe.cycle * 3 + i) - 0.5) * 3,
            ]
          }
        }
        hunter.latched.target = best
      }
      const state = boobyFlight(hunter.circle, hunter.phase, t, hunter.latched.target, scratch)
      boobyFlight(hunter.circle, hunter.phase, t + 0.05, hunter.latched.target, ahead)
      const look = SEABIRD_LOOKS.booby
      const { yaw, pitch } = headingOf(scratch, ahead)
      if (state.stage === 'float') {
        bird(look, scratch, yaw, 0, 0, 0, -0.6)
        splash(
          scratch[0]!,
          scratch[2]!,
          t - state.diveAt - (BOOBY_CYCLE.splash - BOOBY_CYCLE.dive),
          1.3,
        )
        return
      }
      const open = state.stage === 'dive' ? 0.15 : 1
      const flap =
        state.stage === 'rise'
          ? Math.sin(t * 11 + i) * 0.7
          : state.stage === 'dive'
            ? -0.9
            : Math.sin(t * 3 + i) * 0.15
      bird(look, scratch, yaw, pitch, state.stage === 'circle' ? -0.35 : 0, open, flap)
    })

    // --- 军舰鸟：鸟岛高空常年盘旋，翅膀几乎不动 -----------------------------------------------
    frigates.forEach((frigate, i) => {
      const at = (time: number, out: number[]) => {
        const cx = birdCentre[0] + Math.cos(time * 0.03 + frigate.phase) * 6,
          cz = birdCentre[1] + Math.sin(time * 0.025 + frigate.phase) * 6
        const radius = 15 + Math.sin(time * 0.05 + frigate.phase) * 4
        const theta = time * 0.22 + frigate.phase * 3
        out[0] = cx + Math.cos(theta) * radius
        out[1] = 13 + i * 1.5 + Math.sin(time * 0.04 + frigate.phase) * 2
        out[2] = cz + Math.sin(theta) * radius
        return out
      }
      at(t, scratch)
      at(t + 0.05, ahead)
      const { yaw, pitch } = headingOf(scratch, ahead)
      const beat = Math.max(0, Math.sin(t * 0.3 + frigate.seed * 10) - 0.7) * 3
      bird(
        SEABIRD_LOOKS.frigatebird,
        scratch,
        yaw,
        pitch,
        -0.4,
        1,
        0.1 + Math.sin(t * 5) * 0.3 * beat,
      )
    })

    // --- 小燕鸥：一小群贴着两岛之间的沙脊低飞，走 8 字 ---------------------------------------
    for (let i = 0; i < TERN_COUNT; i++) {
      ternFlight(i, t, heightAt, scratch)
      ternFlight(i, t + 0.05, heightAt, ahead)
      const { yaw, pitch } = headingOf(scratch, ahead)
      bird(
        SEABIRD_LOOKS.tern,
        scratch,
        yaw,
        pitch,
        0,
        1,
        Math.sin(t * SEABIRD_LOOKS.tern.flapRate + i * 1.3) * 0.7,
      )
    }

    // --- 鱼群：深色小剪影，整群受惊、整群逃，慢慢聚拢回家 --------------------------------------
    schools.forEach((school, k) => {
      if (dt > 0) stepSchool(school, Math.min(dt, 0.1), t, interactive ? boat : null, heightAt)
      const fleeing =
        school.flee > 0 ? Math.min(1, school.flee / SCHOOL_TUNING.fleeSeconds + 0.3) : 0
      const c = Math.cos(school.heading),
        s = Math.sin(school.heading)
      const tint = SCHOOL_COLORS[k % SCHOOL_COLORS.length]!
      formation.forEach((member) => {
        // 逃的时候队形拉长、变窄；平时每条鱼在自己的位置附近慢慢晃。
        const along =
          member.along * (1 + fleeing * 0.9) + Math.sin(t * 0.9 + member.seed * 20) * 0.25
        const lateral =
          member.lateral * (1 - fleeing * 0.35) + Math.cos(t * 0.7 + member.seed * 30) * 0.2
        const x = school.x + s * along + c * lateral,
          z = school.z + c * along - s * lateral
        if (heightAt(x, z) > -0.75) return
        const wag = Math.sin(t * (6 + fleeing * 14) + member.seed * 40) * 0.5
        fish(
          x,
          -0.38 - member.depth,
          z,
          school.heading + Math.sin(t * 0.8 + member.seed * 9) * 0.15,
          0,
          tint,
          wag,
        )
      })
    })

    // --- 海龟：慢慢绕岛巡游，偶尔浮上来换气；船近了下潜、变暗、往旁边让 ------------------------
    turtles.forEach((turtle, i) => {
      const loop = (angle: number) => shorePoint(turtle.island, angle, turtle.halo)
      let [x, z] = loop(turtle.angle)
      const distance = Math.hypot(x - boat.x, z - boat.z)
      const afraid = interactive && distance < 8
      turtle.dive += ((afraid ? 1 : 0) - turtle.dive) * (1 - Math.exp(-dt * (afraid ? 1.6 : 0.35)))
      turtle.angle += dt * turtle.omega * (1 + turtle.dive * 1.5)
      if (afraid) {
        const away = Math.max(distance, 0.5)
        turtle.awayX += (((x - boat.x) / away) * 2.5 - turtle.awayX) * (1 - Math.exp(-dt * 1.5))
        turtle.awayZ += (((z - boat.z) / away) * 2.5 - turtle.awayZ) * (1 - Math.exp(-dt * 1.5))
      } else {
        turtle.awayX *= Math.exp(-dt * 0.4)
        turtle.awayZ *= Math.exp(-dt * 0.4)
      }
      ;[x, z] = loop(turtle.angle)
      if (heightAt(x + turtle.awayX, z + turtle.awayZ) < -1) {
        x += turtle.awayX
        z += turtle.awayZ
      }
      const [nx, nz] = loop(turtle.angle + Math.sign(turtle.omega) * 0.02)
      const yaw = Math.atan2(nx - x, nz - z)
      const breathe = Math.max(0, Math.sin(t * 0.09 + turtle.seed * 30) - 0.8) * 5
      const floor = heightAt(x, z) + 0.35
      const y = Math.max(floor, THREE.MathUtils.lerp(-0.45 + breathe * 0.28, -1.9, turtle.dive))
      const shade = (hex: number) =>
        color
          .setHex(hex)
          .lerp(DEEP_WATER, turtle.dive * 0.55)
          .getHex()
      drawTurtle(x, y, z, yaw, t * (1 + turtle.dive) + i, shade)
    })

    // --- 跃鱼：钓点附近不时有鱼跃出水面（钓点的提示）------------------------------------------
    if (spots.length)
      for (let k = 0; k < 3; k++) {
        const period = 5.5
        const local = t + k * 1.9
        const cycle = Math.floor(local / period)
        const phase = local - cycle * period
        const spot = spots[Math.floor(random(cycle * 7 + k) * spots.length)]!
        const a = random(cycle * 11 + k * 3) * 6.28,
          r = 1 + random(cycle * 5 + k) * 2.5
        const x0 = spot.x + Math.cos(a) * r,
          z0 = spot.z + Math.sin(a) * r
        const dir = random(cycle * 17 + k) * 6.28
        const travel = 1.5
        if (phase < 0.9) {
          const u = phase / 0.9
          const x = x0 + Math.sin(dir) * travel * u,
            z = z0 + Math.cos(dir) * travel * u
          fish(
            x,
            0.1 + Math.sin(Math.PI * u) * 0.75,
            z,
            dir,
            -Math.cos(Math.PI * u) * 1.1,
            0xc9dde0,
            Math.sin(t * 20) * 0.4,
            1.2,
          )
        }
        splash(x0, z0, phase, 0.9)
        splash(x0 + Math.sin(dir) * travel, z0 + Math.cos(dir) * travel, phase - 0.9, 0.9)
      }

    for (const [mesh, count] of [
      [bodies, bodyIndex],
      [wings, wingIndex],
      [rings, ringIndex],
      [spray, sprayIndex],
    ] as const) {
      mesh.count = count
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }

  /** 海龟：珊瑚秘湾那只（龟壳 + 七片鳞甲 + 头 + 四鳍），放大 1.3 倍。 */
  function drawTurtle(
    x: number,
    y: number,
    z: number,
    yaw: number,
    stroke: number,
    shade: (hex: number) => number,
  ) {
    const k = 1.3
    const at = (lateral: number, longitudinal: number) => [
      x + Math.cos(yaw) * lateral * k + Math.sin(yaw) * longitudinal * k,
      z - Math.sin(yaw) * lateral * k + Math.cos(yaw) * longitudinal * k,
    ]
    const part = (
      px: number,
      py: number,
      pz: number,
      sx: number,
      sy: number,
      sz: number,
      partYaw: number,
      hex: number,
    ) => {
      if (bodyIndex >= MAX_BODIES) return
      position.set(px, py, pz)
      scale.set(sx * k, sy * k, sz * k)
      quaternion.setFromEuler(euler.set(0, partYaw, 0))
      put(bodies, bodyIndex++, quaternion, shade(hex))
    }
    part(x, y, z, 0.36, 0.17, 0.46, yaw, 0x4b9272)
    for (let scute = 0; scute < 7; scute++) {
      const a = (scute * Math.PI) / 3
      const [sx, sz] = scute === 6 ? [x, z] : at(Math.cos(a) * 0.19, Math.sin(a) * 0.27)
      part(
        sx!,
        y + 0.18 * k - (scute === 6 ? 0 : 0.035),
        sz!,
        scute === 6 ? 0.11 : 0.085,
        0.035,
        0.12,
        yaw,
        scute % 2 ? 0x87ad70 : 0x6eaa73,
      )
    }
    const [hx, hz] = at(0, 0.48)
    part(hx!, y, hz!, 0.13, 0.1, 0.17, yaw, 0x83bd83)
    for (const side of [-1, 1])
      for (const front of [-1, 1]) {
        const [fx, fz] = at(side * 0.36, front * 0.23)
        part(
          fx!,
          y - 0.03 + Math.sin(stroke * 1.7 + front) * 0.025,
          fz!,
          0.25,
          0.035,
          0.1,
          yaw + side * front * (0.35 + Math.sin(stroke * 1.7) * 0.2),
          0x83b889,
        )
      }
  }

  update(0, { x: 0, z: 0, heading: 0, speed: 0 }, false)
  let disposed = false
  return {
    group,
    schools,
    update,
    dispose() {
      if (disposed) return
      disposed = true
      for (const mesh of meshes) mesh.dispose()
      group.removeFromParent()
    },
  }
}
