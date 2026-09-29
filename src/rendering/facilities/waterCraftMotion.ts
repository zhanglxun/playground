import * as THREE from 'three'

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
export const TOW_BOAT_CRUISE_SPEED = 5.4
/** 水上摩托的参考巡航速度：一趟的路线长度按它和一趟时长配平（实际随路线长短浮动）。 */
export const JET_SKI_CRUISE_SPEED = 7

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

/** 过一串航点的 Catmull-Rom 曲线（向心参数化，不会在折角处打结）。 */
function catmullRom(points: PathPoint[]): (u: number) => PathPoint {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(p.x, 0, p.z)),
    false,
    'centripetal',
  )
  const probe = new THREE.Vector3()
  return (u) => {
    curve.getPoint(Math.min(1, Math.max(0, u)), probe)
    return { x: probe.x, z: probe.z }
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

/**
 * 沿岸远足弧线（航道坐标）：圆心、半径、码头端方位，以及沿方位角增大 / 减小方向各能开出去
 * 的弧度。由 `excursionInLane` 从渲染器解析的设施局部弧线换算而来。
 */
export interface LaneExcursion {
  cx: number
  cz: number
  radius: number
  startAngle: number
  sweepPlus: number
  sweepMinus: number
  /** 航线要绕开的水面标记物（浮标），航道坐标。 */
  avoid?: PathPoint[]
}

/** 绕浮标时离它保持的距离：艇身半宽 + 浮标半径 + 一点余量。 */
const MARKER_CLEARANCE = 5.5

/**
 * 在离标记物太近的航段旁插一个绕行点：取航段上离标记物最近的一点，沿"标记物 → 该点"方向
 * 推到 `MARKER_CLEARANCE` 外。于是艇会在浮标旁兜一下，而不是从浮标中间穿过去。
 * 反复做两遍，处理一个绕行点又挨着另一个浮标的情况。
 */
function detourAround(points: PathPoint[], markers: readonly PathPoint[]): PathPoint[] {
  // 先推折点：标记物正好落在某个航点附近时，下面按航段中段插点的逻辑会跳过端点。
  // 首尾两个点是泊位与出港对准点，不动。
  let result = points.map((p, index) => {
    if (index < 2 || index >= points.length - 2) return p
    let moved = p
    for (const m of markers) {
      const distance = Math.hypot(moved.x - m.x, moved.z - m.z)
      if (distance >= MARKER_CLEARANCE || distance < 1e-6) continue
      const k = MARKER_CLEARANCE / distance
      moved = { x: m.x + (moved.x - m.x) * k, z: m.z + (moved.z - m.z) * k }
    }
    return moved
  })
  for (let pass = 0; pass < 2; pass += 1) {
    const next: PathPoint[] = [result[0]!]
    for (let i = 1; i < result.length; i += 1) {
      const a = result[i - 1]!
      const b = result[i]!
      for (const m of markers) {
        const dx = b.x - a.x
        const dz = b.z - a.z
        const lengthSq = dx * dx + dz * dz
        if (lengthSq < 1e-9) continue
        const t = Math.min(1, Math.max(0, ((m.x - a.x) * dx + (m.z - a.z) * dz) / lengthSq))
        const px = a.x + dx * t
        const pz = a.z + dz * t
        const distance = Math.hypot(px - m.x, pz - m.z)
        if (distance >= MARKER_CLEARANCE || t <= 0.02 || t >= 0.98) continue
        // 标记物正压在航线上时，统一往航段左侧让。
        const nx = distance > 1e-6 ? (px - m.x) / distance : -dz / Math.sqrt(lengthSq)
        const nz = distance > 1e-6 ? (pz - m.z) / distance : dx / Math.sqrt(lengthSq)
        next.push({ x: m.x + nx * MARKER_CLEARANCE, z: m.z + nz * MARKER_CLEARANCE })
      }
      next.push(b)
    }
    result = next
  }
  return result
}

interface ExcursionRoute {
  direction: number
  reach: number
  /** 去程在弧线半径上的额外偏移（车队里各艇错开）。 */
  lane: number
  /** 回程向岸侧收进来多少：往返两条线不交叉。 */
  inward: number
  weave: { amplitude: number; frequency: number; phase: number }
}

/**
 * 出港 → 开上外侧弧线、顺着海岸横向开出去（带一点蛇形）→ 向岸侧掉头 → 沿内侧弧线开回来
 * → 回港。`start`/`end` 两头各带一个对准点，出港、回港都是顺直的。
 */
function excursionPoints(
  ex: LaneExcursion,
  route: ExcursionRoute,
  start: PathPoint,
  end: PathPoint,
): PathPoint[] {
  const at = (phi: number, r: number): PathPoint => ({
    x: ex.cx + Math.cos(phi) * r,
    z: ex.cz + Math.sin(phi) * r,
  })
  const { direction: dir, reach, lane, inward, weave } = route
  const outer = ex.radius + lane
  const inner = ex.radius - inward
  const points: PathPoint[] = [start, { x: start.x, z: start.z + 3.2 }]
  const steps = Math.max(3, Math.ceil(reach / 0.05))
  for (let k = 0; k <= steps; k += 1) {
    const phi = ex.startAngle + dir * (0.03 + (reach - 0.03) * (k / steps))
    const sway = weave.amplitude * Math.sin(k * weave.frequency + weave.phase) * Math.min(1, k / 3)
    points.push(at(phi, outer + sway))
  }
  // 掉头：在弧线尽头向岸侧兜一个半圆。
  const end0 = ex.startAngle + dir * reach
  points.push(at(end0 + dir * 0.03, (outer + inner) / 2))
  for (let k = steps; k >= 0; k -= 1) {
    const phi = ex.startAngle + dir * (0.09 + (reach - 0.09) * (k / steps))
    const sway = weave.amplitude * 0.5 * Math.sin(k * weave.frequency * 0.7 + weave.phase + 1.3)
    points.push(at(phi, inner + sway))
  }
  points.push({ x: end.x, z: end.z + 4.5 }, end)
  return ex.avoid?.length ? detourAround(points, ex.avoid) : points
}

/** 选远足方向：两侧都够开就随机，否则去空间大的那一侧。 */
function pickDirection(ex: LaneExcursion, random: () => number): number {
  if (ex.sweepPlus >= 0.25 && ex.sweepMinus >= 0.25) return random() < 0.5 ? 1 : -1
  return ex.sweepPlus >= ex.sweepMinus ? 1 : -1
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
  /** 沿岸远足弧线：有就走远足路线，没有（画廊、开不出去的位置）退回航道里的大圈。 */
  excursion?: LaneExcursion | null
}

/** 拖曳伞沿岸单程最多开多远（世界单位）：再长伞就一直在高空、看不出起落。 */
const TOW_EXCURSION_REACH = 110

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
  const racetrack = (u: number): PathPoint => {
    const scaled = Math.min(segments.length - 1e-9, Math.max(0, u * segments.length))
    const index = Math.floor(scaled)
    return segments[index]!(scaled - index)
  }
  let point = racetrack
  const ex = params.excursion
  if (ex) {
    const direction = ex.sweepPlus >= ex.sweepMinus ? 1 : -1
    const available = direction > 0 ? ex.sweepPlus : ex.sweepMinus
    const curve = catmullRom(
      excursionPoints(
        ex,
        {
          direction,
          reach: Math.min(available, TOW_EXCURSION_REACH / ex.radius),
          lane: 0,
          inward: 9,
          weave: { amplitude: 1.2, frequency: 0.7, phase: 0.4 },
        },
        { x: 0, z: 0 },
        { x: 0, z: 0 },
      ),
    )
    point = curve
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
  // 升降段至少 48：艇快、航线短时按比例算会升得太急（14 高的伞每秒不超过约 2.4）。
  const rise = Math.min(total * 0.4, Math.max(total * 0.26, 48))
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

export interface JetSkiRideParams {
  /** 一趟的总时长 = 设施一轮运行的时长：运行开始时从码头出发，运行结束时正好靠回码头。 */
  cycleSeconds: number
  /** 自由骑行区沿航道的范围（航道坐标，原点是停靠点）。 */
  courseNearZ: number
  courseFarZ: number
  /** 自由骑行区的横向半宽。 */
  halfWidth: number
  restY: number
  /** 路线随机种子：同一台设施每次重载路线一致，不同设施各不相同。 */
  seed: number
  /** 沿岸远足弧线：有就沿海岸横向开出去再回来，没有（画廊、开不出去）退回骑行区里的小圈。 */
  excursion?: LaneExcursion | null
}

export interface JetSkiPose {
  x: number
  y: number
  z: number
  headingRadians: number
  /** 压弯：向弯内侧倾，右翼（+X）抬起为正。 */
  bankRadians: number
}

/** 三台艇在浮码头外的泊位（航道坐标 x），与模型里的艇一一对应。 */
export const JET_SKI_SLOTS = [-2.1, 0, 2.1] as const
/** 泊位中心离停靠点多远：艇头贴着浮码头外沿（浮码头中心在 z = -4）。 */
export const JET_SKI_SLOT_Z = -1.7
const JET_SKI_HOLD_SECONDS = 2.4
const JET_SKI_PIVOT_SECONDS = 1.6
const JET_SKI_TAIL_SECONDS = 0.8
const JET_SKI_STAGGER_SECONDS = 1.4
/** 出发与靠泊各占的加减速比例（梯形速度曲线）。 */
const JET_SKI_RAMP = 0.14

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface JetSkiLap {
  point: (u: number) => PathPoint
  arc: ReturnType<typeof measureArcLength>
}

/** 三台艇之间允许的最近中心距：泊位间距 2.1、艇宽约 0.9。 */
const JET_SKI_MIN_GAP = 1.7
const JET_SKI_ATTEMPTS = 24

const jetSkiLapSets = new WeakMap<JetSkiRideParams, Map<number, JetSkiLap[]>>()

function buildLap(points: PathPoint[]): JetSkiLap {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(p.x, 0, p.z)),
    false,
    'centripetal',
  )
  const probe = new THREE.Vector3()
  const point = (u: number): PathPoint => {
    curve.getPoint(u, probe)
    return { x: probe.x, z: probe.z }
  }
  const arc = measureArcLength((u) => {
    const p = point(u)
    return { x: p.x, y: 0, z: p.z }
  }, 512)
  return { point, arc }
}

