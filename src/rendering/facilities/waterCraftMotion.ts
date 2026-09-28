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
import { padTangentCircuit } from './motionProfiles'

/** 世界单位/秒。水上飞机比双翼机（6.7）略慢：浮筒拖着，观光航线也不赶。 */
export const SEAPLANE_CRUISE_SPEED = 6.2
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
  /** 半圈的横向半径——转弯甩出 2 × 这个距离。 */
  radiusX: number
  /** 半圈沿航道方向的半径。 */
  radiusZ: number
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
  /** 0～1：浮筒激起的水花强度，只在水面滑行时非零。 */
  spray: number
}

/** 停靠点掉头 + 上客的总时长。 */
const SEAPLANE_DOCK_SECONDS = 4
/** 触水时的速度（占巡航比例）：最慢的时刻就是落水那一下。 */
const SEAPLANE_TOUCHDOWN_SPEED = 0.5
/** 爬升角 ~21°：比双翼机的 30° 平缓——浮筒机是"慢慢离开水面"的。 */
const SEAPLANE_CLIMB_TANGENT = Math.tan(0.36)
const SEAPLANE_ROTATE_FRACTION = 0.62
const SEAPLANE_TOUCHDOWN_FRACTION = 0.86
const SEAPLANE_MAX_BANK = 0.38

interface SeaplaneGeometry {
  rotateZ: number
  climbOutZ: number
  touchdownZ: number
  approach: (u: number) => PathPoint
  approachArc: ReturnType<typeof measureArcLength>
  rollLength: number
  climbLength: number
  circuitLength: number
  rolloutLength: number
}

const seaplaneGeometries = new WeakMap<SeaplaneCircuitParams, SeaplaneGeometry>()
const seaplaneTimelines = new WeakMap<SeaplaneCircuitParams, FlightTimeline>()

function seaplaneGeometry(params: SeaplaneCircuitParams): SeaplaneGeometry {
  const cached = seaplaneGeometries.get(params)
  if (cached) return cached
  const { laneLength, restY, cruiseY, radiusX, radiusZ } = params
  const rotateZ = laneLength * SEAPLANE_ROTATE_FRACTION
  const climbOutZ = rotateZ + (cruiseY - restY) / SEAPLANE_CLIMB_TANGENT
  const touchdownZ = laneLength * SEAPLANE_TOUCHDOWN_FRACTION
  // 半圈结束在 (-2Rx, climbOutZ)、朝 -Z；回到航道要横移 2Rx。两端切线都顺着 -Z，
  // 所以接缝处航向连续，中间是一段平缓的 S 弯，而不是一条斜线加两次急转。
  const reach = (climbOutZ - touchdownZ) * 0.45
  const p0 = { x: -2 * radiusX, z: climbOutZ }
  const p1 = { x: -2 * radiusX, z: climbOutZ - reach }
  const p2 = { x: 0, z: touchdownZ + reach }
  const p3 = { x: 0, z: touchdownZ }
  const approach = (u: number) => cubicBezier(p0, p1, p2, p3, u)
  const approachArc = measureArcLength((u) => {
    const point = approach(u)
    return { x: point.x, y: 0, z: point.z }
  })
  // 周长的一半：padTangentCircuit 的 θ 0→π 是完整椭圆的一半。
  const half = measureArcLength((u) => {
    const point = padTangentCircuit(u * Math.PI, radiusX, radiusZ)
    return { x: point.x, y: 0, z: point.z }
  }).totalLength
  const geometry: SeaplaneGeometry = {
    rotateZ,
    climbOutZ,
    touchdownZ,
    approach,
    approachArc,
    rollLength: rotateZ,
    climbLength: Math.hypot(cruiseY - restY, climbOutZ - rotateZ),
    circuitLength: half,
    rolloutLength: touchdownZ,
  }
  seaplaneGeometries.set(params, geometry)
  return geometry
}

function seaplaneTimeline(params: SeaplaneCircuitParams): FlightTimeline {
  const cached = seaplaneTimelines.get(params)
  if (cached) return cached
  const geometry = seaplaneGeometry(params)
  const timeline = buildFlightTimeline(
    [
      { length: 0, holdSeconds: SEAPLANE_DOCK_SECONDS },
      { length: geometry.rollLength, entrySpeed: 0, exitSpeed: 1 },
      { length: geometry.climbLength },
      { length: geometry.circuitLength },
      {
        length: geometry.approachArc.totalLength,
        entrySpeed: 1,
        exitSpeed: SEAPLANE_TOUCHDOWN_SPEED,
      },
      { length: geometry.rolloutLength, entrySpeed: SEAPLANE_TOUCHDOWN_SPEED, exitSpeed: 0 },
    ],
    SEAPLANE_CRUISE_SPEED,
  )
  seaplaneTimelines.set(params, timeline)
  return timeline
}

