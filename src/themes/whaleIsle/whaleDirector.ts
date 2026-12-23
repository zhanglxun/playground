import * as THREE from 'three'
import { seedUnit } from '../shared/proceduralMath'
import type { WhalePose } from './whaleShape'

/**
 * 鲸的"演出"：从苏醒起的秒数 → 这一刻的全部动作。
 *
 * 纯函数、单一数据源：鲸身、眼睛、喷水、海面尾流、水花都读同一份 {@link WhaleActing}，
 * 所以"尾巴拍下去"和"水花溅起来"不可能错拍；截图可以停在任意一秒。
 */
export interface WhaleActing extends WhalePose {
  /** 0 = 沉睡（看着就是一座岛），1 = 完全醒来。 */
  awake: number
  /** 头抬出水面的程度 0..1：头两侧的水线跟着它收窄。 */
  raised: number
  /** 眼睑张开 0..1。 */
  eye: number
  /** 航速 0..1。 */
  speed: number
  /** 从苏醒起累计航程（世界单位），海面与路过的礁石按它滚动。 */
  travel: number
  /** 距上一次喷水的秒数；没喷过为负。 */
  spoutAge: number
  /** 距上一次尾鳍拍水的秒数；没拍过为负。 */
  slapAge: number
  /** 飞天：海面落下去的程度 0..1。岛永远不动，是海在往下沉。 */
  lift: number
  /** 海面此刻的世界高度（= -{@link SEA_DROP} × lift）。 */
  level: number
  /** 距上一次整头鲸出水 / 落水的秒数；没有为负。 */
  breachAge: number
}

/** 演出之外的即时因素：玩家点了它、乐园好不好、东西摆得匀不匀。时刻都是世界时间。 */
export interface WhaleCues {
  /** 被点了喷水孔。 */
  spoutAt?: number | null
  /** 被点了眼睛。 */
  winkAt?: number | null
  /** 被摸了月牙石。 */
  nudgeAt?: number | null
  /** 船头重（+1）还是船尾重（-1）。 */
  lean?: number
  /** 心情好：两次喷水之间多喷一次。 */
  joyful?: boolean
  /** 飞天从哪一刻开始。 */
  flyAt?: number | null
}

/** 飞天的节拍（秒）：甩尾蓄力 → 海面落下 → 飞一整夜 → 海面升回来接住它。 */
export const FLIGHT = { leap: 8, lift: 9, aloft: 33, sink: 286, touch: 305, end: 316 } as const
/** 飞到最高时海面离岛多远（世界单位）。 */
export const SEA_DROP = 150
/** 飞天开场的镜头：退到能装下整头鲸和它脚下的云。 */
export const FLIGHT_VIEW = { target: [4, 0, 10], zoom: 1 } as const

export function flightLift(sinceFly: number): number {
  if (!(sinceFly > FLIGHT.lift) || sinceFly >= FLIGHT.touch) return 0
  const up = ease(sinceFly, FLIGHT.lift, FLIGHT.aloft)
  // 落下来是越来越快、最后砸进水里，不是轻轻放下。
  const down = Math.max(0, (sinceFly - FLIGHT.sink) / (FLIGHT.touch - FLIGHT.sink))
  return up * (1 - Math.pow(down, 1.9))
}
export const isFlying = (sinceFly: number): boolean => sinceFly >= 0 && sinceFly < FLIGHT.end

/** 各个节拍（秒）。海面先抖、眼睛先睁，岛才动——惊奇要一层一层给。 */
export const BEATS = {
  eyeOpen: 1.2,
  headRise: 2.6,
  headTop: 6.4,
  firstSpout: 6.6,
  tailRise: 8.4,
  tailTop: 12.2,
  tailFall: 13.6,
  tailSlap: 15,
  sail: 16,
  cruise: 23,
} as const
/**
 * 醒来之后的节奏（秒；游戏里一天 600 秒）。惊喜要省着用：平时压低头赶路，把画面让给岛；
 * 约一分钟喷一次水、间隔不固定；一天抬两次头；一天只举一次尾。
 */
export const SPOUT_EVERY = 60
export const PEEK_EVERY = 280
export const TAIL_EVERY = 600
/** 抬头看一眼持续多久。 */
export const PEEK_LASTS = 15
export const HEAD_UP = 0.4
/** 赶路时的低头：只露出一道背和喷水孔。 */
export const HEAD_LOW = 0.015
export const CRUISE_SPEED = 9

/** 沉睡时头尾都垂在水下：露出来的只有岛。 */
export const SLEEP_HEAD = -0.56
export const SLEEP_TAIL = -0.24
export const SLEEP_DIP = 4.5

const ease = (t: number, a: number, b: number) => THREE.MathUtils.smootherstep(t, a, b)

