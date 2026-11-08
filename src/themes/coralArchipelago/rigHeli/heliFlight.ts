/**
 * 钻井平台直升机的飞行逻辑（规划 1.16.0 H2）：纯逻辑，不碰 three.js，测试直接用。
 *
 * 飞行用「一段一段的腿」描述：每条腿要么停着（旋翼起转 / 收转 / 悬停投放），要么从一点飞到另一点，
 * 腿两头各有一个速度，速度在腿里**线性变化**（恒定加速度），相邻两条腿的接缝速度相同。腿的时长
 * 由「距离 ÷ 平均速度」算出来——所以航线放大，飞行时间就跟着变长，不会越飞越快，也不会每个接缝都
 * 停死（和 `rendering/facilities/flightTiming.ts` 同一个思路，见记忆里的"飞行设施的定时陷阱"）。
 */

export interface Vec3 {
  x: number
  y: number
  z: number
}

export type HeliPhase = 'parked' | 'spinup' | 'climb' | 'cruise' | 'hover' | 'descend' | 'spindown'

export const HELI_TUNING = {
  /** 平台开放后第一次起飞前等多久（秒），之后每次间隔的区间。 */
  firstFlightDelay: [40, 60] as const,
  flightInterval: [240, 360] as const,
  /** 旋翼从 0 转到满速、从满速停下来的秒数。 */
  spinUpSeconds: 3,
  spinDownSeconds: 3,
  /** 巡航高度比停机坪台面高多少（约在钻塔腰部，飞在甲板上建筑之上）。 */
  cruiseClimb: 8,
  /** 速度（单位 / 秒）：巡航、爬升到顶、投放前后的慢速、着陆前的速度。 */
  cruiseSpeed: 5,
  climbSpeed: 2.2,
  hoverApproachSpeed: 0.5,
  touchdownSpeed: 0.3,
  /** 观光圈绕平台飞的半径。 */
  lapRadius: 22,
  lapPoints: 16,
  /** 空投：悬停多久，包裹在悬停的中间放下。 */
  hoverSeconds: 2,
  /** 投放点：离小艇多远（小艇离平台近时）、离平台多远（小艇远时）。 */
  dropNearBoat: [12, 20] as const,
  dropNearRig: [26, 38] as const,
  /** 小艇离平台比这近，就把包裹投在小艇旁边。 */
  boatNearRig: 90,
  /** 最大转向速度（弧度 / 秒）和最大侧倾。 */
  turnRate: 1.3,
  maxBank: 0.28,
  /** 一架直升机同一时间最多一个空投箱在水里。 */
} as const

/** 调参表的类型（字面量放宽成 number，测试里可以改成很短的间隔）。 */
export type HeliTuning = {
  [K in keyof typeof HELI_TUNING]: (typeof HELI_TUNING)[K] extends readonly [number, number]
    ? readonly [number, number]
    : number
}

export type FlightKind = 'lap' | 'drop'

interface HoldLeg {
  kind: 'hold'
  seconds: number
  /** 这条腿开始 / 结束时旋翼的转速（0 = 停，1 = 满速）。 */
  rotor: readonly [number, number]
  phase: HeliPhase
  /** 在这条腿的几分之几放下包裹（只有悬停那条腿有）。 */
  drop?: number
}

interface MoveLeg {
  kind: 'move'
  from: Vec3
  to: Vec3
  v0: number
  v1: number
  seconds: number
  phase: HeliPhase
}

type Leg = HoldLeg | MoveLeg

export interface FlightPlan {
  kind: FlightKind
  legs: readonly Leg[]
  seconds: number
  /** 投放点（只有空投）：包裹从悬停处放下，落到海面这一点附近。 */
  drop: Vec3 | null
}

const distance = (a: Vec3, b: Vec3) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)

/** 飞过去：时长 = 距离 ÷ 平均速度（线性变速）。 */
function move(from: Vec3, to: Vec3, v0: number, v1: number, phase: HeliPhase): MoveLeg {
  const length = distance(from, to)
  const average = Math.max(0.05, (v0 + v1) / 2)
  return { kind: 'move', from, to, v0, v1, seconds: length / average, phase }
}

export interface PlanInput {
  /** 停机坪台面上的停放位置（机身原点的位置，已经加上起落架的高度）。 */
  pad: Vec3
  /** 平台中心（水平）。 */
  rig: { x: number; z: number }
  kind: FlightKind
  /** 空投的投放点（水平）；`lap` 不用。 */
  dropAt?: { x: number; z: number } | null
}