/**
 * 一台艇一趟的航点：出泊位 → 绕一个随机扰动的椭圆走一圈多 → 回泊位。
 *
 * 绕行角度一路单调、不折返——第一版航点远近左右来回跳，曲线在折返处几乎打结，艇原地
 * 甩头。椭圆的圆心、大小、绕行方向和每个航点的半径都随机，三台各偏一侧、互不雷同，
 * 每趟也换一套。`banded` 是保底布局：椭圆收窄在自己那条纵向水道里，三台互不交叉。
 */
function lapPoints(
  params: JetSkiRideParams,
  ski: number,
  random: () => number,
  banded: boolean,
  direction: number,
): PathPoint[] {
  const slotX = JET_SKI_SLOTS[ski] ?? 0
  const { courseNearZ: near, courseFarZ: far, halfWidth } = params
  const bias = ski === 0 ? -1 : ski === 2 ? 1 : 0
  const halfDepth = (far - near) / 2
  const cx = banded
    ? ((ski - 1) * 2 * halfWidth) / 3
    : bias * halfWidth * (0.25 + random() * 0.2) + (random() - 0.5) * halfWidth * 0.2
  const cz = near + halfDepth + (random() - 0.5) * halfDepth * 0.2
  const rx = banded ? Math.max(0.8, halfWidth / 3 - 1) : halfWidth * (0.5 + random() * 0.25)
  const rz = halfDepth * (0.72 + random() * 0.22)
  const points: PathPoint[] = [
    { x: slotX, z: JET_SKI_SLOT_Z },
    { x: slotX, z: JET_SKI_SLOT_Z + 3 },
  ]
  // 从椭圆最靠码头的一点起绕整一圈，回到近端再顺势靠泊。
  const steps = 8
  for (let k = 0; k <= steps; k += 1) {
    const theta = -Math.PI / 2 + (direction * k * Math.PI * 2) / steps
    const wobble = 0.92 + random() * 0.16
    points.push({ x: cx + Math.cos(theta) * rx * wobble, z: cz + Math.sin(theta) * rz * wobble })
  }
  // 回泊位前先对准自己的泊位：骑行区近端离泊位留了一个转弯半径，不会原地甩头。
  points.push({ x: slotX, z: JET_SKI_SLOT_Z + 3 }, { x: slotX, z: JET_SKI_SLOT_Z })
  return points
}

