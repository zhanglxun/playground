/**
 * 水上设施的运动数学（翡翠孤峰阶段 D）：水上飞机、摩托艇拖曳伞、水上摩托。
 *
 * 三者共用一个航道坐标系：**原点是码头外的停靠点，+Z 朝外海**，Y 与设施原点同高
 * （所以水面是负的 `restY`）。建模侧把整个航道组转到码头朝向上，这里只写局部坐标。
 *
 * 定时全部走 `flightTiming`（弧长 + 巡航速度 → 周期），不写周期常量，原因见那个模块
 * 顶部；和双翼机的差别在于**每个接缝的航向也是连续的**：双翼机的"半圈 → 直线进近"
 * 在世界航程下有五十多度的航向跳变，这里的回程一律是端点切线对齐的三次贝塞尔。
 */

import type { FlightTimeline } from './flightTiming'
import { buildFlightTimeline, measureArcLength } from './flightTiming'

/** 世界单位/秒。水上飞机绕整座岛一圈，比双翼机（6.7）快一点，一圈约两分钟。 */
export const SEAPLANE_CRUISE_SPEED = 8
/** 拖伞快艇：伞要被拉得起来，速度不能太低；比水上摩托稳。 */
export const TOW_BOAT_CRUISE_SPEED = 4.6
/** 水上摩托：三台里最快、弯最急的一种。 */
export const JET_SKI_CRUISE_SPEED = 5.4

interface PathPoint {
  x: number
  z: number
}

function cubicBezier(
  p0: PathPoint,
  p1: PathPoint,
  p2: PathPoint,
  p3: PathPoint,
  u: number,
): PathPoint {
  const a = (1 - u) ** 3
  const b = 3 * (1 - u) ** 2 * u
  const c = 3 * (1 - u) * u * u
  const d = u ** 3
  return {
    x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    z: a * p0.z + b * p1.z + c * p2.z + d * p3.z,
  }
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2
}

/**
 * 平面路径在某点的切向偏航角与有符号曲率（中心差分）。
 *
 * `closed` 的路径在 0/1 处回绕取样；开放路径在端点改用单侧差分——两点重合时
 * `atan2(0, 0)` 会给出一个毫无意义的 0，端点就多出一个假的急弯。
 */
function headingAndCurvature(
  at: (u: number) => PathPoint,
  u: number,
  closed = false,
  du = 1e-3,
): { heading: number; curvature: number } {
  const wrap = (v: number) => (closed ? ((v % 1) + 1) % 1 : Math.min(1, Math.max(0, v)))
  const a = at(wrap(u - du))
  const b = at(wrap(u))
  const c = at(wrap(u + du))
  const back = Math.hypot(b.x - a.x, b.z - a.z)
  const ahead = Math.hypot(c.x - b.x, c.z - b.z)
  const h2 = ahead > 1e-9 ? Math.atan2(c.x - b.x, c.z - b.z) : Math.atan2(b.x - a.x, b.z - a.z)
  const h1 = back > 1e-9 ? Math.atan2(b.x - a.x, b.z - a.z) : h2
  let turn = h2 - h1
  while (turn > Math.PI) turn -= Math.PI * 2
  while (turn < -Math.PI) turn += Math.PI * 2
  const span = (back + ahead) / 2
  const heading = Math.atan2(c.x - a.x, c.z - a.z)
  return { heading, curvature: span > 1e-9 && back > 1e-9 && ahead > 1e-9 ? turn / span : 0 }
}

// ---------------------------------------------------------------------------
// 水上飞机
// ---------------------------------------------------------------------------

export interface SeaplaneCircuitParams {
  /** 航道（水面跑道）长度：起飞滑跑和降落滑回都在这一段里。 */
  laneLength: number
  /** 浮筒底面贴水时飞机原点的高度。 */
  restY: number
  /** 巡航高度。 */
  cruiseY: number
  /**
   * 绕行圆心（航道坐标）。游戏里是**岛心**：飞机离水后接上一个绕岛的大圆，飞完一整圈
   * 再转回自己的航道降落。画廊里没有岛，给一个贴着模型的小圆心。
   */
  orbitX: number
  orbitZ: number
  orbitRadius: number
}

export interface SeaplanePose {
  x: number
  y: number
  z: number
  headingRadians: number
  /** 机头上仰为正。 */
  pitchRadians: number
  /** 右翼抬起为正（与 `runwayFlightPose` 相同约定）。 */
  bankRadians: number
}

