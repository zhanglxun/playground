import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { LowPolyModelContext, Vec3 } from '../../shared/lowPolyModelContext'
import type { FishLook } from '../../shared/boatFishing'
import type { FishBehavior } from './fishingRules'
import { createCatchFish } from './fishModels'

/**
 * 船上的钓鱼人（对标参考视频 探索9）：宽檐草帽系深棕帽带、棕发、白衬衫、蓝背带裤、
 * 棕靴，坐在小艇后排长凳上，双手握竿。
 *
 * 低面做法与珊瑚秘湾一致（方块、八边柱、低细分球），配色取珊瑚秘湾的木色、深棕与
 * 白墙米色。整个人拆成四个刚体——腿、上身、双臂、钓竿——每个刚体的零件合成一张带
 * 顶点色的网格，四次绘制。动作全部是数据（规划 §9 第 7 条：人物动作用数据描述）：
 *
 * - `ANGLER_POSES`：每个动作的目标姿势；
 * - `ANGLER_TIMELINES`：需要节奏的动作（钓上鱼那一拽、举鱼庆祝）按秒排的关键姿势，
 *   单调三次插值连起来（不过冲、拍点之间不急停），再叠一层左右展示/小弹跳的摆动。
 *
 * 脸上的表情（笑开嘴、眯眼、眨眼）、帽子颠起、歪头、帽带飘动是上身网格的
 * 形变目标（morph target）：烘在同一张网格里，不多一次绘制。
 */

/** 一个姿势：几个关节角（弧度）、几个表情量和两个开关。 */
export interface AnglerPose {
  /** 上身前倾（+）/ 后仰（-）。 */
  lean: number
  /** 上身左右扭（+ 向左舷）。 */
  twist: number
  /** 双臂抬放：0 = 双手在胸前，+ 往下放，- 往上举。 */
  arms: number
  /** 双臂左右歪（举着鱼左右倾给人看）。 */
  roll: number
  /** 钓竿：0 = 竖直，+ 往前倒向水面，- 往后扛过肩。 */
  rod: number
  /** 摇轮幅度（收线）。 */
  crank: number
  /** 竿梢抖动幅度（鱼在咬、在挣扎）。 */
  shake: number
  /** 人在凳子上颠起的高度（米，负 = 往下沉一下）。 */
  hop: number
  /** 笑：0 = 平常的微笑，1 = 张嘴大笑、眯眼。 */
  joy: number
  /** 草帽颠离头顶：0～1。 */
  hat: number
  /** 歪头：±1 ≈ ±0.2 弧度。 */
  tilt: number
  /** 手里那条鱼扑腾的幅度。 */
  flap: number
  rodVisible: boolean
  holdingFish: boolean
}

const pose = (values: Partial<AnglerPose>): AnglerPose => ({
  lean: 0.05,
  twist: 0,
  arms: 0.1,
  roll: 0,
  rod: 0.9,
  crank: 0,
  shake: 0,
  hop: 0,
  joy: 0,
  hat: 0,
  tilt: 0,
  flap: 0,
  rodVisible: true,
  holdingFish: false,
  ...values,
})

export const ANGLER_POSES = {
  /** 开船：钓竿收着，双手放在膝上。 */
  rest: pose({ arms: 0.55, rod: 0, rodVisible: false }),
  /** 停在钓点上：竿子斜斜拿着。 */
  ready: pose({ arms: 0.2, rod: 0.65 }),
  /** 力度条拉满时的蓄力：竿扛过肩、上身后仰。蓄力姿势按力度在 ready 与它之间插值。 */
  windup: pose({ lean: -0.18, arms: -0.65, rod: -0.75 }),
  /** 甩出去的那一下。 */
  cast: pose({ lean: 0.22, arms: 0.15, rod: 1.3 }),
  wait: pose({}),
  nibble: pose({ shake: 0.07 }),
  /** 真咬钩：竿梢被拽下去。 */
  bite: pose({ lean: 0.16, arms: 0.25, rod: 1.2, shake: 0.12 }),
  reel: pose({ lean: -0.05, arms: -0.05, rod: 0.45, crank: 1 }),
  /** 鱼在冲：人被往前拽，竿梢乱抖。 */
  run: pose({ lean: 0.2, arms: 0.05, rod: 0.8, crank: 0.35, shake: 0.14 }),
  /** 顶住了：后仰、扭向反方向（扭向由 `anglerPose` 按方向补上）。 */
  counter: pose({ lean: -0.22, arms: -0.15, rod: 0.35, crank: 0.7, shake: 0.05 }),
  /** 鱼出水那一拽：猛地往后仰、竿子扛起来（节奏见 `ANGLER_TIMELINES.heave`）。 */
  heave: pose({ lean: -0.3, arms: -0.4, rod: -0.4, shake: 0.05, joy: 0.6 }),
  /** 钓到了：双手把鱼举过头顶（节奏见 `ANGLER_TIMELINES.hold`）。 */
  hold: pose({
    lean: -0.34,
    arms: -1.22,
    rod: 0,
    joy: 1,
    flap: 0.6,
    rodVisible: false,
    holdingFish: true,
  }),
  /** 大鱼举不过头：双臂兜在胸前把鱼抱住（节奏见 `ANGLER_TIMELINES.hug`）。 */
  hug: pose({
    lean: -0.1,
    arms: 0.1,
    rod: 0,
    joy: 1,
    flap: 0.5,
    rodVisible: false,
    holdingFish: true,
  }),
  wave: pose({ lean: -0.05, arms: -1.3, joy: 1, rodVisible: false, holdingFish: false }),
  /** 没钓到：竿垂下来，人有点泄气。 */
  slump: pose({ lean: 0.24, arms: 0.4, rod: 0.25 }),
} satisfies Record<string, AnglerPose>

/** 钓鱼画面告诉钓鱼人此刻在干什么。 */
export type AnglerCue =
  | {
      kind:
        | 'rest'
        | 'ready'
        | 'cast'
        | 'wait'
        | 'nibble'
        | 'bite'
        | 'reel'
        | 'heave'
        | 'hold'
        | 'hug'
        | 'wave'
        | 'slump'
    }
  | { kind: 'windup'; power: number }
  /** 鱼往 `run`（画面左 -1 / 右 1）冲；`countering` 时人扭向反方向顶住。 */
  | { kind: 'run'; run: -1 | 1; countering: boolean; behavior?: FishBehavior }
  /** 章鱼扒住了：人被钉在原地，竿梢绷直不乱抖，等着松手。 */
  | { kind: 'clamp' }