export function seaplaneCircuitCycleSeconds(params: SeaplaneCircuitParams): number {
  return seaplaneTimeline(params).cycleSeconds
}

/**
 * 水上飞机的一圈：停靠点掉头上客 → 顺航道水面滑跑 → 离水爬升 → 外海上空半圈 →
 * S 弯对准航道、边下降边减速 → 在航道外端触水 → 朝码头滑回停靠点。
 *
 * 降落是**逆向**落在同一条航道上的：顺向落地会停在航道外端，下一圈得先开回来；
 * 逆向落地正好滑回码头，也就是"水上降落、停在岸边"。
 */
export function seaplaneCircuitPose(
  elapsedSeconds: number,
  params: SeaplaneCircuitParams,
): SeaplanePose {
  const { restY, cruiseY, radiusX, radiusZ } = params
  const geometry = seaplaneGeometry(params)
  const cursor = seaplaneTimeline(params).at(elapsedSeconds)
  const climbAngle = Math.atan(SEAPLANE_CLIMB_TANGENT)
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
        spray: 0,
      }
    case 1: {
      // 滑跑后段机头微抬（浮筒机抬头滑水），离水那一刻正好接上爬升角的一半。
      const lift = smoothstep(0.55, 1, cursor.progress)
      return {
        x: 0,
        y: restY,
        z: geometry.rollLength * cursor.progress,
        headingRadians: 0,
        pitchRadians: climbAngle * 0.5 * lift,
        bankRadians: 0,
        spray: cursor.speedFraction,
      }
    }
    case 2: {
      const t = cursor.progress
      return {
        x: 0,
        y: restY + (cruiseY - restY) * t,
        z: geometry.rotateZ + (geometry.climbOutZ - geometry.rotateZ) * t,
        headingRadians: 0,
        // 离水时是半角，很快抬到满角，爬到顶前改平进入转弯。
        pitchRadians:
          climbAngle * (0.5 + 0.5 * smoothstep(0, 0.2, t)) * (1 - smoothstep(0.75, 1, t)),
        bankRadians: 0,
        spray: 0,
      }
    }
    case 3: {
      const theta = cursor.progress * Math.PI
      const point = padTangentCircuit(theta, radiusX, radiusZ)
      return {
        x: point.x,
        y: cruiseY,
        z: geometry.climbOutZ + point.z,
        headingRadians: point.headingRadians,
        pitchRadians: 0,
        bankRadians: SEAPLANE_MAX_BANK * Math.sin(theta),
        spray: 0,
      }
    }
    case 4: {
      const u = geometry.approachArc.uAt(cursor.progress)
      const point = geometry.approach(u)
      const { heading, curvature } = headingAndCurvature(geometry.approach, u)
      // 高度按"平飞进入、拉平触水"两端导数为零的曲线下降：下沉最快在中段，
      // 接缝处垂直速度连续。
      const descent = 1 - smoothstep(0, 1, cursor.progress)
      return {
        x: point.x,
        y: restY + (cruiseY - restY) * descent,
        z: point.z,
        headingRadians: heading,
        // 进近机头微低，最后拉平时抬回来。
        pitchRadians:
          -0.08 * Math.sin(Math.PI * cursor.progress) + 0.06 * smoothstep(0.85, 1, cursor.progress),
        // 贝塞尔端点曲率不为零；两端各淡入淡出一小段，接缝处坡度连续、触水时机翼放平。
        bankRadians:
          SEAPLANE_MAX_BANK *
          Math.tanh(-curvature * radiusX * 0.9) *
          smoothstep(0, 0.15, cursor.progress) *
          (1 - smoothstep(0.75, 0.95, cursor.progress)),
        spray: 0,
      }
    }
    default:
      return {
        x: 0,
        y: restY,
        z: geometry.touchdownZ * (1 - cursor.progress),
        headingRadians: Math.PI,
        pitchRadians: 0.06 * (1 - smoothstep(0, 0.4, cursor.progress)),
        bankRadians: 0,
        spray: cursor.speedFraction / SEAPLANE_TOUCHDOWN_SPEED,
      }
  }
}