/** 停靠点掉头 + 上客的总时长。 */
const SEAPLANE_DOCK_SECONDS = 4
/** 触水时的速度（占巡航比例）：最慢的时刻就是落水那一下。 */
const SEAPLANE_TOUCHDOWN_SPEED = 0.5
const SEAPLANE_ROTATE_FRACTION = 0.6
const SEAPLANE_TOUCHDOWN_FRACTION = 0.86
const SEAPLANE_MAX_BANK = 0.36
/** 离水后多长的空中路程爬到巡航高度；进近多长的路程降回水面。 */
const SEAPLANE_CLIMB_LENGTH = 55
const SEAPLANE_DESCENT_LENGTH = 75
/** 接入绕岛圆时沿圆周让出的角度（接入弯的长短），以及离开圆周时提前的角度。 */
const SEAPLANE_JOIN_ANGLE = 0.35
const SEAPLANE_EXIT_ANGLE = 0.55

interface SeaplanePlan {
  rotateZ: number
  touchdownZ: number
  /** 空中路径：接入弯 → 绕岛圆弧 → 转回航道的进近弯，u 只是拼接参数。 */
  air: (u: number) => PathPoint
  airArc: ReturnType<typeof measureArcLength>
  timeline: FlightTimeline
}

const seaplanePlans = new WeakMap<SeaplaneCircuitParams, SeaplanePlan>()

function seaplanePlan(params: SeaplaneCircuitParams): SeaplanePlan {
  const cached = seaplanePlans.get(params)
  if (cached) return cached
  const { laneLength, orbitX, orbitZ, orbitRadius: R } = params
  const rotateZ = laneLength * SEAPLANE_ROTATE_FRACTION
  const touchdownZ = laneLength * SEAPLANE_TOUCHDOWN_FRACTION
  const liftoff = { x: 0, z: rotateZ }
  const phiLift = Math.atan2(liftoff.z - orbitZ, liftoff.x - orbitX)
  // 绕行方向：让离水后的第一个弯朝 -X 转（航道局部），与其它飞行设施"出场左转"一致。
  const direction = -Math.sin(phiLift) <= 0 ? 1 : -1
  const onCircle = (phi: number): PathPoint => ({
    x: orbitX + Math.cos(phi) * R,
    z: orbitZ + Math.sin(phi) * R,
  })
  const tangent = (phi: number): PathPoint => ({
    x: -Math.sin(phi) * direction,
    z: Math.cos(phi) * direction,
  })
  const phiJoin = phiLift + direction * SEAPLANE_JOIN_ANGLE
  const phiExit = phiLift + direction * (Math.PI * 2 - SEAPLANE_EXIT_ANGLE)
  const join = onCircle(phiJoin)
  const joinTangent = tangent(phiJoin)
  const joinReach = R * SEAPLANE_JOIN_ANGLE * 0.6
  const exit = onCircle(phiExit)
  const exitTangent = tangent(phiExit)
  const touchdown = { x: 0, z: touchdownZ }
  // 各段端点切线对齐，整条空中路径航向连续。
  const joinCurve = (u: number) =>
    cubicBezier(
      liftoff,
      { x: 0, z: rotateZ + joinReach },
      { x: join.x - joinTangent.x * joinReach, z: join.z - joinTangent.z * joinReach },
      join,
      u,
    )
  const approachCurve = (u: number) =>
    cubicBezier(
      exit,
      { x: exit.x + exitTangent.x * 24, z: exit.z + exitTangent.z * 24 },
      { x: 0, z: touchdownZ + 32 },
      touchdown,
      u,
    )
  const joinEnd = 0.08
  const arcEnd = 0.9
  const air = (u: number): PathPoint => {
    if (u <= joinEnd) return joinCurve(u / joinEnd)
    if (u <= arcEnd) {
      const t = (u - joinEnd) / (arcEnd - joinEnd)
      return onCircle(phiJoin + (phiExit - phiJoin) * t)
    }
    return approachCurve((u - arcEnd) / (1 - arcEnd))
  }
  const airArc = measureArcLength((u) => {
    const point = air(u)
    return { x: point.x, y: 0, z: point.z }
  }, 4096)
  const descent = Math.min(SEAPLANE_DESCENT_LENGTH, airArc.totalLength * 0.3)
  const timeline = buildFlightTimeline(
    [
      { length: 0, holdSeconds: SEAPLANE_DOCK_SECONDS },
      { length: rotateZ, entrySpeed: 0, exitSpeed: 1 },
      { length: airArc.totalLength - descent },
      { length: descent, entrySpeed: 1, exitSpeed: SEAPLANE_TOUCHDOWN_SPEED },
      { length: touchdownZ, entrySpeed: SEAPLANE_TOUCHDOWN_SPEED, exitSpeed: 0 },
    ],
    SEAPLANE_CRUISE_SPEED,
  )
  const plan = { rotateZ, touchdownZ, air, airArc, timeline }
  seaplanePlans.set(params, plan)
  return plan
}