/**
 * 第 `lap` 趟三台艇的路线，**一起**生成：按真实的出发时刻逐帧量三台之间的距离，太近就
 * 换一组随机航点重来；试满次数还不行，退回各走一条纵向水道的保底布局。每趟都换一套，
 * 同一台设施重载后路线一致（种子来自 facilityId）。
 */
function jetSkiLapSet(params: JetSkiRideParams, lap: number): JetSkiLap[] {
  let cache = jetSkiLapSets.get(params)
  if (!cache) {
    cache = new Map()
    jetSkiLapSets.set(params, cache)
  }
  const cached = cache.get(lap)
  if (cached) return cached
  let chosen: JetSkiLap[] | null = null
  for (let attempt = 0; attempt <= JET_SKI_ATTEMPTS && !chosen; attempt += 1) {
    const banded = attempt === JET_SKI_ATTEMPTS
    const random = mulberry32(params.seed * 7919 + lap * 1299709 + attempt * 104729)
    // 三台同向绕行，像车队一样前后错开跟进；方向每趟随机。反向绕会在远端迎面相遇。
    const direction = random() < 0.5 ? 1 : -1
    const ex = params.excursion
    const laps = ex
      ? excursionLaps(params, ex, random, banded)
      : JET_SKI_SLOTS.map((_, ski) => buildLap(lapPoints(params, ski, random, banded, direction)))
    if (banded || lapsKeepApart(params, laps)) chosen = laps
  }
  cache.set(lap, chosen!)
  // 只留最近几趟：时间只会往前走。
  if (cache.size > 6) cache.delete(cache.keys().next().value!)
  return chosen!
}

