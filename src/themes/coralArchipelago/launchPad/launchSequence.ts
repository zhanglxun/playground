import { CAPSULE_RANGE, type LaunchSite } from './launchSite'
import { LAUNCH_SCALE } from './launchSite'
import { MOUNT_TOP } from './launchGeometry'

/** 装填的最后几秒，新火箭在发射座上「立起来」。 */
export const ERECT_SECONDS = 5

/**
 * 海上发射台的发射流程（规划 1.16.0 R2、R3）：纯逻辑，不碰 three.js，测试直接用。
 *
 * 待命 → 倒计时（警报、警示圈、T-20 → T-3）→ 点火（T-3 → T-0：推力爬升、箭体抖、地面烟雾）→ 升空
 * （先严格垂直、先慢后快，几秒后才慢慢倾斜、飞出画面）→ 中途放下回收舱（带伞，落在下游海面，用抓钩捞）→ 装填（新火箭从甲板下升起来）→ 待命。
 * 间隔几分钟一次；发射台没开放就整个不动。
 */

export const LAUNCH_TUNING = {
  /** 发射台开放后第一次发射前等多久，之后每次间隔（秒）。 */
  firstDelay: [90, 120] as const,
  interval: [360, 480] as const,
  /**
   * 倒计时总长 = 警报响到**离开发射座**（T-0）的秒数；最后 `ignitionSeconds` 秒是点火（T-3 点火，
   * 发动机推力爬升、箭体抖，T-0 松开夹具离座）。所以「倒计时」阶段本身 = 两者之差。
   */
  countdownSeconds: 20,
  ignitionSeconds: 3,
  /** 点火前多少秒开始低频隆隆渐强（声音，T-7）。 */
  rumbleLead: 4,
  /** 离座那一刻的加速度（单位 / 秒²）和加速度每秒再涨多少：先慢慢挪离发射座，越飞越快。 */
  liftAcceleration: 0.9,
  liftJerk: 0.25,
  /** 离座后先严格垂直爬升几秒（越过服务塔），再用几秒慢慢倾斜到 `maxTilt`（重力转弯）。 */
  verticalSeconds: 5,
  pitchSeconds: 9,
  ascentSeconds: 16,
  /** 起飞后第几秒放回收舱、它带伞下降几秒、从多高放下。 */
  capsuleAfter: 8,
  capsuleSeconds: 9,
  capsuleHeight: 55,
  /** 火箭飞出视野后装填新火箭的秒数。 */
  reloadSeconds: 25,
  /** 升空时倾斜的最大角度（弧度，朝下游）。 */
  maxTilt: 0.42,
} as const

export type LaunchTuning = {
  [K in keyof typeof LAUNCH_TUNING]: (typeof LAUNCH_TUNING)[K] extends readonly [number, number]
    ? readonly [number, number]
    : number
}

export type LaunchPhase = 'idle' | 'countdown' | 'ignition' | 'ascent' | 'reload'

/**
 * 发射台此刻的只读快照（规划 1.16.0 §4.4）：`secondsToLaunch` 是距离离座（T-0）的秒数——待命时是
 * 下一次发射的预估，装填时含装填剩余 + 下一次等待，倒计时 / 点火时是 T-几（小数），升空时为 0，
 * 没开放为 null；`countdown` 是倒计时 / 点火阶段的 T-几（向上取整），别的阶段为 null。
 * 界面经 `FishingSession.launchStatus()` 读到的是它换算成的 `boatFishing.LaunchStatus`。
 */
export interface LaunchPadStatus {
  phase: LaunchPhase
  unlocked: boolean
  secondsToLaunch: number | null
  countdown: number | null
}

/**
 * - `warn`：倒计时开始（T-20，警报）。
 * - `tick`：报秒——整十秒（T-10、T-20 以外的 10 的倍数）和最后十秒每一秒；`left` 是 T-几。
 * - `rumble`：点火前 `rumbleLead` 秒，低频隆隆开始渐强。
 * - `ignite`：点火（T-3）；`liftoff`：离座（T-0）。
 */
export type LaunchEvent =
  | { type: 'warn' }
  | { type: 'tick'; left: number }
  | { type: 'rumble' }
  | { type: 'ignite' }
  | { type: 'liftoff' }
  | { type: 'capsule'; from: { x: number; y: number; z: number }; land: { x: number; z: number } }