export function seaplaneCircuitCycleSeconds(params: SeaplaneCircuitParams): number {
  return seaplanePlan(params).timeline.cycleSeconds
}

/** 空中路径上某点的高度：离水后缓缓爬升，进近段缓缓降回，两端垂直速度为零。 */
function seaplaneAltitude(params: SeaplaneCircuitParams, s: number, total: number): number {
  const climb = smoothstep(0, SEAPLANE_CLIMB_LENGTH, s)
  const descent = 1 - smoothstep(total - Math.min(SEAPLANE_DESCENT_LENGTH, total * 0.3), total, s)
  return params.restY + (params.cruiseY - params.restY) * Math.min(climb, descent)
}

/**
 * 水上飞机的一圈：停靠点掉头上客 → 顺航道水面滑跑 → 离水、边爬升边接上绕岛大圆 →
 * 绕岛飞完一整圈 → 转回自己的航道、边下降边减速 → 在航道外端**逆向**触水 → 滑回码头。
 *
 * 逆向降落是为了正好滑回停靠点（顺向落地会停在航道外端，下一圈得先开回来）。
 */
export function seaplaneCircuitPose(
  elapsedSeconds: number,
  params: SeaplaneCircuitParams,
): SeaplanePose {
  const plan = seaplanePlan(params)
  const { restY } = params
  const cursor = plan.timeline.at(elapsedSeconds)
  switch (cursor.index) {
    case 0:
      // 停在码头外掉头：上一圈滑回来时机头朝岸，这里原地转回朝外海。
      return {
        x: 0,
        y: restY,
        z: 0,
        headingRadians: Math.PI + Math.PI * easeInOutCubic(cursor.progress),
        pitchRadians: 0,
        bankRadians: 0,
      }
    case 1:
      // 滑跑后段机头微抬（浮筒机抬头滑水）。
      return {
        x: 0,
        y: restY,
        z: plan.rotateZ * cursor.progress,
        headingRadians: 0,
        pitchRadians: 0.1 * smoothstep(0.55, 1, cursor.progress),
        bankRadians: 0,
      }
    case 2:
    case 3: {
      const total = plan.airArc.totalLength
      const cruiseLength = total - Math.min(SEAPLANE_DESCENT_LENGTH, total * 0.3)
      const s =
        cursor.index === 2
          ? cursor.progress * cruiseLength
          : cruiseLength + cursor.progress * (total - cruiseLength)
      const u = plan.airArc.uAt(s / total)
      const point = plan.air(u)
      const { heading, curvature } = headingAndCurvature(plan.air, u)
      const y = seaplaneAltitude(params, s, total)
      const slope =
        (seaplaneAltitude(params, Math.min(total, s + 0.5), total) -
          seaplaneAltitude(params, Math.max(0, s - 0.5), total)) /
        1
      // 贴水那两小段（刚离水、将触水）坡度放平，触水时机翼水平。
      const nearWater = smoothstep(4, 18, s) * (1 - smoothstep(total - 24, total - 4, s))
      return {
        x: point.x,
        y,
        z: point.z,
        headingRadians: heading,
        pitchRadians: 0.1 * (1 - smoothstep(0, 10, s)) + Math.atan(slope),
        bankRadians:
          SEAPLANE_MAX_BANK * Math.tanh(-curvature * params.orbitRadius * 1.2) * nearWater,
      }
    }
    default:
      return {
        x: 0,
        y: restY,
        z: plan.touchdownZ * (1 - cursor.progress),
        headingRadians: Math.PI,
        pitchRadians: 0.06 * (1 - smoothstep(0, 0.4, cursor.progress)),
        bankRadians: 0,
      }
  }
}

// ---------------------------------------------------------------------------
// 摩托艇拖曳伞
// ---------------------------------------------------------------------------

export interface TowParasailParams {
  /** 回转半径：跑道形大圈的两头各是一个半圆，整圈在航道 -X 一侧占 2 × 这个宽度。 */
  turnRadius: number
  /** 大圈远端半圆的圆心离停靠点多远（沿航道）。 */
  farZ: number
  /** 大圈近端半圆的圆心离停靠点多远（沿航道），要大于回转半径，免得弯到码头上。 */
  nearZ: number
  /** 艇身原点（吃水线）高度。 */
  restY: number
  /** 伞完全放出后离水面的高度。 */
  sailHeight: number
  /** 拖绳完全放出后伞落后于艇的路径距离。 */
  towLength: number
}