/** 举尾 → 停顿 → 拍下：`t` 从开始举尾算起，返回 0..1。 */
function tailShow(t: number): number {
  const rise = BEATS.tailTop - BEATS.tailRise,
    hold = BEATS.tailFall - BEATS.tailRise,
    slap = BEATS.tailSlap - BEATS.tailRise
  if (t <= 0 || t >= slap + 2.5) return 0
  if (t < hold) return ease(t, 0, rise)
  // 拍下是加速的：前半段慢、最后一下快；之后有一点回弹。
  if (t < slap) return 1 - Math.pow((t - hold) / (slap - hold), 2.4) * 1.12
  return -0.12 * (1 - ease(t, slap, slap + 2.5))
}

/** 眨眼：每隔几秒合一下。 */
function blink(t: number): number {
  const phase = t % 6.7
  return 1 - Math.max(0, 1 - Math.abs(phase - 5.9) / 0.16)
}

/** 头抬多高：苏醒演出全程抬着，启航后慢慢压低，之后隔一阵抬起来看一眼。 */
function headRaise(t: number): number {
  const first = 1 - ease(t, BEATS.cruise + 1, BEATS.cruise + 10)
  const p = (t - BEATS.cruise) % PEEK_EVERY,
    from = PEEK_EVERY - PEEK_LASTS
  const peek =
    t > BEATS.cruise ? ease(p, from, from + 4.5) * (1 - ease(p, PEEK_EVERY - 5, PEEK_EVERY)) : 0
  return Math.max(first, peek)
}

/** 距上一次喷水多久。间隔带一点随机，不像定时器。 */
function sinceSpout(t: number): number {
  const at = (k: number) =>
    BEATS.firstSpout + k * SPOUT_EVERY + (k > 0 ? (seedUnit(k * 7.3) - 0.5) * 26 : 0)
  if (t < at(0)) return -1
  let k = Math.floor((t - BEATS.firstSpout) / SPOUT_EVERY) + 1
  while (k > 0 && at(k) > t) k--
  return t - at(k)
}

/** 若干个"距今多少秒"里最近的一次；都没发生过返回 -1。 */
const latest = (...ages: number[]): number => {
  const past = ages.filter((age) => age >= 0)
  return past.length ? Math.min(...past) : -1
}

export function whaleActing(sinceWake: number, time = 0, cues: WhaleCues = {}): WhaleActing {
  const base = routine(sinceWake, time)
  const since = (at: number | null | undefined) =>
    at === null || at === undefined ? -1 : time - at
  const nudge = since(cues.nudgeAt)
  // 摸了月牙石：整条脊背一颤；睡着时隔一会儿从喷水孔吐一口气。
  if (nudge >= 0 && nudge < 4) base.tail += 0.05 * Math.sin(nudge * 7) * Math.exp(-nudge)
  if (!base.awake) {
    if (nudge > 1.2 && nudge < 7) base.spoutAge = nudge - 1.2
    return base
  }
  const joy = cues.joyful && sinceWake > BEATS.cruise ? sinceSpout(sinceWake - 31) : -1
  base.spoutAge = latest(base.spoutAge, joy, since(cues.spoutAt))
  const wink = since(cues.winkAt)
  // 被点了眼睛：先瞪大一瞬，再慢慢眨两下。
  if (wink >= 0 && wink < 1.8) base.eye *= Math.pow(Math.cos(wink * Math.PI * 1.11), 2)
  // 东西堆在一头，那一头就沉一点。岛不倾斜，只是头尾的姿态。
  const lean = THREE.MathUtils.clamp(cues.lean ?? 0, -1, 1)
  base.head -= 0.035 * lean * base.awake
  base.tail += 0.03 * lean * base.speed

  const fly = since(cues.flyAt)
  if (!isFlying(fly)) return base
  const lift = flightLift(fly)
  base.lift = lift
  base.level = -SEA_DROP * lift
  base.breachAge = latest(fly - FLIGHT.leap, fly - FLIGHT.touch)
  // 起跳前举尾重重一拍；胸鳍张开当翅膀，慢慢扇。
  const show = tailShow((fly - 0.6) * 0.92) * (1 - ease(lift, 0, 0.3))
  const air = ease(lift, 0.05, 0.5)
  const stroke = Math.sin(fly * 0.82)
  base.head = base.head * (1 - air) + (0.1 + 0.05 * Math.sin(fly * 0.82 + 0.8)) * air
  base.tail = Math.max(base.tail * (1 - air), 1.1 * show) + 0.1 * Math.sin(fly * 0.82 - 1) * air
  base.fluke = base.fluke * (1 - air) + 0.24 * Math.sin(fly * 0.82 - 2) * air
  base.flap = base.flap * (1 - air) + (0.1 + 0.26 * stroke) * air
  base.raised = Math.max(base.raised * (1 - air), air)
  base.slapAge = latest(base.slapAge, fly - 7.8, fly - FLIGHT.touch)
  return base
}