const NUMERIC = [
  'lean',
  'twist',
  'arms',
  'roll',
  'rod',
  'crank',
  'shake',
  'hop',
  'joy',
  'hat',
  'tilt',
  'flap',
] as const
type Numeric = (typeof NUMERIC)[number]

/**
 * 按性格给「鱼在冲」的姿势加一层味道（只改幅度，默认鱼不走这里）：
 * 长冲的蝠鲼拽得缓而深、沉重的大青鲨整个人压下去、急转的金枪鱼让人左右抖得更快。
 * 数值是加在基础姿势上的增量 / 倍率。
 */
const RUN_POSE_STYLE: Record<
  FishBehavior,
  { lean: number; twist: number; shake: number; rod: number } | undefined
> = {
  default: undefined,
  glider: { lean: 0.06, twist: 0.7, shake: 0.5, rod: 0.05 },
  clinger: { lean: 0.04, twist: 1, shake: 0.6, rod: 0 },
  darter: { lean: 0, twist: 1.6, shake: 1.5, rod: 0 },
  heavy: { lean: 0.14, twist: 0.6, shake: 0.5, rod: 0.15 },
}

/** 动作 → 目标姿势（纯函数，可单测）。 */
export function anglerPose(cue: AnglerCue): AnglerPose {
  switch (cue.kind) {
    case 'windup': {
      const t = THREE.MathUtils.clamp(cue.power, 0, 1)
      const out = { ...ANGLER_POSES.ready }
      for (const key of NUMERIC)
        out[key] = THREE.MathUtils.lerp(ANGLER_POSES.ready[key], ANGLER_POSES.windup[key], t)
      return out
    }
    case 'run': {
      const base = cue.countering
        ? // 画面左右和船上左右不是一回事，这里只要「扭向反方向」读得出来就行。
          { ...ANGLER_POSES.counter, twist: cue.run * 0.35 }
        : { ...ANGLER_POSES.run, twist: -cue.run * 0.15 }
      const style = cue.behavior ? RUN_POSE_STYLE[cue.behavior] : undefined
      if (!style) return base
      return {
        ...base,
        lean: base.lean + (cue.countering ? -style.lean : style.lean),
        twist: base.twist * style.twist,
        shake: base.shake * style.shake,
        rod: base.rod + style.rod,
      }
    }
    case 'clamp':
      return { ...ANGLER_POSES.run, lean: 0.3, arms: 0.1, rod: 0.95, crank: 0, shake: 0.02 }
    default:
      return ANGLER_POSES[cue.kind]
  }
}

/**
 * 一个拍点：`at` 秒时姿势到哪儿。没写的关节沿用上一个拍点（第一个拍点沿用动作的
 * 基础姿势）。`sway` / `bounce` 是左右展示与小弹跳的包络（0～1）。
 */
export interface AnglerBeat {
  at: number
  pose?: Partial<Record<Numeric, number>>
  sway?: number
  bounce?: number
}

export interface AnglerTimeline {
  beats: readonly AnglerBeat[]
  /** 左右展示一个来回的秒数，以及包络为 1 时各关节摆多少。 */
  swing: { period: number; twist: number; roll: number; tilt: number; hop: number; hat: number }
}

/**
 * 钓上鱼的节奏（秒，从动作开始算；`CATCH_PRESENTATION`：鱼飞 0.7 秒，之后举 4.5 秒）：
 *
 * - heave 0～0.7：一拽——0.2 秒猛后仰把竿扛起来，鱼出水；随后上身回正、双手迎到胸前接鱼。
 * - hold 0～0.3：鱼落进手里，往胸前一抱、人往下一沉、歪头看鱼；
 * - hold 0.3～0.75：双手把鱼举过头顶，人跟着颠起来，草帽被颠离头顶；
 * - hold 1.05～3.3：左右展示——上身左右扭、鱼左右倾、头反向歪，每摆到一侧颠一下；
 * - hold 3.3～4.5：摆动收住，鱼仍在帽顶上方、稍放低一点，笑着停住。
 *
 * 大鱼（`hug`）不举过头：接住后往胸前一抱、人往后一靠颠一下，再抱着左右展示。
 */
export const ANGLER_TIMELINES: Partial<Record<AnglerCue['kind'], AnglerTimeline>> = {
  heave: {
    beats: [
      { at: 0, pose: { lean: -0.05, arms: -0.05, rod: 0.45, joy: 0, shake: 0.02 } },
      {
        at: 0.2,
        pose: { lean: -0.46, arms: -0.6, rod: -0.55, joy: 0.45, hop: 0.012, shake: 0.06 },
      },
      { at: 0.45, pose: { lean: -0.32, arms: -0.45, rod: -0.4, joy: 0.8, hop: 0, hat: 0.35 } },
      { at: 0.7, pose: { lean: -0.15, arms: -0.2, rod: -0.2, joy: 0.85, hat: 0, shake: 0 } },
    ],
    swing: { period: 1, twist: 0, roll: 0, tilt: 0, hop: 0, hat: 0 },
  },
  hold: {
    beats: [
      { at: 0, pose: { lean: -0.15, arms: -0.2, joy: 0.85, hop: -0.012, flap: 1.3 } },
      { at: 0.3, pose: { lean: -0.04, arms: 0.02, joy: 1, hop: -0.022, tilt: 0.3, flap: 1.2 } },
      { at: 0.75, pose: { lean: -0.34, arms: -1.22, hop: 0.035, hat: 1, tilt: 0, flap: 1 } },
      { at: 1.05, pose: { hop: 0, hat: 0.1 } },
      { at: 1.5, sway: 1, bounce: 1, pose: { hat: 0, flap: 0.55 } },
      { at: 3.3, sway: 1, bounce: 0.7 },
      { at: 3.9, sway: 0.25, bounce: 0, pose: { arms: -1.12, lean: -0.24, flap: 0.4 } },
      { at: 4.5, sway: 0, pose: { arms: -1.06, lean: -0.2, joy: 0.85, flap: 0.35 } },
    ],
    swing: { period: 1.6, twist: 0.24, roll: 0.14, tilt: 0.9, hop: 0.026, hat: 0.5 },
  },
  hug: {
    beats: [
      { at: 0, pose: { lean: -0.15, arms: -0.2, joy: 0.85, hop: -0.012, flap: 1.3 } },
      { at: 0.3, pose: { lean: 0.04, arms: 0.14, joy: 1, hop: -0.024, tilt: 0.3, flap: 1.2 } },
      { at: 0.75, pose: { lean: -0.16, arms: 0.08, hop: 0.02, hat: 0.5, tilt: 0, flap: 1 } },
      { at: 1.05, pose: { hop: 0, hat: 0.05 } },
      { at: 1.5, sway: 1, bounce: 1, pose: { hat: 0, flap: 0.55 } },
      { at: 3.3, sway: 1, bounce: 0.6 },
      { at: 3.9, sway: 0.25, bounce: 0, pose: { lean: -0.12, flap: 0.4 } },
      { at: 4.5, sway: 0, pose: { lean: -0.1, joy: 0.85, flap: 0.35 } },
    ],
    swing: { period: 1.8, twist: 0.2, roll: 0.06, tilt: 0.7, hop: 0.015, hat: 0.25 },
  },
}