export interface TowParasailPose {
  boat: { x: number; y: number; z: number; headingRadians: number; bankRadians: number }
  sail: { x: number; y: number; z: number; headingRadians: number; bankRadians: number }
  /** 0 = 伞收在艇尾，1 = 完全放出。 */
  deploy: number
  /** 艇的速度（占巡航比例）。 */
  speedFraction: number
}

interface TowPlan {
  point: (u: number) => PathPoint
  arc: ReturnType<typeof measureArcLength>
  timeline: FlightTimeline
  accelLength: number
  decelLength: number
}

const TOW_DOCK_SECONDS = 5
const towPlans = new WeakMap<TowParasailParams, TowPlan>()

function towPlan(params: TowParasailParams): TowPlan {
  const cached = towPlans.get(params)
  if (cached) return cached
  const { turnRadius: R, farZ, nearZ } = params
  // 出港直线 → 远端左回半圆 → 回程直线 → 近端半圆掉头 → 再出去一趟 → 远端半圆 → S 弯回港。
  // 比一个来回长一倍多，全程仍在同一块航道里；u 只是拼接参数，匀速靠弧长表。
  const reach = farZ * 0.5
  const segments: ((t: number) => PathPoint)[] = [
    (t) => ({ x: 0, z: t * farZ }),
    (t) => ({ x: R * (Math.cos(t * Math.PI) - 1), z: farZ + R * Math.sin(t * Math.PI) }),
    (t) => ({ x: -2 * R, z: farZ + (nearZ - farZ) * t }),
    (t) => ({ x: -R - R * Math.cos(t * Math.PI), z: nearZ - R * Math.sin(t * Math.PI) }),
    (t) => ({ x: 0, z: nearZ + (farZ - nearZ) * t }),
    (t) => ({ x: R * (Math.cos(t * Math.PI) - 1), z: farZ + R * Math.sin(t * Math.PI) }),
    (t) =>
      cubicBezier(
        { x: -2 * R, z: farZ },
        { x: -2 * R, z: farZ - reach },
        { x: 0, z: reach },
        { x: 0, z: 0 },
        t,
      ),
  ]
  const point = (u: number): PathPoint => {
    const scaled = Math.min(segments.length - 1e-9, Math.max(0, u * segments.length))
    const index = Math.floor(scaled)
    return segments[index]!(scaled - index)
  }
  const arc = measureArcLength((u) => {
    const p = point(u)
    return { x: p.x, y: 0, z: p.z }
  }, 2048)
  const accelLength = farZ * 0.5
  const decelLength = farZ * 0.7
  const timeline = buildFlightTimeline(
    [
      { length: 0, holdSeconds: TOW_DOCK_SECONDS },
      { length: accelLength, entrySpeed: 0, exitSpeed: 1 },
      { length: arc.totalLength - accelLength - decelLength },
      { length: decelLength, entrySpeed: 1, exitSpeed: 0 },
    ],
    TOW_BOAT_CRUISE_SPEED,
  )
  const plan = { point, arc, timeline, accelLength, decelLength }
  towPlans.set(params, plan)
  return plan
}

export function towParasailCycleSeconds(params: TowParasailParams): number {
  return towPlan(params).timeline.cycleSeconds
}

/**
 * 拖曳伞的一圈：艇停在码头外、游客坐在艇尾平台、伞收着 → 艇加速出港，拖绳一点点放出，
 * 伞被慢慢拉起 → 高空跟着艇跑完一整个大圈 → 回程慢慢收绳、伞降回艇尾 → 停回码头掉头。
 *
 * 升降各占约四分之一路程、用两端导数为零的曲线，起落都是"慢慢离开 / 慢慢落回"，
 * 不是一出港就弹上天。伞沿**艇刚走过的路径**落后一段拖绳，转弯时被甩到外侧再跟上来。
 */