function routine(sinceWake: number, time: number): WhaleActing {
  // 沉睡时的呼吸：头尾各起伏半个单位，盯着看才会起疑。
  const breath = Math.sin(time * 0.55)
  if (!(sinceWake > 0))
    return {
      head: SLEEP_HEAD + 0.008 * breath,
      tail: SLEEP_TAIL,
      fluke: 0.03 * breath,
      flap: 0.02 * breath,
      dip: SLEEP_DIP,
      awake: 0,
      raised: 0,
      eye: 0,
      speed: 0,
      travel: 0,
      spoutAge: -1,
      slapAge: -1,
      lift: 0,
      level: 0,
      breachAge: -1,
    }
  const t = sinceWake
  const awake = ease(t, BEATS.eyeOpen, BEATS.headTop)
  const rise = ease(t, BEATS.headRise, BEATS.headTop)
  const loosen = ease(t, BEATS.headRise, BEATS.tailRise + 1)
  const speed = ease(t, BEATS.sail, BEATS.cruise)
  // 速度是 smootherstep，航程取它的解析积分，避免逐帧累加造成的不可复现。
  const span = BEATS.cruise - BEATS.sail
  const u = THREE.MathUtils.clamp((t - BEATS.sail) / span, 0, 1)
  const travel =
    CRUISE_SPEED *
    (span * (Math.pow(u, 6) - 3 * Math.pow(u, 5) + 2.5 * Math.pow(u, 4)) +
      Math.max(0, t - BEATS.cruise))

  const cycle = t - BEATS.tailRise
  const index = Math.max(0, Math.floor(cycle / TAIL_EVERY))
  const show = tailShow(cycle - index * TAIL_EVERY)
  const slapIn = BEATS.tailSlap - BEATS.tailRise
  const slapAge =
    cycle - index * TAIL_EVERY >= slapIn
      ? cycle - index * TAIL_EVERY - slapIn
      : index > 0
        ? cycle - (index - 1) * TAIL_EVERY - slapIn
        : -1

  const raised = headRaise(t)
  const swim = Math.sin(t * 0.95) * speed * (1 - Math.min(1, Math.abs(show)))
  const nod = Math.sin(t * 0.95 + 0.9) * 0.022 * speed
  return {
    head:
      SLEEP_HEAD * (1 - rise) +
      (HEAD_LOW + (HEAD_UP - HEAD_LOW) * raised) * rise +
      nod * (0.35 + 0.65 * raised) +
      0.008 * breath,
    tail:
      SLEEP_TAIL * (1 - loosen) +
      1.36 * show +
      swim * 0.06 -
      0.05 * speed * (1 - Math.min(1, Math.abs(show))),
    fluke: 0.3 * show + Math.sin(t * 0.95 - 1.1) * 0.13 * speed,
    flap: 0.1 * awake + Math.sin(t * 0.7) * 0.16 * (0.35 + 0.65 * speed) * awake,
    dip: SLEEP_DIP * (1 - rise),
    awake,
    raised: raised * rise,
    eye: ease(t, BEATS.eyeOpen, BEATS.eyeOpen + 1.7) * blink(t),
    speed,
    travel,
    spoutAge: sinceSpout(t),
    slapAge,
    lift: 0,
    level: 0,
    breachAge: -1,
  }
}

/**
 * 苏醒时的镜头：平时框着渔村，水面开始发抖时缓缓拉远，头出水、尾举起之前正好装下整头鲸。
 * 返回拉远的程度 0..1；之后镜头交还给玩家。
 */
export const WAKE_VIEW = { target: [4, 0, 26], zoom: 1.06 } as const
export const wakePullBack = (sinceWake: number): number =>
  ease(sinceWake, BEATS.eyeOpen - 0.6, BEATS.headTop + 1.2)

/** 世界上挂的控制器：游戏（第二关）和预览页都通过它叫醒鲸。 */
export interface WhaleController {
  /** 在世界时间 `time` 叫醒；已经醒着则忽略。 */
  wake(time: number): void
  sleep(): void
  acting(): Readonly<WhaleActing>
  /** 点它的喷水孔 / 眼睛。 */
  spout(): void
  wink(): void
  /** 摸了摸月牙石：睡着时在水下吐一口气，醒着时抖抖背。 */
  nudge(): void
  /** 从世界时间 `time` 起飞；`null` 立刻结束。 */
  fly(time: number | null): void
  /** 露出来几片滩地；`instant` 用于读档。 */
  grow(stage: number, instant?: boolean): void
  setRoute(route: WhaleRoute): void
  setMood(mood: { joyful: boolean; lean: number }): void
  /** 今天会路过的旧乐园。 */
  setMemory(themeId: string | null): void
  /** 旧乐园此刻的世界 x；不在画面里为 `null`。 */
  memoryX(): number | null
}

/** 航线：0 = 还没选过。 */
export const ROUTES = ['none', 'warm', 'fog', 'star', 'bloom'] as const
export type WhaleRoute = (typeof ROUTES)[number]

const KEY = 'whaleController'
export function attachWhaleController(root: THREE.Object3D, controller: WhaleController): void {
  root.userData[KEY] = controller
}
export function getWhaleController(root: THREE.Object3D): WhaleController | undefined {
  return root.userData[KEY] as WhaleController | undefined
}