const TIMELINE_CHANNELS = [...NUMERIC, 'sway', 'bounce'] as const
type TimelineChannel = (typeof TIMELINE_CHANNELS)[number]

interface ResolvedTimeline {
  times: number[]
  /** 每个通道：各拍点的值和斜率（单调三次 Hermite）。 */
  curves: Record<TimelineChannel, { values: number[]; slopes: number[] }>
  swing: AnglerTimeline['swing']
}

/** Fritsch–Carlson：拍点处的斜率保证曲线不越过相邻拍点（不过冲），首尾斜率 0（缓起缓停）。 */
function monotoneSlopes(times: readonly number[], values: readonly number[]): number[] {
  const n = times.length
  const slopes = new Array<number>(n).fill(0)
  for (let k = 1; k < n - 1; k++) {
    const h0 = times[k]! - times[k - 1]!,
      h1 = times[k + 1]! - times[k]!
    const d0 = (values[k]! - values[k - 1]!) / h0,
      d1 = (values[k + 1]! - values[k]!) / h1
    if (d0 * d1 <= 0) continue
    const w0 = 2 * h1 + h0,
      w1 = h1 + 2 * h0
    slopes[k] = (w0 + w1) / (w0 / d0 + w1 / d1)
  }
  return slopes
}

const resolved = new Map<AnglerCue['kind'], ResolvedTimeline>()
function resolveTimeline(kind: AnglerCue['kind']): ResolvedTimeline | undefined {
  const cached = resolved.get(kind)
  if (cached) return cached
  const timeline = ANGLER_TIMELINES[kind]
  if (!timeline || kind === 'windup' || kind === 'run' || kind === 'clamp') return undefined
  const base = ANGLER_POSES[kind]
  const times = timeline.beats.map((beat) => beat.at)
  const curves = {} as ResolvedTimeline['curves']
  for (const channel of TIMELINE_CHANNELS) {
    let value = channel === 'sway' || channel === 'bounce' ? 0 : base[channel]
    const values = timeline.beats.map((beat) => {
      const next = channel === 'sway' || channel === 'bounce' ? beat[channel] : beat.pose?.[channel]
      if (next !== undefined) value = next
      return value
    })
    curves[channel] = { values, slopes: monotoneSlopes(times, values) }
  }
  const out = { times, curves, swing: timeline.swing }
  resolved.set(kind, out)
  return out
}

function sampleCurve(
  times: readonly number[],
  curve: ResolvedTimeline['curves'][TimelineChannel],
  u: number,
) {
  const { values, slopes } = curve
  const last = times.length - 1
  if (u <= times[0]!) return values[0]!
  if (u >= times[last]!) return values[last]!
  let i = 0
  while (u >= times[i + 1]!) i++
  const h = times[i + 1]! - times[i]!
  const s = (u - times[i]!) / h,
    s2 = s * s,
    s3 = s2 * s
  return (
    (2 * s3 - 3 * s2 + 1) * values[i]! +
    (s3 - 2 * s2 + s) * h * slopes[i]! +
    (-2 * s3 + 3 * s2) * values[i + 1]! +
    (s3 - s2) * h * slopes[i + 1]!
  )
}

/**
 * 动作开始 `elapsed` 秒时的目标姿势（纯函数，可单测）：有时间线的动作按拍点插值、
 * 叠左右展示与小弹跳；其余动作就是 `anglerPose`。传 `out` 时写进去、不分配。
 */
export function anglerPoseAt(cue: AnglerCue, elapsed: number, out?: AnglerPose): AnglerPose {
  const base = anglerPose(cue)
  const target = out ?? { ...base }
  if (out) Object.assign(out, base)
  const timeline = resolveTimeline(cue.kind)
  if (!timeline) return target
  const { times, curves, swing } = timeline
  for (const key of NUMERIC) target[key] = sampleCurve(times, curves[key], elapsed)
  const sway = sampleCurve(times, curves.sway, elapsed)
  const bounce = sampleCurve(times, curves.bounce, elapsed)
  if (sway || bounce) {
    const phase = (elapsed / swing.period) * Math.PI * 2
    // 上身先到、鱼跟着倾、头最后反向歪：错开一点相位，动作不像一块铁板。
    target.twist += sway * swing.twist * Math.sin(phase)
    target.roll += sway * swing.roll * Math.sin(phase - 0.45)
    target.tilt -= sway * swing.tilt * Math.sin(phase - 0.9)
    // 每摆到一侧颠一下；帽子比人晚半拍才落回头顶。
    target.hop += bounce * swing.hop * Math.abs(Math.sin(phase))
    target.hat += bounce * swing.hat * Math.abs(Math.sin(phase - 0.5)) ** 3
  }
  return target
}