export function towParasailPose(
  elapsedSeconds: number,
  params: TowParasailParams,
): TowParasailPose {
  const plan = towPlan(params)
  const total = plan.arc.totalLength
  const cursor = plan.timeline.at(elapsedSeconds)
  const s = plan.timeline.arcProgressAt(elapsedSeconds) * total
  const docked = cursor.index === 0
  const boatU = plan.arc.uAt(s / total)
  const boatPoint = plan.point(boatU)
  const boatFrame = headingAndCurvature(plan.point, boatU)
  const boatHeading = docked
    ? Math.PI + Math.PI * easeInOutCubic(cursor.progress)
    : boatFrame.heading
  const riseStart = plan.accelLength * 0.6
  const rise = total * 0.26
  const fallEnd = total - plan.decelLength * 0.4
  // smoothstep 的峰值斜率比 smootherstep 低（1.5 对 1.875），升降更匀、更慢。
  const deploy = docked
    ? 0
    : Math.min(
        smoothstep(riseStart, riseStart + rise, s),
        1 - smoothstep(fallEnd - rise, fallEnd, s),
      )
  const lagS = Math.max(0, s - params.towLength * deploy)
  const sailU = plan.arc.uAt(lagS / total)
  const sailPoint = plan.point(sailU)
  const sailFrame = headingAndCurvature(plan.point, sailU)
  // 收着的时候游客坐在艇尾平台上，而不是艇中央。
  const tuckBack = 1.2 * (1 - deploy)
  const sailHeading = deploy > 0.02 ? sailFrame.heading : boatHeading
  return {
    boat: {
      x: boatPoint.x,
      y: params.restY,
      z: boatPoint.z,
      headingRadians: boatHeading,
      bankRadians: docked ? 0 : 0.12 * Math.tanh(-boatFrame.curvature * params.turnRadius),
    },
    sail: {
      x: sailPoint.x - Math.sin(sailHeading) * tuckBack,
      y: params.restY + 0.55 + params.sailHeight * deploy,
      z: sailPoint.z - Math.cos(sailHeading) * tuckBack,
      headingRadians: sailHeading,
      bankRadians: deploy * 0.3 * Math.tanh(-sailFrame.curvature * params.turnRadius),
    },
    deploy,
    speedFraction: cursor.speedFraction,
  }
}

// ---------------------------------------------------------------------------
// 水上摩托
// ---------------------------------------------------------------------------

export interface JetSkiSlalomParams {
  /** "8"字中心离停靠点多远（沿航道）。 */
  centerZ: number
  /** 横向半幅。 */
  radiusX: number
  /** 纵向半幅：长轴顺着航道，整片活动区是一条窄长水面。 */
  radiusZ: number
  restY: number
}

export interface JetSkiPose {
  x: number
  y: number
  z: number
  headingRadians: number
  /** 压弯：水上摩托向弯内侧倾，右翼（+X）抬起为正。 */
  bankRadians: number
}

const jetSkiArcs = new WeakMap<JetSkiSlalomParams, ReturnType<typeof measureArcLength>>()

function jetSkiPoint(params: JetSkiSlalomParams, u: number): PathPoint {
  const theta = u * Math.PI * 2
  // 长轴沿 Z 的伯努利双纽线变体（与滑翔伞同一族），交叉点在 "8" 字中心。
  return {
    x: Math.sin(2 * theta) * params.radiusX,
    z: params.centerZ + Math.sin(theta) * params.radiusZ,
  }
}

function jetSkiArc(params: JetSkiSlalomParams) {
  const cached = jetSkiArcs.get(params)
  if (cached) return cached
  const arc = measureArcLength((u) => {
    const p = jetSkiPoint(params, u)
    return { x: p.x, y: 0, z: p.z }
  })
  jetSkiArcs.set(params, arc)
  return arc
}

export function jetSkiSlalomCycleSeconds(params: JetSkiSlalomParams): number {
  return jetSkiArc(params).totalLength / JET_SKI_CRUISE_SPEED
}

/**
 * 一台水上摩托在 "8" 字上的位置。`phase` 是它在整圈里的错位（0～1）：三台按 1/3 错开时，
 * 经过交叉点的时刻均匀相隔 1/6 圈，永远不会在 "8" 字中心撞上。
 */
export function jetSkiSlalomPose(
  elapsedSeconds: number,
  params: JetSkiSlalomParams,
  phase: number,
): JetSkiPose {
  const arc = jetSkiArc(params)
  const cycle = arc.totalLength / JET_SKI_CRUISE_SPEED
  const progress = (((elapsedSeconds / cycle + phase) % 1) + 1) % 1
  const u = arc.uAt(progress)
  const point = jetSkiPoint(params, u)
  const { heading, curvature } = headingAndCurvature((v) => jetSkiPoint(params, v), u, true)
  return {
    x: point.x,
    // 轻微颠簸：两台错开频率，不会同步上下。
    y: params.restY + Math.sin(elapsedSeconds * 3.1 + phase * 11) * 0.035,
    z: point.z,
    headingRadians: heading,
    bankRadians: 0.42 * Math.tanh(-curvature * params.radiusX * 1.4),
  }
}