/**
 * 远足版的一趟：三台同向沿海岸开出去，各自在弧线上错开一条线、带不同的蛇形，按真实时刻
 * 错开出发。单程长度按一趟的时长配平，保底布局就是三条互不相交的平行线、不带蛇形。
 */
function excursionLaps(
  params: JetSkiRideParams,
  ex: LaneExcursion,
  random: () => number,
  banded: boolean,
): JetSkiLap[] {
  const direction = pickDirection(ex, random)
  const available = direction > 0 ? ex.sweepPlus : ex.sweepMinus
  const count = JET_SKI_SLOTS.length
  const duration =
    params.cycleSeconds -
    JET_SKI_HOLD_SECONDS -
    JET_SKI_TAIL_SECONDS -
    (count - 1) * JET_SKI_STAGGER_SECONDS
  const approach = Math.hypot(
    ex.cx + Math.cos(ex.startAngle) * ex.radius,
    ex.cz + Math.sin(ex.startAngle) * ex.radius,
  )
  const budget = duration * JET_SKI_CRUISE_SPEED - 2 * approach - 18
  const reach = Math.max(0.1, Math.min(available, budget / (2 * ex.radius)))
  return JET_SKI_SLOTS.map((slotX, ski) =>
    buildLap(
      excursionPoints(
        ex,
        {
          direction,
          reach: reach * (banded ? 1 : 0.9 + random() * 0.1),
          lane: (ski - 1) * (banded ? 2.4 : 1.6),
          inward: 7 + (ski - 1) * (banded ? 2.4 : 1.2),
          weave: banded
            ? { amplitude: 0, frequency: 1, phase: 0 }
            : {
                amplitude: 0.8 + random() * 1.4,
                frequency: 0.6 + random() * 0.6,
                phase: random() * 6.28,
              },
        },
        { x: slotX, z: JET_SKI_SLOT_Z },
        { x: slotX, z: JET_SKI_SLOT_Z },
      ),
    ),
  )
}