const STRAW = 0xead39a,
  STRAW_SHADE = 0xd9bd7e,
  HAT_BAND = 0x7a4a2b,
  FLOWER = 0xef7a6a,
  FLOWER_HEART = 0xf6d36b,
  LEAF = 0x6fa65a,
  HAIR = 0x6b4128,
  SKIN = 0xf2c7a0,
  SKIN_SHADE = 0xe2ad86,
  BLUSH = 0xf09c8c,
  MOUTH = 0x8c3a32,
  TONGUE = 0xe2766c,
  SHIRT = 0xf3eee2,
  SHIRT_FOLD = 0xe2dac8,
  OVERALLS = 0x4a78b8,
  OVERALLS_DARK = 0x3d669f,
  OVERALLS_CUFF = 0x7499cc,
  BRASS = 0xd8b45c,
  BOOTS = 0x6e4a2e,
  SOLE = 0x3d2b1f,
  ROD = 0xd4a866,
  GRIP = 0x7a4a2b,
  REEL = 0x435558,
  EYES = 0x2a2320,
  EYE_GLINT = 0xffffff,
  DROP = 0xe4f5ff,
  /** 抓钩（规划 1.15.0 第二轮）：麻绳、铁爪。 */
  ROPE = 0x9a7244,
  HOOK_METAL = 0x8f9aa5,
  HOOK_DARK = 0x4a525a

/** 长凳顶面在船体局部坐标里的位置（`coveAssets.ts` `buildBoat` 后排长凳 y 0.29 + 0.07）。 */
const SEAT: Vec3 = [0, 0.36, -0.62]
/** 竿子从握把底到竿梢的长度。 */
const ROD_LENGTH = 2.1
/** 双手（钓竿枢轴）在双臂组里的位置。 */
const HANDS: Vec3 = [0, -0.08, 0.42]

/** 手里那条鱼（没托起时）的中心在双臂组里的位置：双手稍上、稍前。 */
const HELD: Vec3 = [0, HANDS[1] + 0.06, HANDS[2] + 0.1]
/** 抱鱼时鱼背最高到下巴（上身局部 y）；鱼肚最低到小腿前（再往下就扎进船底）。 */
const CHIN = 0.4
const LAP = -0.26
/** 举鱼时手指扣进鱼肚的深度：鱼肚压在手上，不是悬在手上方。 */
const FINGER_DEPTH = 0.02

/** 上身网格的形变目标，顺序即 `morphTargetInfluences` 的下标。 */
const MORPHS = ['joy', 'blink', 'hat', 'tilt', 'ribbon'] as const
type MorphName = (typeof MORPHS)[number]
const MORPH = Object.fromEntries(MORPHS.map((name, i) => [name, i])) as Record<MorphName, number>

/** 零件的另一种摆法：[位置, 缩放?, 旋转?]，缺省沿用原摆法。 */
type Placement = readonly [Vec3, Vec3?, Vec3?]
/** 零件随形变目标怎么动：`alt` 换一种摆法（表情）；`tags` 跟着该形变的整体变换走（歪头、帽子）。 */
interface Rig {
  tags?: readonly MorphName[]
  alt?: Partial<Record<MorphName, Placement>>
}
type Part = readonly [THREE.BufferGeometry, number, Vec3, Vec3?, Vec3?, Rig?]
interface Morph {
  name: MorphName
  matrix?: THREE.Matrix4
}

/** 绕 `pivot` 转 `rotation` 再平移 `shift`。 */
function pivotMatrix(pivot: Vec3, rotation: Vec3, shift: Vec3 = [0, 0, 0]) {
  const p = new THREE.Vector3(...pivot)
  return new THREE.Matrix4()
    .makeTranslation(p.x + shift[0], p.y + shift[1], p.z + shift[2])
    .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)))
    .multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z))
}

function placed(template: THREE.BufferGeometry, position: Vec3, scale: Vec3, rotation?: Vec3) {
  const geometry = template.index ? template.toNonIndexed() : template.clone()
  geometry.deleteAttribute('uv')
  geometry.applyMatrix4(
    new THREE.Matrix4().compose(
      new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rotation ?? [0, 0, 0]))),
      new THREE.Vector3(...scale),
    ),
  )
  return geometry
}

/** 把一组零件烘成一张顶点色网格：同一刚体的零件只占一次绘制；`morphs` 烘成形变目标。 */
function bake(
  ctx: LowPolyModelContext,
  parts: readonly Part[],
  material: THREE.Material,
  morphs: readonly Morph[] = [],
) {
  const geometries = parts.map(([template, color, position, scale = [1, 1, 1], rotation, rig]) => {
    const geometry = placed(template, position, scale, rotation)
    const tint = new THREE.Color(color)
    const count = geometry.attributes.position!.count
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < colors.length; i += 3) colors.set([tint.r, tint.g, tint.b], i)
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    if (morphs.length) {
      geometry.morphTargetsRelative = true
      geometry.morphAttributes.position = morphs.map(({ name, matrix }) => {
        const delta = new Float32Array(count * 3)
        const alt = rig?.alt?.[name]
        const tagged = Boolean(matrix && rig?.tags?.includes(name))
        if (alt || tagged) {
          const moved = alt
            ? placed(template, alt[0], alt[1] ?? scale, alt[2] ?? rotation)
            : geometry.clone()
          if (tagged) moved.applyMatrix4(matrix!)
          const from = geometry.attributes.position!.array,
            to = moved.attributes.position!.array
          for (let i = 0; i < delta.length; i++) delta[i] = to[i]! - from[i]!
          moved.dispose()
        }
        return new THREE.Float32BufferAttribute(delta, 3)
      })
    }
    return geometry
  })
  const merged = ctx.geometry(mergeGeometries(geometries, false)!)
  // mergeGeometries 不把 morphTargetsRelative 带到合并结果上。漏了它，three 按「绝对
  // 形变」画：整张网格先乘 1 - Σ影响量再加增量——笑、帽子、帽带一叠加，上身连头带帽
  // 时大时小，举鱼时 Σ > 1 直接翻到脚底下。
  merged.morphTargetsRelative = morphs.length > 0
  geometries.forEach((geometry) => geometry.dispose())
  const mesh = new THREE.Mesh(merged, material)
  mesh.castShadow = true
  return mesh
}

/** 两点之间一截方条（手臂）：长轴是 y。 */
function segment(
  ctx: LowPolyModelContext,
  from: Vec3,
  to: Vec3,
  thickness: number,
  color: number,
): Part {
  const a = new THREE.Vector3(...from),
    b = new THREE.Vector3(...to)
  const direction = b.clone().sub(a)
  const rotation = new THREE.Euler().setFromQuaternion(
    new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      direction.clone().normalize(),
    ),
  )
  return [
    ctx.box,
    color,
    a.add(b).multiplyScalar(0.5).toArray() as unknown as Vec3,
    [thickness, direction.length(), thickness],
    [rotation.x, rotation.y, rotation.z],
  ]
}