// ---------------------------------------------------------------------------
// 摩托艇拖曳伞
// ---------------------------------------------------------------------------

export interface TowParasailParams {
  /** 出港直线段长度。 */
  outLength: number
  /** 回转半圈的横向半径（回程在 -X 一侧，横向甩出 2 × 这个距离）。 */
  radiusX: number
  radiusZ: number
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
  /** 艇的速度（占巡航比例），驱动尾浪。 */
  speedFraction: number
}

interface TowPlan {
  point: (u: number) => PathPoint
  arc: ReturnType<typeof measureArcLength>
  timeline: FlightTimeline
  accelLength: number
  decelLength: number
}

const TOW_DOCK_SECONDS = 4.5
const towPlans = new WeakMap<TowParasailParams, TowPlan>()

function towPlan(params: TowParasailParams): TowPlan {
  const cached = towPlans.get(params)
  if (cached) return cached
  const { outLength, radiusX, radiusZ } = params
  // 三段拼成一条闭合于停靠点的路径：出港直线 → 左回半圈 → 贝塞尔 S 弯回停靠点。
  // u 只是拼接参数，真正的匀速靠下面的弧长表。
  const straightEnd = 0.25
  const circuitEnd = 0.62
  const reach = outLength * 0.5
  const p0 = { x: -2 * radiusX, z: outLength }
  const p1 = { x: -2 * radiusX, z: outLength - reach }
  const p2 = { x: 0, z: reach }
  const p3 = { x: 0, z: 0 }
  const point = (u: number): PathPoint => {
    if (u <= straightEnd) return { x: 0, z: (u / straightEnd) * outLength }
    if (u <= circuitEnd) {
      const circuit = padTangentCircuit(
        ((u - straightEnd) / (circuitEnd - straightEnd)) * Math.PI,
        radiusX,
        radiusZ,
      )
      return { x: circuit.x, z: outLength + circuit.z }
    }
    return cubicBezier(p0, p1, p2, p3, (u - circuitEnd) / (1 - circuitEnd))
  }
  const arc = measureArcLength((u) => {
    const p = point(u)
    return { x: p.x, y: 0, z: p.z }
  }, 1024)
  const accelLength = outLength * 0.55
  const decelLength = Math.min(arc.totalLength * 0.2, outLength * 0.9)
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
 * 拖曳伞的一圈：艇停在码头外、伞收在艇尾平台上 → 艇加速出港，拖绳放出、伞被拉起 →
 * 外海半圈 → 回程 S 弯里收绳、伞降回艇尾 → 减速停回停靠点并掉头。
 *
 * 伞不是固定挂在艇后的"吊杆"：它沿**艇刚走过的路径**落后一段拖绳长度，转弯时自然
 * 被甩在外侧再跟上来——这是拖曳伞最好认的动作。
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
  // 出港直线一过半开始放伞，回程最后一段收完。
  const deploy = docked
    ? 0
    : Math.min(
        smoothstep(plan.accelLength * 0.35, params.outLength * 0.95, s),
        1 - smoothstep(total - plan.decelLength * 1.8, total - plan.decelLength * 0.5, s),
      )
  const lagS = Math.max(0, s - params.towLength * deploy)
  const sailU = plan.arc.uAt(lagS / total)
  const sailPoint = plan.point(sailU)
  const sailFrame = headingAndCurvature(plan.point, sailU)
  // 收着的时候伞坐在艇尾平台上，而不是艇中央。
  const tuckBack = 1.1 * (1 - deploy)
  const sailHeading = deploy > 0.02 ? sailFrame.heading : boatHeading
  return {
    boat: {
      x: boatPoint.x,
      y: params.restY,
      z: boatPoint.z,
      headingRadians: boatHeading,
      // 艇在弯里向内压，幅度小。
      bankRadians: docked ? 0 : 0.12 * Math.tanh(-boatFrame.curvature * params.radiusX),
    },
    sail: {
      x: sailPoint.x - Math.sin(sailHeading) * tuckBack,
      y: params.restY + 0.55 + params.sailHeight * deploy,
      z: sailPoint.z - Math.cos(sailHeading) * tuckBack,
      headingRadians: sailHeading,
      bankRadians: deploy * 0.3 * Math.tanh(-sailFrame.curvature * params.radiusX),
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