function lapsKeepApart(params: JetSkiRideParams, laps: JetSkiLap[]): boolean {
  for (let t = 0; t < params.cycleSeconds; t += 0.1) {
    const points = laps.map((lap, ski) => lapPosition(params, lap, ski, t).point)
    for (let i = 0; i < points.length; i += 1)
      for (let j = i + 1; j < points.length; j += 1)
        if (Math.hypot(points[i]!.x - points[j]!.x, points[i]!.z - points[j]!.z) < JET_SKI_MIN_GAP)
          return false
  }
  return true
}

/** 一趟之内某时刻的位置（不含掉头朝向）；`t` 是这一趟里的秒数。 */
function lapPosition(
  params: JetSkiRideParams,
  lap: JetSkiLap,
  ski: number,
  t: number,
): { point: PathPoint; u: number; speed: number; moving: boolean } {
  const count = JET_SKI_SLOTS.length
  const start = JET_SKI_HOLD_SECONDS + ski * JET_SKI_STAGGER_SECONDS
  const duration =
    params.cycleSeconds -
    JET_SKI_HOLD_SECONDS -
    JET_SKI_TAIL_SECONDS -
    (count - 1) * JET_SKI_STAGGER_SECONDS
  if (t < start)
    return {
      point: { x: JET_SKI_SLOTS[ski] ?? 0, z: JET_SKI_SLOT_Z },
      u: 0,
      speed: 0,
      moving: false,
    }
  const { progress, speed } = trapezoid((t - start) / duration)
  const u = lap.arc.uAt(progress)
  return { point: lap.point(u), u, speed, moving: true }
}

/** 梯形速度曲线：0～1 的时间映射到 0～1 的路程，两端各有一段匀加 / 匀减速。 */
function trapezoid(t: number): { progress: number; speed: number } {
  const a = JET_SKI_RAMP
  const peak = 1 / (1 - a)
  if (t <= 0) return { progress: 0, speed: 0 }
  if (t >= 1) return { progress: 1, speed: 0 }
  if (t < a) return { progress: (peak * t * t) / (2 * a), speed: (peak * t) / a }
  if (t > 1 - a) {
    const r = 1 - t
    return { progress: 1 - (peak * r * r) / (2 * a), speed: (peak * r) / a }
  }
  return { progress: peak * (t - a / 2), speed: peak }
}

export function jetSkiRideCycleSeconds(params: JetSkiRideParams): number {
  return params.cycleSeconds
}

/**
 * 一台水上摩托在一趟里的位姿。
 *
 * 一趟 = 设施一轮运行：先在泊位原地掉头（上一趟是艇头朝码头靠进来的），按编号错开
 * 出港，各自跑一条随机路线，再按同样的顺序靠回泊位。趟与趟之间停在码头边，不会冻在
 * 水中间；运行时长刚好一趟，所以一轮结束时三台都已靠泊。
 */
export function jetSkiRidePose(
  elapsedSeconds: number,
  params: JetSkiRideParams,
  ski: number,
): JetSkiPose {
  const cycle = params.cycleSeconds
  const lapIndex = Math.floor(elapsedSeconds / cycle)
  const t = elapsedSeconds - lapIndex * cycle
  const lap = jetSkiLapSet(params, lapIndex)[ski]!
  const at = lapPosition(params, lap, ski, t)
  const bob = Math.sin(elapsedSeconds * 3.1 + ski * 2.3) * 0.03
  if (!at.moving) {
    // 靠泊：艇头朝码头；出发前最后一小段原地掉头朝外海。
    const start = JET_SKI_HOLD_SECONDS + ski * JET_SKI_STAGGER_SECONDS
    const turn = smoothstep(start - JET_SKI_PIVOT_SECONDS, start, t)
    return {
      x: at.point.x,
      y: params.restY + bob * 0.4,
      z: at.point.z,
      headingRadians: Math.PI + Math.PI * turn,
      bankRadians: 0,
    }
  }
  const { heading, curvature } = headingAndCurvature(lap.point, at.u)
  return {
    x: at.point.x,
    y: params.restY + bob,
    z: at.point.z,
    headingRadians: heading,
    bankRadians: 0.4 * Math.tanh(-curvature * params.halfWidth * 1.3) * Math.min(1, at.speed),
  }
}