const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]

/**
 * 草帽帽檐：一圈有厚度的车削截面，外缘往上卷一点；前后再翘、两侧略垂——
 * 不是一张平板圆片。平面法线（每面一色），低面质感。
 */
function brimGeometry() {
  const profile = [
    [0.13, 0.014],
    [0.25, 0.004],
    [0.33, 0.04],
    [0.316, 0.03],
    [0.24, -0.01],
    [0.13, -0.004],
    [0.13, 0.014],
  ].map(([r, y]) => new THREE.Vector2(r, y))
  const lathe = new THREE.LatheGeometry(profile, 12)
  const geometry = lathe.toNonIndexed()
  lathe.dispose()
  const p = geometry.attributes.position!
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      r = Math.hypot(x, z)
    const outer = THREE.MathUtils.clamp((r - 0.13) / 0.2, 0, 1)
    p.setY(i, p.getY(i) + 0.022 * ((z * z - x * x) / (r * r || 1)) * outer)
  }
  geometry.computeVertexNormals()
  return geometry
}

/** 举鱼时从鱼身上滴下来的水珠（细小圆点，不拖尾）。 */
const DROPS = 14
const DROP_RADIUS = 0.017
const DROP_LIFE = 0.6

/**
 * 手里拿的是什么（规划 1.15.0 第二轮）：钓竿；抓钩（一盘麻绳 + 四爪铁钩）；抓钩甩出去以后
 * 手里只剩那盘绳（铁钩在绳子那头，由货轮那张网格画）。
 */
export type AnglerTool = 'rod' | 'grapple' | 'coil'

export interface Angler {
  readonly root: THREE.Group
  /** 船体局部坐标里朝 `facing`（0 = 船头）转身，并朝 `cue` 的姿势平滑靠拢。 */
  update(
    t: number,
    dt: number,
    cue: AnglerCue,
    facing: number,
    fishLook?: FishLook,
    fishLength?: number,
    tool?: AnglerTool,
  ): void
  /** 竿梢的世界坐标。 */
  rodTip(target: THREE.Vector3): THREE.Vector3
  /** 双手的世界坐标（钓上来的鱼落到这里）。 */
  hands(target: THREE.Vector3): THREE.Vector3
}