export interface LaunchContext {
  /** 发射台开放了吗（没开放：不画、不动）。 */
  unlocked: boolean
  /** 这一点是不是能落回收舱的开阔水面。 */
  water: (x: number, z: number) => boolean
}

/** 升空轨迹上的一点（离座后第几秒）：竖直升高、往下游的水平距离、倾角（弧度）、走过的路程。 */
export interface FlightPoint {
  rise: number
  down: number
  tilt: number
  length: number
}

/** 轨迹表的时间步长（秒）。 */
const FLIGHT_STEP = 0.05
/** 轨迹表算到离座后多少秒（烟迹在装填阶段还要用到升空末段的路线）。 */
const FLIGHT_SPAN = 30

/**
 * 重力转弯的升空轨迹（预先算成一张表）：沿箭体方向的速度 v = a·t + ½·j·t²（先慢后快）；
 * 前 `verticalSeconds` 秒倾角严格为 0（垂直离开发射座、越过服务塔），之后在 `pitchSeconds` 秒里
 * 用平滑曲线慢慢倾到 `maxTilt`。位置按「速度 × 箭体方向」积分，所以箭头永远对着前进方向，不会出现
 * 「歪着身子竖直往上飞」。
 */
function buildFlight(t: LaunchTuning) {
  const n = Math.ceil(FLIGHT_SPAN / FLIGHT_STEP) + 1
  const rise = new Float32Array(n),
    down = new Float32Array(n),
    tilt = new Float32Array(n),
    length = new Float32Array(n)
  const angle = (s: number) => {
    if (s <= t.verticalSeconds) return 0
    const k = Math.min(1, (s - t.verticalSeconds) / Math.max(0.01, t.pitchSeconds))
    return t.maxTilt * k * k * (3 - 2 * k)
  }
  const speed = (s: number) => t.liftAcceleration * s + 0.5 * t.liftJerk * s * s
  for (let i = 1; i < n; i++) {
    // 中点法：这一步的平均速度、平均倾角。
    const mid = (i - 0.5) * FLIGHT_STEP
    const v = speed(mid) * FLIGHT_STEP
    const a = angle(mid)
    rise[i] = rise[i - 1]! + Math.cos(a) * v
    down[i] = down[i - 1]! + Math.sin(a) * v
    length[i] = length[i - 1]! + v
    tilt[i] = angle(i * FLIGHT_STEP)
  }
  return { rise, down, tilt, length }
}

export class LaunchPad {
  phase: LaunchPhase = 'idle'
  /** 当前阶段过了几秒。 */
  seconds = 0
  /** 发射台开放了吗（上一次 `update` 时）：没开放不画、不动。 */
  visible = false
  /** 下游方向（弧度，x = sin, z = cos）：升空时往这边倾斜，回收舱落在这边。 */
  downrange = 0
  private wait: number
  private capsuleSent = false
  private readonly t: LaunchTuning
  /** 升空轨迹表（离座后每 `FLIGHT_STEP` 秒一格）：竖直高度、水平往下游走了多远、倾角、走过的路程。 */
  private readonly flight: { rise: Float32Array; down: Float32Array; tilt: Float32Array; length: Float32Array }

  constructor(
    readonly site: LaunchSite,
    private readonly random: () => number,
    tuning: LaunchTuning = LAUNCH_TUNING,
  ) {
    this.t = tuning
    this.wait = this.between(tuning.firstDelay)
    this.flight = buildFlight(tuning)
  }

  private between(range: readonly [number, number]): number {
    return range[0] + (range[1] - range[0]) * this.random()
  }

  /** 离座后第 `seconds` 秒火箭（底部中心）在哪：竖直升高、往下游的水平距离、倾角、走过的路程。 */
  flightAt(seconds: number): FlightPoint {
    const f = this.flight
    const last = f.rise.length - 1
    const at = Math.max(0, Math.min(last, seconds / FLIGHT_STEP))
    const i = Math.min(last - 1, Math.floor(at))
    const k = at - i
    const mix = (array: Float32Array) => array[i]! + (array[i + 1]! - array[i]!) * k
    return { rise: mix(f.rise), down: mix(f.down), tilt: mix(f.tilt), length: mix(f.length) }
  }