export function buildFlightPlan(input: PlanInput, t: HeliTuning = HELI_TUNING): FlightPlan {
  const { pad, rig } = input
  const cruiseY = pad.y + t.cruiseClimb
  const above: Vec3 = { x: pad.x, y: cruiseY, z: pad.z }
  const legs: Leg[] = [
    { kind: 'hold', seconds: t.spinUpSeconds, rotor: [0, 1], phase: 'spinup' },
    move(pad, above, 0.1, t.climbSpeed, 'climb'),
  ]
  let drop: Vec3 | null = null
  if (input.kind === 'drop' && input.dropAt) {
    const target: Vec3 = { x: input.dropAt.x, y: cruiseY, z: input.dropAt.z }
    legs.push(move(above, target, t.climbSpeed, t.hoverApproachSpeed, 'cruise'))
    legs.push({ kind: 'hold', seconds: t.hoverSeconds, rotor: [1, 1], phase: 'hover', drop: 0.5 })
    legs.push(move(target, above, t.hoverApproachSpeed, t.climbSpeed, 'cruise'))
    drop = target
  } else {
    // 观光圈：从停机坪上空出发，绕平台一圈再回来（圈上各点离平台中心 lapRadius）。
    const points: Vec3[] = []
    const startAngle = Math.atan2(pad.z - rig.z, pad.x - rig.x)
    for (let i = 0; i <= t.lapPoints; i++) {
      const a = startAngle + (i / t.lapPoints) * Math.PI * 2
      points.push({
        x: rig.x + Math.cos(a) * t.lapRadius,
        y: cruiseY + Math.sin((i / t.lapPoints) * Math.PI) * 1.5,
        z: rig.z + Math.sin(a) * t.lapRadius,
      })
    }
    legs.push(move(above, points[0]!, t.climbSpeed, t.cruiseSpeed, 'cruise'))
    for (let i = 1; i < points.length; i++) legs.push(move(points[i - 1]!, points[i]!, t.cruiseSpeed, t.cruiseSpeed, 'cruise'))
    legs.push(move(points[points.length - 1]!, above, t.cruiseSpeed, t.climbSpeed, 'cruise'))
  }
  // 降落：垂直往下，越接近台面越慢（整个飞行里最慢的一段）；然后收转。
  legs.push(move(above, pad, 1.6, t.touchdownSpeed, 'descend'))
  legs.push({ kind: 'hold', seconds: t.spinDownSeconds, rotor: [1, 0], phase: 'spindown' })
  return { kind: input.kind, legs, seconds: legs.reduce((sum, leg) => sum + leg.seconds, 0), drop }
}

export interface HeliState {
  position: Vec3
  heading: number
  bank: number
  /** 旋翼转速 0..1。 */
  rotor: number
  phase: HeliPhase
}

/** 计划里第 `elapsed` 秒时的位置和旋翼转速（航向、侧倾由 `RigHelicopter` 按速度方向平滑出来）。 */
export function sampleFlightPlan(plan: FlightPlan, elapsed: number): { position: Vec3; rotor: number; phase: HeliPhase; dropNow: boolean } {
  let left = Math.max(0, Math.min(plan.seconds, elapsed))
  let last: Leg = plan.legs[0]!
  for (const leg of plan.legs) {
    last = leg
    if (left <= leg.seconds) break
    left -= leg.seconds
  }
  const leg = last
  const t = leg.seconds > 0 ? Math.min(1, left / leg.seconds) : 1
  if (leg.kind === 'hold') {
    const smooth = t * t * (3 - 2 * t)
    const index = plan.legs.indexOf(leg)
    const before = index > 0 ? (plan.legs[index - 1] as MoveLeg).to : (plan.legs[1] as MoveLeg).from
    return {
      position: { ...before },
      rotor: leg.rotor[0] + (leg.rotor[1] - leg.rotor[0]) * smooth,
      phase: leg.phase,
      dropNow: leg.drop !== undefined && t >= leg.drop,
    }
  }
  // 线性变速：走过的比例 = (v0·t + ½a·t²) / 总长，a = (v1 - v0) / 总时长。
  const length = distance(leg.from, leg.to)
  const travelled = leg.seconds > 0 ? (leg.v0 * left + (0.5 * (leg.v1 - leg.v0) * left * left) / leg.seconds) / (length || 1) : 1
  const k = Math.max(0, Math.min(1, travelled))
  return {
    position: {
      x: leg.from.x + (leg.to.x - leg.from.x) * k,
      y: leg.from.y + (leg.to.y - leg.from.y) * k,
      z: leg.from.z + (leg.to.z - leg.from.z) * k,
    },
    rotor: 1,
    phase: leg.phase,
    dropNow: false,
  }
}

export interface HeliContext {
  /** 钻井平台开放了吗（没开放：不画、不飞、计时暂停）。 */
  open: boolean
  /** 小艇的位置（没有就 null）。 */
  boat: { x: number; z: number } | null
  /** 水里已经有一个没捞走的空投箱了：这一趟只飞观光圈。 */
  crateAfloat: boolean
  /** 这一点是不是能放包裹的开阔水面。 */
  water: (x: number, z: number) => boolean
}