export function createAngler(ctx: LowPolyModelContext, boat: THREE.Object3D): Angler {
  const material = ctx.material(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.87 }),
  )
  const root = new THREE.Group()
  root.name = 'Boat angler'
  root.position.set(...SEAT)
  boat.add(root)

  // 腿：坐着，大腿往前平伸，小腿垂到船底，靴尖朝前；裤脚卷一道浅色边，侧袋，靴底。
  const legs = bake(
    ctx,
    [
      [ctx.box, OVERALLS, [0, 0.06, 0], [0.34, 0.12, 0.26]],
      ...[-1, 1].flatMap((side): Part[] => [
        [ctx.box, OVERALLS, [side * 0.085, 0.07, 0.17], [0.12, 0.11, 0.3]],
        [ctx.box, OVERALLS_DARK, [side * 0.146, 0.075, 0.17], [0.006, 0.06, 0.1]],
        [ctx.box, OVERALLS, [side * 0.085, -0.06, 0.31], [0.11, 0.22, 0.11]],
        [ctx.box, OVERALLS_CUFF, [side * 0.085, -0.12, 0.31], [0.126, 0.036, 0.126]],
        [ctx.box, BOOTS, [side * 0.085, -0.17, 0.31], [0.112, 0.07, 0.112]],
        [ctx.box, BOOTS, [side * 0.085, -0.23, 0.35], [0.12, 0.08, 0.19]],
        [ctx.box, SOLE, [side * 0.085, -0.262, 0.355], [0.13, 0.022, 0.2]],
      ]),
    ],
    material,
  )
  root.add(legs)

  const torso = new THREE.Group()
  torso.position.set(0, 0.1, 0)
  root.add(torso)

  const head: Rig = { tags: ['tilt'] }
  const hat: Rig = { tags: ['tilt', 'hat'] }
  const ribbon: Rig = { tags: ['tilt', 'hat', 'ribbon'] }
  const face = (alt: Rig['alt']): Rig => ({ tags: ['tilt'], alt })
  const brim = brimGeometry()
  const torsoMesh = bake(
    ctx,
    [
      [ctx.box, SHIRT, [0, 0.17, 0], [0.32, 0.32, 0.22]],
      // 衬衫领子：两片斜搭在锁骨上。
      ...[-1, 1].map((side): Part => [
        ctx.box,
        SHIRT_FOLD,
        [side * 0.045, 0.33, 0.085],
        [0.075, 0.018, 0.06],
        [0.25, 0, -side * 0.35],
      ]),
      // 背带裤的胸片、胸袋、两条背带和背带扣。
      [ctx.box, OVERALLS, [0, 0.1, 0.112], [0.24, 0.19, 0.03]],
      [ctx.box, OVERALLS_DARK, [0, 0.115, 0.129], [0.11, 0.06, 0.006]],
      [ctx.box, OVERALLS, [-0.085, 0.25, 0.112], [0.05, 0.14, 0.03]],
      [ctx.box, OVERALLS, [0.085, 0.25, 0.112], [0.05, 0.14, 0.03]],
      [ctx.box, BRASS, [-0.085, 0.19, 0.13], [0.026, 0.026, 0.01]],
      [ctx.box, BRASS, [0.085, 0.19, 0.13], [0.026, 0.026, 0.01]],
      // 裤腰一圈深色，两侧胯骨各一颗铜扣。
      [ctx.box, OVERALLS_DARK, [0, 0.03, 0], [0.326, 0.035, 0.226]],
      [ctx.box, BRASS, [-0.164, 0.05, 0.04], [0.01, 0.024, 0.024]],
      [ctx.box, BRASS, [0.164, 0.05, 0.04], [0.01, 0.024, 0.024]],
      // 背后：腰上一截背带裤、两条背带交叉成 X——默认镜头多半看到的是背影。
      [ctx.box, OVERALLS, [0, 0.06, -0.112], [0.3, 0.11, 0.03]],
      [ctx.box, OVERALLS, [0, 0.21, -0.114], [0.05, 0.26, 0.03], [0, 0, 0.6]],
      [ctx.box, OVERALLS, [0, 0.21, -0.116], [0.05, 0.26, 0.03], [0, 0, -0.6]],

      // 头和脸：都跟着歪头走；表情（joy 大笑眯眼、blink 眨眼）换零件摆法。
      [ctx.round, SKIN, [0, 0.46, 0], [0.15, 0.15, 0.15], undefined, head],
      ...[-1, 1].flatMap((side): Part[] => [
        [
          ctx.box,
          EYES,
          [side * 0.05, 0.47, 0.142],
          [0.026, 0.038, 0.02],
          undefined,
          face({
            joy: [
              [side * 0.05, 0.474, 0.142],
              [0.032, 0.011, 0.02],
            ],
            blink: [
              [side * 0.05, 0.466, 0.142],
              [0.03, 0.006, 0.02],
            ],
          }),
        ],
        // 眼睛里一点高光；眯眼、闭眼时缩回去。
        [
          ctx.box,
          EYE_GLINT,
          [side * 0.05 + 0.006, 0.479, 0.153],
          [0.009, 0.011, 0.004],
          undefined,
          face({
            joy: [
              [side * 0.05 + 0.006, 0.474, 0.142],
              [0.001, 0.001, 0.001],
            ],
            blink: [
              [side * 0.05 + 0.006, 0.468, 0.142],
              [0.001, 0.001, 0.001],
            ],
          }),
        ],
        // 眉毛：内端略高，笑的时候扬起来。
        [
          ctx.box,
          HAIR,
          [side * 0.052, 0.515, 0.134],
          [0.04, 0.01, 0.012],
          [0, 0, -side * 0.15],
          face({ joy: [[side * 0.052, 0.524, 0.132], undefined, [0, 0, -side * 0.28]] }),
        ],
        // 腮红：贴着脸颊斜向外，笑起来鼓一点。
        [
          ctx.box,
          BLUSH,
          [side * 0.08, 0.425, 0.12],
          [0.032, 0.016, 0.006],
          [0, side * 0.55, 0],
          face({
            joy: [
              [side * 0.08, 0.43, 0.121],
              [0.038, 0.02, 0.006],
            ],
          }),
        ],
        // 嘴角上翘；大笑时翘得更高、拉得更开。
        [
          ctx.box,
          MOUTH,
          [side * 0.026, 0.41, 0.134],
          [0.016, 0.009, 0.01],
          [0, 0, side * 0.6],
          face({ joy: [[side * 0.031, 0.413, 0.134], undefined, [0, 0, side * 0.85]] }),
        ],
        [ctx.reefLobe, SKIN, [side * 0.148, 0.452, 0.024], [0.026, 0.04, 0.028], undefined, head],
        // 鬓角：比原来小一点、靠后，让出耳朵。
        [ctx.round, HAIR, [side * 0.125, 0.43, -0.035], [0.04, 0.065, 0.055], undefined, head],
      ]),
      [ctx.reefLobe, SKIN_SHADE, [0, 0.443, 0.148], [0.024, 0.02, 0.022], undefined, head],
      // 嘴：平时一道窄缝，大笑时张开、露出一点舌头。
      [
        ctx.box,
        MOUTH,
        [0, 0.405, 0.139],
        [0.042, 0.011, 0.012],
        undefined,
        face({
          joy: [
            [0, 0.399, 0.14],
            [0.05, 0.034, 0.012],
          ],
        }),
      ],
      [
        ctx.box,
        TONGUE,
        [0, 0.398, 0.126],
        [0.02, 0.004, 0.004],
        undefined,
        face({
          joy: [
            [0, 0.39, 0.143],
            [0.03, 0.012, 0.008],
          ],
        }),
      ],
      // 棕发从帽檐下露出来：后脑一团、两鬓、额前一撮刘海。
      [ctx.round, HAIR, [0, 0.45, -0.045], [0.155, 0.125, 0.135], undefined, head],
      [ctx.box, HAIR, [0.02, 0.54, 0.115], [0.11, 0.03, 0.04], [0.35, 0, 0.12], head],
      // 宽檐草帽：帽檐比肩还宽、外缘上卷、前后翘；帽带后面拖两条飘带，侧面别一朵小花。
      [brim, STRAW, [0, 0.555, 0], undefined, undefined, hat],
      [ctx.cylinder, HAT_BAND, [0, 0.6, 0], [0.155, 0.045, 0.155], undefined, hat],
      [ctx.cylinder, STRAW, [0, 0.66, 0], [0.145, 0.09, 0.145], undefined, hat],
      [ctx.cylinder, STRAW_SHADE, [0, 0.703, 0], [0.105, 0.012, 0.105], undefined, hat],
      ...[-1, 1].flatMap((side): Part[] => [
        [
          ctx.box,
          HAT_BAND,
          [side * 0.032, 0.6, -0.245],
          [0.034, 0.008, 0.2],
          [0.22, -side * 0.22, 0],
          ribbon,
        ],
        [
          ctx.box,
          HAT_BAND,
          [side * 0.056, 0.588, -0.352],
          [0.034, 0.07, 0.008],
          [0.15, -side * 0.22, side * 0.12],
          ribbon,
        ],
      ]),
      [ctx.reefLobe, FLOWER, [0.118, 0.605, 0.085], [0.032, 0.032, 0.018], [0, 0.95, 0], hat],
      [ctx.box, FLOWER_HEART, [0.131, 0.605, 0.094], [0.012, 0.012, 0.012], [0, 0.95, 0], hat],
      [ctx.box, LEAF, [0.15, 0.594, 0.05], [0.012, 0.016, 0.045], [0.4, 0.95, 0], hat],
    ],
    material,
    [
      { name: 'joy' },
      { name: 'blink' },
      // 帽子颠起来：往上跳、帽檐往后仰一点。
      { name: 'hat', matrix: pivotMatrix([0, 0.6, 0], [-0.16, 0, 0.06], [0, 0.055, 0]) },
      // 歪头：绕脖子转。
      { name: 'tilt', matrix: pivotMatrix([0, 0.32, 0], [0, 0, 0.2]) },
      // 帽带飘起来：绕帽带后结往后上方甩。
      { name: 'ribbon', matrix: pivotMatrix([0, 0.585, -0.15], [0.5, 0, 0]) },
    ],
  )
  brim.dispose()
  torso.add(torsoMesh)
  const expression = torsoMesh.morphTargetInfluences!

  const arms = new THREE.Group()
  arms.position.set(0, 0.3, 0)
  torso.add(arms)
  const elbows = [-1, 1].map((side) => [side * 0.19, -0.12, 0.1] as Vec3)
  const armMeshes = [-1, 1].map((side, i) => {
    const shoulder: Vec3 = [side * 0.19, 0.02, 0],
      elbow = elbows[i]!,
      hand: Vec3 = [side * 0.036, HANDS[1], HANDS[2]]
    const mesh = bake(
      ctx,
      [
        [ctx.reefLobe, SHIRT, [side * 0.185, 0.025, 0], [0.066, 0.062, 0.066]],
        segment(ctx, shoulder, lerp3(shoulder, elbow, 0.78), 0.1, SHIRT),
        // 袖子卷到肘上：一道更粗、颜色略深的翻边，下面露出前臂。
        segment(ctx, lerp3(shoulder, elbow, 0.68), lerp3(elbow, hand, 0.12), 0.116, SHIRT_FOLD),
        segment(ctx, elbow, lerp3(elbow, hand, 0.86), 0.074, SKIN),
        // 手：拳头包住握把（两拳在握把左右各半，握把从中间穿过），四指一排、拇指压在上面。
        [ctx.box, SKIN, hand, [0.058, 0.07, 0.068]],
        [
          ctx.box,
          SKIN_SHADE,
          [side * 0.036, HANDS[1] - 0.004, HANDS[2] + 0.036],
          [0.06, 0.058, 0.014],
        ],
        [
          ctx.box,
          SKIN,
          [side * 0.014, HANDS[1] + 0.034, HANDS[2] + 0.012],
          [0.03, 0.018, 0.042],
          [0, side * 0.3, 0],
        ],
      ],
      material,
    )
    arms.add(mesh)
    return mesh
  })

  // 钓竿：枢轴在双手，握把在手下，竿身朝 +y。
  const rod = new THREE.Group()
  rod.position.set(...HANDS)
  arms.add(rod)
  rod.add(
    bake(
      ctx,
      [
        segment(ctx, [0, -0.2, 0], [0, 0.12, 0], 0.05, GRIP),
        [ctx.box, REEL, [0, 0.02, -0.05], [0.06, 0.07, 0.07]],
        segment(ctx, [0, 0.12, 0], [0, ROD_LENGTH, 0], 0.028, ROD),
      ],
      material,
    ),
  )

  // 抓钩（规划 1.15.0 第二轮）：一盘麻绳挂在手上，下面吊着一只四爪铁钩；和钓竿二选一显示，
  // 同一种材质，所以换道具不多一次绘制。甩出去以后换成只有绳盘的那一块。
  const coilParts = (): Part[] => [
    [ctx.ring, ROPE, [0, 0.02, 0.04], [0.13, 0.13, 0.5], [Math.PI / 2, 0, 0]],
    [ctx.ring, ROPE, [0, -0.01, 0.06], [0.11, 0.11, 0.5], [Math.PI / 2, 0.3, 0]],
  ]
  const hookParts = (): Part[] => [
    segment(ctx, [0, -0.02, 0.1], [0, -0.2, 0.16], 0.02, ROPE),
    segment(ctx, [0, -0.2, 0.16], [0, -0.48, 0.16], 0.045, HOOK_METAL),
    [ctx.ring, HOOK_DARK, [0, -0.19, 0.16], [0.035, 0.035, 0.6], [0, 0, 0]],
    ...[0, 1, 2, 3].flatMap((k): Part[] => {
      const a = (k / 4) * Math.PI * 2 + 0.4
      const out = (r: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r]
      const [x1, z1] = out(0.13),
        [x2, z2] = out(0.17)
      return [
        segment(ctx, [0, -0.46, 0.16], [x1, -0.5, 0.16 + z1], 0.035, HOOK_METAL),
        segment(ctx, [x1, -0.5, 0.16 + z1], [x2, -0.36, 0.16 + z2], 0.03, HOOK_METAL),
      ]
    }),
  ]
  const grapple = bake(ctx, [...coilParts(), ...hookParts()], material)
  grapple.position.set(...HANDS)
  grapple.visible = false
  arms.add(grapple)
  const coil = bake(ctx, coilParts(), material)
  coil.position.set(...HANDS)
  coil.visible = false
  arms.add(coil)

  // 举起来的鱼：按鱼种的模型（`fishModels.ts`），横在双手上、头朝人的左手边。
  const fish = createCatchFish(ctx, 'Held catch')
  fish.group.position.set(...HELD)
  arms.add(fish.group)
  let held: FishLook | null = null,
    heldFor = 0
  // 鱼在自己坐标里往上、往下各伸多远（含鳍）：举过头时鱼肚压在手上，抱着时鱼背不过下巴。
  const fishBounds = new THREE.Box3()
  const measureFish = () => {
    fishBounds.makeEmpty()
    for (const child of fish.group.children)
      if (child.visible && child instanceof THREE.InstancedMesh) {
        child.computeBoundingBox()
        fishBounds.union(child.boundingBox!)
      }
  }

  // 水珠：一个实例化网格，挂在人身上（只随船、随转身），只在举鱼前后可见。
  const drops = new THREE.InstancedMesh(
    ctx.reefLobe,
    ctx.material(new THREE.MeshBasicMaterial({ color: DROP, transparent: true, opacity: 0.85 })),
    DROPS,
  )
  drops.name = 'Catch drips'
  drops.frustumCulled = false
  drops.count = 0
  drops.visible = false
  root.add(drops)
  const drips = Array.from({ length: DROPS }, () => ({
    life: 0,
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
  }))
  let dripClock = 0,
    seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const dripMatrix = new THREE.Matrix4()
  const spot = new THREE.Vector3()

  const current: AnglerPose = { ...ANGLER_POSES.rest }
  const target: AnglerPose = { ...ANGLER_POSES.rest }
  const tip = new THREE.Vector3(0, ROD_LENGTH, 0)
  let facing = 0,
    cueKind: AnglerCue['kind'] | null = null,
    cueTime = 0

  return {
    root,
    update(t, dt, cue, targetFacing, fishLook, fishLength = 0.75, tool = 'rod') {
      if (cue.kind !== cueKind) {
        cueKind = cue.kind
        cueTime = 0
      } else cueTime += dt
      anglerPoseAt(cue, cueTime, target)
      // 指数平滑：任何帧率下同样的追赶速度，没有阶梯。有时间线的动作本身已经是平滑曲线，
      // 跟得紧一些，只滤掉动作切换时的跳变。
      const k = 1 - Math.exp(-dt * (ANGLER_TIMELINES[cue.kind] ? 16 : 9))
      for (const key of NUMERIC) current[key] += (target[key] - current[key]) * k
      current.rodVisible = target.rodVisible
      current.holdingFish = target.holdingFish
      const turn = Math.atan2(Math.sin(targetFacing - facing), Math.cos(targetFacing - facing))
      facing += turn * (1 - Math.exp(-dt * 5))

      const shake = current.shake * (Math.sin(t * 31) * 0.6 + Math.sin(t * 17.3) * 0.4)
      const crank = current.crank * Math.sin(t * 11)
      root.rotation.y = facing
      legs.position.y = current.hop
      torso.position.y = 0.1 + current.hop
      torso.rotation.set(current.lean + crank * 0.02, current.twist, 0)
      arms.rotation.set(current.arms + crank * 0.08, 0, crank * 0.04 + current.roll)
      armMeshes[0]!.rotation.x = cue.kind === 'wave' ? 1.6 : 0
      armMeshes[1]!.rotation.z = cue.kind === 'wave' ? 0.25 + Math.sin(t * 9) * 0.25 : 0
      rod.rotation.set(current.rod + shake, 0, shake * 0.4)
      rod.visible = current.rodVisible && tool === 'rod'
      grapple.visible = current.rodVisible && tool === 'grapple'
      coil.visible = current.rodVisible && tool === 'coil'
      // 抓钩随双臂晃：甩的时候往前送，收绳时往怀里拽。
      for (const prop of [grapple, coil]) prop.rotation.set(current.rod * 0.5 + shake, 0, 0)

      // 表情与帽子：上身网格的形变目标。
      const joy = THREE.MathUtils.clamp(current.joy, 0, 1)
      const blinkPhase = t % 3.7
      expression[MORPH.joy] = joy
      expression[MORPH.blink] =
        blinkPhase < 0.14 ? Math.sin((Math.PI * blinkPhase) / 0.14) * (1 - joy) : 0
      expression[MORPH.hat] = THREE.MathUtils.clamp(current.hat, -0.2, 1.3)
      expression[MORPH.tilt] = THREE.MathUtils.clamp(current.tilt, -1.5, 1.5)
      // 海风里帽带轻轻飘；帽子颠起来、人颠起来时甩得更高。
      expression[MORPH.ribbon] = THREE.MathUtils.clamp(
        0.15 +
          Math.sin(t * 2.3) * 0.12 +
          Math.sin(t * 5.1) * 0.05 +
          current.hat * 0.6 +
          current.hop * 9,
        0,
        1.2,
      )

      const holding = current.holdingFish && fishLook ? fishLook : null
      if (holding !== held) {
        fish.show(holding, fishLength)
        held = holding
        heldFor = 0
        if (held) measureFish()
      }
      if (held) {
        heldFor += dt
        const flap = current.flap * (0.8 + Math.sin(t * 2.7) * 0.2)
        // 鱼保持水平横在手上；刚出水还在扑腾，举稳后只轻轻摆尾。刺鲀举起来以后鼓成球。
        const level = current.arms + current.lean
        fish.group.rotation.set(-level + Math.sin(t * 8) * 0.05 * flap, Math.PI / 2, 0)
        // 沿竖直方向（换算到双臂坐标里）把鱼托起：举过头时鱼肚压在手上、整条鱼在帽顶
        // 之上；抱在胸前时鱼背顶到下巴为止，大鱼往下沉到膝前，不往上挡住整张脸。
        const below = -fishBounds.min.y,
          above = fishBounds.max.y
        const [, y, z] = HELD
        // 没托起时鱼心在上身坐标里多高（双臂相对上身的转角即 `current.arms`）。
        const center = arms.position.y + y * Math.cos(current.arms) - z * Math.sin(current.arms)
        const lift =
          cue.kind === 'hug'
            ? Math.max(CHIN - center - above, LAP - center + below)
            : below - FINGER_DEPTH
        fish.group.position.set(0, y + lift * Math.cos(level), z - lift * Math.sin(level))
        fish.animate(t * 12, flap, held.inflates ? Math.min(1, heldFor / 0.6) : 0)

        // 滴水：刚出水滴得密，越举越稀，3.8 秒后停。
        if (heldFor < 3.8) {
          dripClock -= dt
          if (dripClock <= 0) {
            dripClock += 1 / (4 + 7 * Math.min(1, current.flap))
            const drip = drips.find((d) => d.life <= 0)
            if (drip) {
              root.updateWorldMatrix(true, false)
              fish.group.updateWorldMatrix(true, false)
              spot.set((random() - 0.5) * 0.06, -0.035, (random() - 0.5) * 0.8 * fishLength)
              fish.group.localToWorld(spot)
              root.worldToLocal(spot)
              drip.position.copy(spot)
              drip.velocity.set((random() - 0.5) * 0.4, random() * 0.35, (random() - 0.5) * 0.4)
              drip.life = DROP_LIFE
            }
          }
        }
      } else dripClock = 0

      let live = 0
      for (const drip of drips) {
        if (drip.life <= 0) continue
        drip.life -= dt
        drip.velocity.y -= 9.8 * dt
        drip.position.addScaledVector(drip.velocity, dt)
        if (drip.position.y < -0.3) drip.life = 0
        if (drip.life <= 0) continue
        const size = DROP_RADIUS * Math.min(1, drip.life / 0.12)
        dripMatrix.makeScale(size, size * 1.25, size).setPosition(drip.position)
        drops.setMatrixAt(live++, dripMatrix)
      }
      drops.count = live
      drops.visible = live > 0
      if (live) drops.instanceMatrix.needsUpdate = true
    },
    rodTip(target) {
      rod.updateWorldMatrix(true, false)
      return target.copy(tip).applyMatrix4(rod.matrixWorld)
    },
    hands(target) {
      arms.updateWorldMatrix(true, false)
      return target.set(...HANDS).applyMatrix4(arms.matrixWorld)
    },
  }
}