  /** 走过 `length` 路程是离座后第几秒（烟迹按路程均匀地留点用）；还没走到返回 null。 */
  timeAtLength(length: number): number {
    const f = this.flight.length
    let lo = 0,
      hi = f.length - 1
    if (length >= f[hi]!) return hi * FLIGHT_STEP
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (f[mid]! < length) lo = mid
      else hi = mid
    }
    const span = f[hi]! - f[lo]!
    return (lo + (span > 0 ? (length - f[lo]!) / span : 0)) * FLIGHT_STEP
  }

  /** 离座以后过了几秒（升空、装填阶段）；还没离座为 null。烟迹、尾焰用。 */
  get sinceLiftoff(): number | null {
    if (this.phase === 'ascent') return this.seconds
    if (this.phase === 'reload') return this.t.ascentSeconds + this.seconds
    return null
  }

  /** 点火以后过了几秒（点火、升空、装填阶段）；地面烟雾、冲击波环用。 */
  get sinceIgnition(): number | null {
    if (this.phase === 'ignition') return this.seconds
    const lifted = this.sinceLiftoff
    return lifted === null ? null : this.t.ignitionSeconds + lifted
  }

  /** 火箭此刻比发射座高多少（世界单位）。点火时还在座上（0）。 */
  get rocketRise(): number {
    return this.phase === 'ascent' ? this.flightAt(this.seconds).rise : 0
  }

  /** 火箭此刻往下游水平走了多远（世界单位）：前 `verticalSeconds` 秒严格为 0。 */
  get rocketDownrange(): number {
    return this.phase === 'ascent' ? this.flightAt(this.seconds).down : 0
  }

  /** 火箭画不画：升空飞远了就不画；装填的最后 `ERECT_SECONDS` 秒新火箭从发射座上「立起来」。 */
  get rocketVisible(): boolean {
    if (!this.visible) return false
    if (this.phase === 'ascent') return this.rocketRise < 150
    if (this.phase === 'reload') return this.seconds > this.t.reloadSeconds - ERECT_SECONDS
    return true
  }

  /** 新火箭立起来的进度 0..1（只在装填的最后几秒有意义，其余时候是 1）；画面里按它拉长箭体。 */
  get rocketGrow(): number {
    if (this.phase !== 'reload') return 1
    const k = Math.max(0, Math.min(1, (this.seconds - (this.t.reloadSeconds - ERECT_SECONDS)) / ERECT_SECONDS))
    return Math.max(0.04, k * k * (3 - 2 * k))
  }

  /** 倾斜角（朝下游）：离座后 `verticalSeconds` 秒内严格为 0（垂直），之后慢慢倾斜。 */
  get tilt(): number {
    return this.phase === 'ascent' ? this.flightAt(this.seconds).tilt : 0
  }

  /** 发动机推力 0..1（尾焰长短、亮度）：点火瞬间一闪，随后爬升到满推力；升空满推力；其余为 0。 */
  get thrust(): number {
    if (this.phase === 'ignition') {
      const k = Math.min(1, this.seconds / this.t.ignitionSeconds)
      const flash = this.seconds < 0.25 ? 0.35 * (1 - this.seconds / 0.25) : 0
      return Math.min(1, 0.3 + 0.7 * k * k * (3 - 2 * k) + flash)
    }
    return this.phase === 'ascent' && this.rocketVisible ? 1 : 0
  }

  /** 箭体抖动的强度 0..1：点火后越来越抖，离座后两三秒内慢慢稳住。只抖位置，不歪箭体。 */
  get shake(): number {
    if (this.phase === 'ignition') return 0.35 + 0.65 * Math.min(1, this.seconds / this.t.ignitionSeconds)
    if (this.phase === 'ascent') return Math.max(0, 1 - this.seconds / 3) * 0.9 + 0.1 * Math.max(0, 1 - this.seconds / 6)
    return 0
  }

  /**
   * 距离离座（T-0）还有几秒：给界面（左下角倒计时卡片）和声音用。
   * - 没开放：null；待命：下一次发射的预估（等待 + 倒计时）；装填：装完 + 下一次等待 + 倒计时；
   * - 倒计时 / 点火：T-几（含小数）；升空：0。
   */
  get secondsToLaunch(): number | null {
    if (!this.visible) return null
    const t = this.t
    switch (this.phase) {
      case 'idle':
        return Math.max(0, this.wait) + t.countdownSeconds
      case 'countdown':
        return Math.max(0, t.countdownSeconds - this.seconds)
      case 'ignition':
        return Math.max(0, t.ignitionSeconds - this.seconds)
      case 'ascent':
        return 0
      case 'reload':
        return Math.max(0, t.reloadSeconds - this.seconds) + Math.max(0, this.wait) + t.countdownSeconds
    }
  }

  /** T-几（向上取整，给界面和声音用）；不在倒计时 / 点火时返回 null。 */
  get countdown(): number | null {
    if (this.phase !== 'countdown' && this.phase !== 'ignition') return null
    return Math.ceil(this.secondsToLaunch ?? 0)
  }

  /** 只读的状态快照：左下角的倒计时卡片读它（经 `FishingSession.launchStatus()`）。 */
  get status(): LaunchPadStatus {
    return {
      phase: this.phase,
      unlocked: this.visible,
      secondsToLaunch: this.secondsToLaunch,
      countdown: this.countdown,
    }
  }

  /** 发射台上火箭底部在世界里的高度（甲板上的发射座顶面）。 */
  get mountY(): number {
    return MOUNT_TOP * LAUNCH_SCALE
  }

  update(dt: number, context: LaunchContext): LaunchEvent[] {
    const events: LaunchEvent[] = []
    this.visible = context.unlocked
    if (!context.unlocked || !(dt > 0)) return events
    const t = this.t
    const before = this.secondsToLaunch
    const counting = this.phase === 'countdown' || this.phase === 'ignition'
    this.seconds += dt
    switch (this.phase) {
      case 'idle':
        this.wait -= dt
        this.seconds = 0
        if (this.wait <= 0) {
          this.phase = 'countdown'
          // 多走的那一点时间算进下一阶段（各阶段首尾相接，剩余秒数不跳）。
          this.seconds = -this.wait
          this.downrange = this.random() * Math.PI * 2
          events.push({ type: 'warn' })
        }
        break
      case 'countdown':
        if (this.seconds >= t.countdownSeconds - t.ignitionSeconds) {
          this.phase = 'ignition'
          this.seconds -= t.countdownSeconds - t.ignitionSeconds
          events.push({ type: 'ignite' })
        }
        break
      case 'ignition':
        if (this.seconds >= t.ignitionSeconds) {
          this.phase = 'ascent'
          this.seconds -= t.ignitionSeconds
          this.capsuleSent = false
          events.push({ type: 'liftoff' })
        }
        break
      case 'ascent': {
        if (!this.capsuleSent && this.seconds >= t.capsuleAfter) {
          this.capsuleSent = true
          const drop = this.chooseCapsule(context)
          if (drop) events.push({ type: 'capsule', ...drop })
        }
        if (this.seconds >= t.ascentSeconds) {
          this.phase = 'reload'
          this.seconds -= t.ascentSeconds
          // 下一次等多久现在就定好：装填期间界面也能给出「距离下一次发射」。
          this.wait = this.between(t.interval)
        }
        break
      }
      case 'reload':
        if (this.seconds >= t.reloadSeconds) {
          this.phase = 'idle'
          this.wait -= this.seconds - t.reloadSeconds
          this.seconds = 0
        }
        break
    }
    // 报秒（整十秒、最后十秒每秒）和点火前的隆隆：按 T-几跨过了哪些整数算，一帧跨过几个都不漏。
    const after = this.secondsToLaunch
    if ((counting || this.phase === 'countdown' || this.phase === 'ignition') && before !== null && after !== null) {
      const rumbleAt = t.ignitionSeconds + t.rumbleLead
      if (before > rumbleAt && after <= rumbleAt && rumbleAt < t.countdownSeconds) events.push({ type: 'rumble' })
      for (let n = Math.min(t.countdownSeconds - 1, Math.ceil(before) - 1); n >= Math.max(1, Math.ceil(after)); n--)
        if (n <= 10 || n % 10 === 0) events.push({ type: 'tick', left: n })
    }
    return events
  }

  /** 回收舱的起点和落点：落在下游方向的开阔海面（那一边是陆地就换方向试）。 */
  private chooseCapsule(context: LaunchContext) {
    for (let attempt = 0; attempt < 12; attempt++) {
      const angle = this.downrange + attempt * 0.52 * (attempt % 2 ? 1 : -1)
      const range = CAPSULE_RANGE[0] + (CAPSULE_RANGE[1] - CAPSULE_RANGE[0]) * this.random()
      const x = this.site.x + Math.sin(angle) * range,
        z = this.site.z + Math.cos(angle) * range
      if (!context.water(x, z)) continue
      return {
        from: {
          x: this.site.x + Math.sin(angle) * 8,
          y: this.t.capsuleHeight,
          z: this.site.z + Math.cos(angle) * 8,
        },
        land: { x, z },
      }
    }
    return null
  }
}