export interface HeliEvent {
  type: 'drop'
  /** 放下包裹时直升机的位置。 */
  from: Vec3
  /** 包裹落到海面的位置（水平）。 */
  land: { x: number; z: number }
}

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

export interface HeliOptions {
  pad: Vec3
  rig: { x: number; z: number }
  /** 平台中心附近禁止投放的半径（平台和停机坪底下的水面）。 */
  rigClear: number
  /** 停放时机头朝向。 */
  parkedHeading?: number
  random: () => number
  tuning?: HeliTuning
}

export class RigHelicopter {
  readonly state: HeliState
  private plan: FlightPlan | null = null
  private elapsed = 0
  private wait: number
  private flights = 0
  private dropped = false
  private readonly options: HeliOptions
  private readonly t: HeliTuning
  private lastPosition: Vec3

  constructor(options: HeliOptions) {
    this.options = options
    this.t = options.tuning ?? HELI_TUNING
    this.state = {
      position: { ...options.pad },
      heading: options.parkedHeading ?? 0,
      bank: 0,
      rotor: 0,
      phase: 'parked',
    }
    this.lastPosition = { ...options.pad }
    this.wait = this.between(this.t.firstFlightDelay)
  }

  private between(range: readonly [number, number]): number {
    return range[0] + (range[1] - range[0]) * this.options.random()
  }

  /** 看得见：停着、起降、飞行都算；平台没开放就不画。 */
  visible = false

  get flying(): boolean {
    return this.plan !== null
  }

  update(dt: number, context: HeliContext): HeliEvent[] {
    const events: HeliEvent[] = []
    this.visible = context.open
    if (!context.open || !(dt > 0)) return events
    if (!this.plan) {
      this.wait -= dt
      if (this.wait <= 0) this.takeOff(context)
      return events
    }
    this.elapsed += dt
    const sample = sampleFlightPlan(this.plan, this.elapsed)
    const dx = sample.position.x - this.lastPosition.x,
      dz = sample.position.z - this.lastPosition.z
    const horizontal = Math.hypot(dx, dz) / dt
    // 航向：水平在动就慢慢转向飞行方向；垂直起降时保持不动。
    if (horizontal > 0.4) {
      const wanted = Math.atan2(dx, dz)
      const diff = wrap(wanted - this.state.heading)
      const step = Math.max(-this.t.turnRate * dt, Math.min(this.t.turnRate * dt, diff))
      this.state.heading = wrap(this.state.heading + step)
      this.state.bank += ((-Math.max(-1, Math.min(1, diff)) * this.t.maxBank) - this.state.bank) * Math.min(1, dt * 2)
    } else {
      this.state.bank += (0 - this.state.bank) * Math.min(1, dt * 3)
    }
    this.lastPosition = sample.position
    this.state.position = sample.position
    this.state.rotor = sample.rotor
    this.state.phase = sample.phase
    if (sample.dropNow && !this.dropped && this.plan.drop) {
      this.dropped = true
      events.push({
        type: 'drop',
        from: { ...sample.position },
        land: { x: this.plan.drop.x, z: this.plan.drop.z },
      })
    }
    if (this.elapsed >= this.plan.seconds) {
      this.plan = null
      this.state.position = { ...this.options.pad }
      this.lastPosition = { ...this.options.pad }
      this.state.rotor = 0
      this.state.bank = 0
      this.state.phase = 'parked'
      this.wait = this.between(this.t.flightInterval)
    }
    return events
  }

  private takeOff(context: HeliContext): void {
    this.flights += 1
    // 单数趟飞观光圈，双数趟尝试空投（水里还有没捞走的就继续观光）。
    const wantDrop = this.flights % 2 === 0 && !context.crateAfloat
    const dropAt = wantDrop ? this.chooseDrop(context) : null
    this.plan = buildFlightPlan({
      pad: this.options.pad,
      rig: this.options.rig,
      kind: dropAt ? 'drop' : 'lap',
      dropAt,
    })
    this.elapsed = 0
    this.dropped = false
  }

  /** 投放点：小艇在平台附近就投在小艇旁边，否则投在平台附近的开阔海面。 */
  chooseDrop(context: Pick<HeliContext, 'boat' | 'water'>): { x: number; z: number } | null {
    const { rig, rigClear } = this.options
    const nearBoat = context.boat && Math.hypot(context.boat.x - rig.x, context.boat.z - rig.z) < this.t.boatNearRig
    for (let attempt = 0; attempt < 16; attempt++) {
      const angle = this.options.random() * Math.PI * 2
      const around = nearBoat ? context.boat! : rig
      const radius = this.between(nearBoat ? this.t.dropNearBoat : this.t.dropNearRig)
      const x = around.x + Math.cos(angle) * radius,
        z = around.z + Math.sin(angle) * radius
      if (Math.hypot(x - rig.x, z - rig.z) < rigClear) continue
      if (context.water(x, z)) return { x, z }
    }
    return null
  }
}
