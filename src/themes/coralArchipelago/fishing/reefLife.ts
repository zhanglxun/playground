import * as THREE from 'three'
import { RIG_COLUMNS } from './rigGeometry'
import type { BoatPose } from '../../shared/boatNavigation'
import type { LowPolyModelContext } from '../../shared/lowPolyModelContext'
import type { ArchipelagoLayout } from '../archipelagoGeometry'
import { archipelagoHeight } from '../archipelagoGeometry'
import type { FishLook } from '../../shared/boatFishing'
import { createFishBatch, type FishBatch } from './fishModels'
import {
  FISH_SPECIES,
  FISHING_TUNING,
  type FishingZone,
  type GroundId,
  sizeClassOf,
  speciesActive,
  type FishSpecies,
  type FishingConditions,
} from './fishingRules'
import { fishingSpotCandidates, seededRandom } from './fishingSpots'

/**
 * 水里游的鱼：就是能钓到的那 16 种，按各自的水域出没（规划 §4.5「鱼群」那一行）。
 *
 * 对标参考视频 探索8/9：鱼是 3～6 条一小撮、彼此隔开一两个身长，方向大体一致但各有偏差，
 * 游一段、滑一段，间距一直在变；珊瑚间也有落单的。所以这里**每条鱼自己转向**：
 *
 * - 跟着本群的锚点（锚点沿一条慢慢变形的圈绕家游，不是固定点）；
 * - 离同伴太近就散开、方向向同伴看齐一点；
 * - 自己有一个缓慢漂移的「想往哪偏」，和一个时快时慢的游速节奏；
 * - 船近了各自朝背离船的方向冲出去，冲完减速、慢慢聚回来；
 * - 前面水浅了沿等深线转开。
 *
 * 只用真实秒数推进，时间倒退或跳过一秒以上（截图、切回页面）就整体复位。
 */

/**
 * 水下只画影子（2026-11-03 用户定，方案 B）：28 种鱼在水里一律是三种轮廓之一——小鱼形、
 * 扁形（蝠鲼）、长条形（七鳃鳗、花园鳗）——按各自的身材比例拉伸，颜色是本身的颜色往深水色
 * 压暗。孩子看影子的大小和长短猜是什么鱼，钓上来才看清；跃出水面、举在手里、图鉴里仍是
 * 真实模型。
 *
 * 原来每种造型一个批次（21 个批次、17 种着色器，最多同时 9 次绘制），绘制预算贴着上限，
 * 只好让新加的 12 种鱼每 30 秒轮换两种上场，新造型第一次出现还要现编着色器。现在固定
 * 3 次绘制、3 种着色器，28 种同时在水里。
 */
export type Silhouette = 'fish' | 'ray' | 'lamprey' | 'jellyfish'
export const SILHOUETTES: readonly Silhouette[] = ['fish', 'ray', 'lamprey', 'jellyfish']

/**
 * 不是普通鱼形的那些鱼，换成小鱼形影子时乘的身材比例 [体长, 体高, 体宽]：各自原来模型的
 * 包围盒 ÷ 普通鱼模型的包围盒（1.16 × 0.52 × 0.46，2026-11-03 实测）。这样影子占的地方
 * 和原来的模型一样大，鱼群的 `scale` 不用重调。
 */
export const SILHOUETTE_PROPORTIONS: Partial<
  Record<FishLook['shape'], readonly [number, number, number]>
> = {
  disc: [0.84, 3.65, 0.3],
  lantern: [1.1, 1.6, 1.3],
  salmon: [1, 0.96, 1],
  shark: [1.03, 1, 2.26],
  'blue-shark': [1.05, 1, 1.39],
  tuna: [1.05, 1.29, 1.26],
  bluefin: [1.05, 1.29, 1.26],
  yellowfin: [1.05, 1.33, 1.26],
  cod: [1, 0.96, 1],
  octopus: [0.97, 1.35, 2.46],
  'blue-octopus': [0.97, 1.35, 2.46],
  seahorse: [0.54, 1.42, 0.37],
  'sea-slug': [0.89, 0.79, 1],
  cuttlefish: [0.92, 0.75, 1.02],
  monkfish: [0.89, 0.69, 1.65],
  fangtooth: [0.87, 0.81, 0.96],
  swallower: [0.91, 0.66, 0.74],
}

/**
 * 摆尾（2026-11-03 用户反馈：大鱼摆得夸张、像在抽搐）。
 *
 * 着色器里摆尾是模型局部的固定量（体长的约 17%×振幅），再乘实例的横向缩放——而影子的横向
 * 缩放里含了"原模型包围盒÷普通鱼"的宽度比（鲨鱼的胸鳍、章鱼的触手），鲸鲨因此多摆 2.3 倍。
 * 所以这里不再给"振幅"，而是给**目标侧移占体长的比例**，再按这条鱼实际的长宽缩放反推振幅：
 * 不管影子被拉成什么比例，尾梢左右最多摆这个比例的体长。
 *
 * 摆频同理按体长走：体长 0.7 以下是小鱼的快摆，3.5 以上是大鱼慢悠悠地划（原来只有"轮廓是
 * 小鱼形"才快摆，鲨鱼、金枪鱼、鲸鲨全被归进来，鲸鲨按小丑鱼的节奏甩尾）。
 */
/** 着色器里摆尾的局部幅度 ÷ 普通鱼模型的体长（0.2 / 1.16）。 */
const SWAY_PER_AMPLITUDE = 0.2 / 1.16
const BODY_LENGTH = 1.16
/** 几乎不靠身体摆动的鱼（章鱼、海马、海蛞蝓、乌贼、翻车鲀）：身子只微微起伏。 */
const DRIFTERS: ReadonlySet<FishLook['shape']> = new Set([
  'octopus',
  'blue-octopus',
  'seahorse',
  'sea-slug',
  'cuttlefish',
  'disc',
  'jellyfish',
])
const smooth = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

export interface SwimMotion {
  /** 摆尾相位推进速度（弧度/秒）。 */
  beat: number
  /** 传给着色器的振幅。 */
  amplitude: number
  /** 尾梢左右最多摆多远（占体长的比例）。 */
  sway: number
}

/**
 * @param scale 鱼的体长系数（`Population.scale`）
 * @param relative 当前游速 ÷ 平常游速
 */
export function swimMotion(species: FishSpecies, scale: number, relative: number): SwimMotion {
  const [length, , width] = silhouetteLook(species).proportions
  const bodyLength = scale * length * BODY_LENGTH
  const big = smooth(0.7, 3.5, bodyLength)
  const effort = Math.min(1, relative)
  const drifter = DRIFTERS.has(species.look.shape)
  const smallSway = 0.09 + 0.09 * effort
  const bigSway = 0.04 + 0.04 * effort
  const sway = drifter ? 0.02 : smallSway + (bigSway - smallSway) * big
  const smallBeat = 5 + relative * 5
  const bigBeat = 1.4 + relative * 0.8
  const beat = drifter ? 1.4 + relative * 0.8 : smallBeat + (bigBeat - smallBeat) * big
  const amplitude = Math.min(2.5, (sway * length) / (SWAY_PER_AMPLITUDE * width))
  return { beat, amplitude, sway }
}

/** 这种鱼在水下用哪种轮廓。 */
export function silhouetteOf(species: FishSpecies): Silhouette {
  const shape = species.look.shape
  if (shape === 'ray') return 'ray'
  // 水母的影子就是水母自己的样子：一把伞加几条飘带，别的鱼形拉不出来。
  if (shape === 'jellyfish') return 'jellyfish'
  if (shape === 'lamprey' || shape === 'garden-eel') return 'lamprey'
  return 'fish'
}

const scaled = (
  base: readonly [number, number, number],
  by: readonly [number, number, number] | undefined,
): readonly [number, number, number] =>
  by ? [base[0] * by[0], base[1] * by[1], base[2] * by[2]] : base

const DEEP_TINT = new THREE.Color(0x1d4f5e)
const glowColors = new Map<string, THREE.Color>()
const glowColor = (hex: string) => {
  let color = glowColors.get(hex)
  if (!color) glowColors.set(hex, (color = new THREE.Color(hex)))
  return color
}
const looks = new Map<string, FishLook>()
/** 影子的长相：轮廓 + 身材比例 + 往深水色压暗的本色，不画花纹。 */
export function silhouetteLook(species: FishSpecies): FishLook {
  let look = looks.get(species.id)
  if (!look) {
    const color = new THREE.Color(species.look.color).lerp(DEEP_TINT, 0.45)
    const hex = `#${color.getHexString()}`
    look = {
      shape: silhouetteOf(species),
      proportions: scaled(species.look.proportions, SILHOUETTE_PROPORTIONS[species.look.shape]),
      color: hex,
      accent: hex,
      tail: hex,
      pattern: 'none',
    }
    looks.set(species.id, look)
  }
  return look
}

interface Population {
  species: string
  groups: number
  /** 每群几条（含两端）。 */
  size: readonly [number, number]
  /** 体长（世界单位）；魟是半翼展。 */
  scale: number
  /** 离水面多深。 */
  depth: number
  /** 平常游速（世界单位/秒）。 */
  speed: number
  /** 群锚点绕家游的半径。 */
  roam: number
}

/**
 * 参考视频里一条鱼约是小艇的六分之一长（小艇 2.75）。蝠鲼是真的大：翼展比小艇还宽。
 * 落单的（刺鲀、狮子鱼、翻车鲀）一群一条。
 */
const POPULATION: readonly Population[] = [
  {
    species: 'clownfish',
    groups: 3,
    size: [2, 4],
    scale: 0.45,
    depth: 0.35,
    speed: 0.55,
    roam: 2.5,
  },
  {
    species: 'blue-stripe-damsel',
    groups: 3,
    size: [4, 6],
    scale: 0.42,
    depth: 0.35,
    speed: 0.8,
    roam: 3.5,
  },
  { species: 'blue-tang', groups: 2, size: [3, 5], scale: 0.62, depth: 0.45, speed: 0.9, roam: 4 },
  {
    species: 'moorish-idol',
    groups: 2,
    size: [2, 2],
    scale: 0.6,
    depth: 0.4,
    speed: 0.7,
    roam: 3,
  },
  {
    species: 'porcupine-puffer',
    groups: 3,
    size: [1, 1],
    scale: 0.66,
    depth: 0.5,
    speed: 0.35,
    roam: 2.5,
  },
  { species: 'lionfish', groups: 2, size: [1, 1], scale: 0.72, depth: 0.6, speed: 0.3, roam: 2 },
  {
    species: 'silver-sardine',
    groups: 2,
    size: [9, 11],
    scale: 0.48,
    depth: 0.6,
    speed: 1.6,
    roam: 8,
  },
  { species: 'mahi-mahi', groups: 2, size: [2, 2], scale: 1.0, depth: 0.7, speed: 2.2, roam: 10 },
  { species: 'manta-ray', groups: 2, size: [1, 1], scale: 1.5, depth: 1.4, speed: 1.1, roam: 14 },
  {
    species: 'ocean-sunfish',
    groups: 1,
    size: [1, 1],
    scale: 1.4,
    depth: 0.15,
    speed: 0.35,
    roam: 5,
  },
  {
    species: 'lantern-fish',
    groups: 2,
    size: [1, 1],
    scale: 0.75,
    depth: 0.7,
    speed: 0.35,
    roam: 3,
  },
  { species: 'salmon', groups: 2, size: [2, 3], scale: 0.85, depth: 0.65, speed: 1.1, roam: 6 },
  { species: 'whale-shark', groups: 1, size: [1, 1], scale: 3.3, depth: 1.8, speed: 0.7, roam: 10 },
  { species: 'tuna', groups: 2, size: [2, 2], scale: 1.2, depth: 1.1, speed: 2.5, roam: 10 },
  { species: 'blue-shark', groups: 1, size: [1, 1], scale: 1.35, depth: 1.4, speed: 1.2, roam: 12 },
  {
    species: 'bluefin-tuna',
    groups: 1,
    size: [1, 1],
    scale: 1.25,
    depth: 1.2,
    speed: 2.2,
    roam: 9,
  },
  {
    species: 'yellowfin-tuna',
    groups: 1,
    size: [1, 1],
    scale: 1.15,
    depth: 1.1,
    speed: 2.4,
    roam: 9,
  },
  { species: 'octopus', groups: 2, size: [1, 1], scale: 0.65, depth: 0.75, speed: 0.25, roam: 2 },
  { species: 'sablefish', groups: 2, size: [1, 2], scale: 1, depth: 1, speed: 0.65, roam: 4 },
  { species: 'sea-lamprey', groups: 1, size: [1, 1], scale: 0.9, depth: 0.7, speed: 0.6, roam: 4 },
  {
    species: 'spotted-garden-eel',
    groups: 1,
    size: [1, 1],
    scale: 0.65,
    depth: 0.45,
    // 花园鳗守着自己的沙洞，不游；沙丘是模型的一部分，所以几乎原地不动。
    speed: 0.02,
    roam: 0.2,
  },
  { species: 'monkfish', groups: 1, size: [1, 1], scale: 1.0, depth: 0.9, speed: 0.25, roam: 3 },
  { species: 'seahorse', groups: 1, size: [1, 1], scale: 0.6, depth: 0.4, speed: 0.2, roam: 2 },
  { species: 'sea-slug', groups: 1, size: [1, 1], scale: 0.5, depth: 0.4, speed: 0.2, roam: 2 },
  {
    species: 'flamboyant-cuttlefish',
    groups: 1,
    size: [1, 1],
    scale: 0.7,
    depth: 0.6,
    speed: 0.35,
    roam: 3,
  },
  {
    species: 'blue-ringed-octopus',
    groups: 1,
    size: [1, 1],
    scale: 0.6,
    depth: 0.5,
    speed: 0.25,
    roam: 2,
  },
  { species: 'fangtooth', groups: 1, size: [1, 1], scale: 0.6, depth: 0.9, speed: 0.4, roam: 4 },
  {
    species: 'black-swallower',
    groups: 1,
    size: [1, 1],
    scale: 0.7,
    depth: 0.9,
    speed: 0.5,
    roam: 4,
  },
  // 钓场独有的鱼（规划 1.14.0）：不在平常的海里游（`groups: 0`），只在钓场的钓点旁成群出现。
  { species: 'grouper', groups: 0, size: [1, 1], scale: 0.95, depth: 0.9, speed: 0.3, roam: 3 },
  {
    species: 'butterflyfish',
    groups: 0,
    size: [1, 1],
    scale: 0.42,
    depth: 0.5,
    speed: 0.55,
    roam: 3,
  },
  { species: 'angelfish', groups: 0, size: [1, 1], scale: 0.5, depth: 0.55, speed: 0.45, roam: 3 },
  { species: 'boxfish', groups: 0, size: [1, 1], scale: 0.45, depth: 0.5, speed: 0.3, roam: 2.5 },
  { species: 'barracuda', groups: 0, size: [1, 1], scale: 1.2, depth: 0.8, speed: 1.4, roam: 6 },
  { species: 'moray-eel', groups: 0, size: [1, 1], scale: 0.9, depth: 0.9, speed: 0.2, roam: 2 },
  {
    species: 'moon-jelly',
    groups: 0,
    size: [1, 1],
    scale: 0.55,
    depth: 0.5,
    speed: 0.15,
    roam: 2.5,
  },
  {
    species: 'pink-jelly',
    groups: 0,
    size: [1, 1],
    scale: 0.6,
    depth: 0.6,
    speed: 0.15,
    roam: 2.5,
  },
  {
    species: 'noctiluca-jelly',
    groups: 0,
    size: [1, 1],
    scale: 0.5,
    depth: 0.45,
    speed: 0.15,
    roam: 2.5,
  },
  {
    species: 'crystal-jelly',
    groups: 0,
    size: [1, 1],
    scale: 0.62,
    depth: 0.55,
    speed: 0.15,
    roam: 2.5,
  },
  { species: 'comb-jelly', groups: 0, size: [1, 1], scale: 0.5, depth: 0.6, speed: 0.2, roam: 2.5 },
  {
    species: 'immortal-jelly',
    groups: 0,
    size: [1, 1],
    scale: 0.35,
    depth: 0.4,
    speed: 0.12,
    roam: 2,
  },
  // 发光湾补满（内容扩充 4）。萤火鱿是乌贼形，影子按火焰乌贼的剪影比例走。
  {
    species: 'alarm-jelly',
    groups: 0,
    size: [1, 1],
    scale: 0.55,
    depth: 0.6,
    speed: 0.15,
    roam: 2.5,
  },
  {
    species: 'firefly-squid',
    groups: 0,
    size: [1, 1],
    scale: 0.45,
    depth: 0.45,
    speed: 0.4,
    roam: 3,
  },
  // 清晨、黄昏才出来的鱼（内容扩充 5）：平常的海里有自己的鱼群，只在那个时段画出来。
  { species: 'parrotfish', groups: 2, size: [1, 2], scale: 0.7, depth: 0.45, speed: 0.45, roam: 3 },
  { species: 'tarpon', groups: 1, size: [1, 1], scale: 1.3, depth: 0.9, speed: 1.6, roam: 9 },
  { species: 'rig-lobster', groups: 0, size: [1, 2], scale: 0.55, depth: 1.1, speed: 0.5, roam: 3 },
  { species: 'rig-king-crab', groups: 0, size: [1, 2], scale: 0.65, depth: 1.1, speed: 0.5, roam: 3 },
  { species: 'box-jellyfish', groups: 0, size: [1, 2], scale: 0.55, depth: 1.1, speed: 0.5, roam: 3 },
  { species: 'glowing-bream', groups: 0, size: [1, 2], scale: 0.65, depth: 1.1, speed: 0.5, roam: 3 },
  { species: 'oarfish', groups: 1, size: [1, 2], scale: 1.0, depth: 1.1, speed: 0.5, roam: 3 },
  { species: 'gulper-eel', groups: 1, size: [1, 2], scale: 0.7, depth: 1.1, speed: 0.5, roam: 3 },
  { species: 'siphonophore', groups: 1, size: [1, 2], scale: 0.7, depth: 1.1, speed: 0.5, roam: 3 },
  { species: 'rig-trevally', groups: 0, size: [2, 3], scale: 0.7, depth: 0.8, speed: 0.8, roam: 4 },
  {
    species: 'rig-black-bream',
    groups: 0,
    size: [2, 3],
    scale: 0.7,
    depth: 0.8,
    speed: 0.8,
    roam: 4,
  },
  {
    species: 'rig-striped-grunt',
    groups: 0,
    size: [2, 3],
    scale: 0.7,
    depth: 0.8,
    speed: 0.8,
    roam: 4,
  },
  {
    species: 'rig-scorpionfish',
    groups: 0,
    size: [2, 3],
    scale: 0.7,
    depth: 0.8,
    speed: 0.8,
    roam: 4,
  },
  {
    species: 'rig-blue-sardine',
    groups: 0,
    size: [2, 3],
    scale: 0.7,
    depth: 0.8,
    speed: 0.8,
    roam: 4,
  },
  { species: 'red-snapper', groups: 2, size: [2, 3], scale: 0.7, depth: 0.7, speed: 0.8, roam: 4 },
  { species: 'eagle-ray', groups: 1, size: [1, 1], scale: 1.1, depth: 0.9, speed: 0.9, roam: 9 },
  { species: 'mackerel', groups: 2, size: [5, 8], scale: 0.5, depth: 0.6, speed: 1.8, roam: 8 },
]

export const REEF_LIFE_TUNING = {
  /** 船离一条鱼多近（再加体长）就受惊。 */
  fearRadius: 5.5,
  /** 受惊冲出去的速度倍数、持续秒数。 */
  fleeBoost: 3.2,
  fleeSeconds: 1.6,
} as const

interface Fish {
  group: number
  /** 跟着钓点的那几群里的鱼：钓点没了或这群用不着这么多条时不画、不动。 */
  hidden: boolean
  species: FishSpecies
  shape: Silhouette
  scale: number
  depth: number
  speed: number
  x: number
  z: number
  vx: number
  vz: number
  heading: number
  /** 自己想往哪边偏（弧度，缓慢漂移）。 */
  wander: number
  phase: number
  /** 时快时慢的节奏相位。 */
  pulse: number
  flee: number
  seed: number
}

interface Group {
  /** 跟着第几个活跃钓点（`null` = 固定在自己家的鱼群）。 */
  slot: number | null
  /** 此刻跟着的钓点 id；钓点换地方后这群鱼换鱼种、到新钓点重新出现。 */
  spotId: number
  homeX: number
  homeZ: number
  roam: number
  phase: number
  speed: number
}

/** 每个钓点那群鱼最多几条。 */
const SPOT_SCHOOL_MAX = 6

/** 钓点（`FishingSpots.active` 里的那些）里用得到的字段。 */
interface SpotLike {
  id: number
  x: number
  z: number
  zone: FishingZone
  /** 钓场里的钓点（规划 1.14.0）：围着它的是这个钓场独有的鱼，几种混在一起。 */
  ground?: GroundId
}

/** 鱼要待的最浅海床（比这浅就转开）：鱼的深度再往下留一截，大鱼留得多。 */
function floorFor(depth: number, scale: number): number {
  return -(depth + 0.45 + scale * 0.2)
}

/** 水里或水面上固定的一盏灯（沉船桅杆上的小灯）：夜里并且 `active` 时才亮，和发光鱼共用同一批光晕。 */
export interface StaticGlow {
  x: number
  y: number
  z: number
  color: string
  size: number
  active(conditions: FishingConditions): boolean
}

/**
 * 白天也画的光晕点（规划 1.15.0 开箱仪式）：光柱一段一段（`stretch` 竖着拉长）、彩色细圆点、
 * 掉箱溅起的水花。每帧现给；和发光鱼共用同一批柔光球，不多一次绘制。
 */
export interface ExtraGlows {
  capacity: number
  points(): readonly {
    x: number
    y: number
    z: number
    color: string
    size: number
    stretch?: number
  }[]
}

/** 沉船周围常驻的鱼群：沉船礁开放后绕着船体一圈一圈游（不跟钓点）。 */
export interface WreckSchool {
  x: number
  z: number
  active(): boolean
}

/** 绕船的鱼：[鱼种, 条数, 绕行半径]。半径比船头（约 8.3）大，鱼不会游进船体。 */
/** 离沉船中心这么近的水域鱼不进去（船体半长约 8.3，加一圈余量）。 */
const WRECK_KEEP_OUT = 9.4

const WRECK_RESIDENTS: readonly (readonly [string, number, number])[] = [
  ['butterflyfish', 5, 12],
  ['angelfish', 3, 10.5],
  ['grouper', 1, 11],
  ['barracuda', 2, 12.5],
]

export function createReefLife(
  ctx: LowPolyModelContext,
  root: THREE.Object3D,
  layout: ArchipelagoLayout,
  staticGlows: readonly StaticGlow[] = [],
  wreckSchool?: WreckSchool,
  extraGlows?: ExtraGlows,
  rigSchool?: WreckSchool,
) {
  const random = seededRandom(20261027)
  const candidates = fishingSpotCandidates(layout)
  const groups: Group[] = []
  const deep = (x: number, z: number, population: Population) =>
    archipelagoHeight(layout, x, z) <
    (population.species === 'whale-shark'
      ? -6.2
      : floorFor(population.depth * 1.3, population.scale) - 0.2)
  /** 家在钓点候选上偏一点；偏到浅处就退回候选点本身（候选都在开阔水面上）。 */
  const deepEnough = (
    x: number,
    z: number,
    dx: number,
    dz: number,
    population: Population,
  ): { homeX: number; homeZ: number } =>
    deep(x + dx, z + dz, population) ? { homeX: x + dx, homeZ: z + dz } : { homeX: x, homeZ: z }
  const spawnAt = (home: Group, angle: number, population: Population) => {
    const x = home.homeX + Math.cos(angle) * population.scale * 2,
      z = home.homeZ + Math.sin(angle) * population.scale * 2
    return deep(x, z, population) ? { x, z } : { x: home.homeX, z: home.homeZ }
  }
  const fish: Fish[] = []
  const counts: Record<Silhouette, number> = { fish: 0, ray: 0, lamprey: 0, jellyfish: 0 }
  for (const population of POPULATION) {
    const species = FISH_SPECIES.find((candidate) => candidate.id === population.species)!
    const best = Math.max(...Object.values(species.zones))
    // 家选在这种鱼最常出没的水域（权重至少是最高的一半）的钓点候选附近。
    const preferred = candidates.filter((candidate) => species.zones[candidate.zone] >= best * 0.5)
    // 钓点候选都在岛附近；外海那么远的候选可能一个也没有，退到这种鱼出没的任何水域。
    const homes = preferred.length
      ? preferred
      : candidates.filter((candidate) => species.zones[candidate.zone] > 0)
    for (let g = 0; g < population.groups; g++) {
      const home = homes[Math.floor(random() * homes.length)]!
      const group = groups.length
      groups.push({
        slot: null,
        spotId: -1,
        ...deepEnough(home.x, home.z, (random() - 0.5) * 6, (random() - 0.5) * 6, population),
        roam: population.roam * (0.7 + random() * 0.6),
        phase: random() * Math.PI * 2,
        speed: (population.speed / Math.max(population.roam, 1)) * (0.5 + random() * 0.3),
      })
      const [min, max] = population.size
      const size = min + Math.floor(random() * (max - min + 1))
      for (let k = 0; k < size; k++) {
        const shape = silhouetteOf(species)
        counts[shape]++
        const angle = random() * Math.PI * 2
        fish.push({
          group,
          hidden: false,
          species,
          shape,
          scale: population.scale * (0.85 + random() * 0.3),
          depth: population.depth * (0.8 + random() * 0.5),
          speed: population.speed * (0.85 + random() * 0.3),
          ...spawnAt(groups[group]!, angle, population),
          vx: 0,
          vz: 0,
          heading: angle,
          wander: 0,
          phase: random() * 10,
          pulse: random() * 10,
          flee: 0,
          seed: random(),
        })
      }
    }
  }
  // 沉船的常驻鱼群：家就是船心，绕行半径比船体大一圈；沉船没开放时不画。
  const residents: Fish[] = []
  const rigResidents: Fish[] = []
  for (const [school, definitions, bucket] of [
    [wreckSchool, WRECK_RESIDENTS, residents],
    [
      rigSchool,
      [
        ['rig-blue-sardine', 6, 9],
        ['rig-black-bream', 3, 10],
        ['rig-trevally', 2, 11],
      ] as const,
      rigResidents,
    ],
  ] as const)
    if (school) {
      for (const [id, count, roam] of definitions) {
        const population = POPULATION.find((candidate) => candidate.species === id)!
        const species = FISH_SPECIES.find((candidate) => candidate.id === id)!
        const group = groups.length
        groups.push({
          slot: null,
          spotId: -1,
          homeX: school.x,
          homeZ: school.z,
          roam,
          phase: random() * Math.PI * 2,
          speed: population.speed / roam,
        })
        for (let k = 0; k < count; k++) {
          const shape = silhouetteOf(species)
          counts[shape]++
          const angle = random() * Math.PI * 2
          const one: Fish = {
            group,
            hidden: true,
            species,
            shape,
            scale: population.scale * (0.9 + random() * 0.2),
            depth: population.depth * (0.9 + random() * 0.3),
            speed: population.speed * (0.9 + random() * 0.2),
            x: school.x + Math.cos(angle) * roam,
            z: school.z + Math.sin(angle) * roam,
            vx: 0,
            vz: 0,
            heading: angle + Math.PI / 2,
            wander: 0,
            phase: random() * 10,
            pulse: random() * 10,
            flee: 0,
            seed: random(),
          }
          bucket.push(one)
          fish.push(one)
        }
      }
    }
  // 钓点鱼群：每个活跃钓点一群，鱼种按钓点所在水域挑（2026-10-28 用户反馈「钓点附近没看到
  // 鱼群」——原来的鱼群家是随机挑的，跟活跃钓点没关系，开局 4 个钓点有 2 个 30 格内没鱼）。
  const spotFish: Fish[][] = []
  for (let slot = 0; slot < FISHING_TUNING.activeSpots; slot++) {
    const group = groups.length
    groups.push({
      slot,
      spotId: -1,
      homeX: 0,
      homeZ: 0,
      roam: 1.6,
      phase: random() * 6,
      speed: 0.25,
    })
    const members: Fish[] = []
    for (let k = 0; k < SPOT_SCHOOL_MAX; k++) {
      // 钓点鱼群可能是任何一种轮廓：三个批次都给它留位置。
      for (const shape of SILHOUETTES) counts[shape]++
      const one: Fish = {
        group,
        hidden: true,
        species: FISH_SPECIES[0]!,
        shape: 'fish',
        scale: 0.5,
        depth: 0.4,
        speed: 0.8,
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        heading: random() * Math.PI * 2,
        wander: 0,
        phase: random() * 10,
        pulse: random() * 10,
        flee: 0,
        seed: random(),
      }
      members.push(one)
      fish.push(one)
    }
    spotFish.push(members)
  }
  /**
   * 钓点所在水域里能钓到的鱼，按出现权重挑一种（同一个钓点总是挑同一种）。水下只画影子，
   * 不再限于普通鱼形：深水钓点也会出现大鱼的影子——看影子就知道这片水里有什么。
   */
  const spotSpecies = (spot: SpotLike, conditions: FishingConditions) => {
    const pool = FISH_SPECIES.filter(
      (species) => species.zones[spot.zone] > 0 && speciesActive(species, conditions),
    )
    const total = pool.reduce((sum, species) => sum + species.zones[spot.zone], 0)
    let roll = seededRandom(spot.id * 7919 + 13)() * total
    for (const species of pool) {
      roll -= species.zones[spot.zone]
      if (roll < 0) return species
    }
    return pool[0]
  }
  /** 钓场的钓点：这个钓场独有的鱼，几种混着游（夜里才出的鱼白天不画）。 */
  const groundPool = (ground: GroundId, conditions: FishingConditions) =>
    FISH_SPECIES.filter(
      (species) => (species.grounds?.[ground] ?? 0) > 0 && speciesActive(species, conditions),
    )
  function assignSpot(slot: number, spot: SpotLike | undefined, conditions: FishingConditions) {
    const group = groups.find((candidate) => candidate.slot === slot)!
    const members = spotFish[slot]!
    if (!spot) {
      group.spotId = -1
      for (const one of members) one.hidden = true
      return
    }
    if (group.spotId === spot.id) return
    group.spotId = spot.id
    group.homeX = spot.x
    group.homeZ = spot.z
    const mixed = spot.ground ? groundPool(spot.ground, conditions) : []
    const species = mixed.length ? mixed[0] : spotSpecies(spot, conditions)
    const rng = seededRandom(spot.id * 104729 + 7)
    // 小鱼成群（4～6 条），中等的两三条，大家伙一两条；钓场里是几种混着的一满群。
    const sizeClass = species ? sizeClassOf(species) : 'small'
    const size = mixed.length
      ? SPOT_SCHOOL_MAX
      : sizeClass === 'small'
        ? 4 + Math.floor(rng() * (SPOT_SCHOOL_MAX - 3))
        : sizeClass === 'medium'
          ? 2 + Math.floor(rng() * 2)
          : 1 + Math.floor(rng() * 2)
    members.forEach((one, k) => {
      const kind = mixed.length ? mixed[(k + spot.id) % mixed.length] : species
      const population = POPULATION.find((candidate) => candidate.species === kind?.id)
      one.hidden = !kind || !population || k >= size
      if (one.hidden || !kind || !population) return
      const angle = rng() * Math.PI * 2,
        radius = 0.6 + rng() * (mixed.length ? 3.2 : 1.8)
      const x = spot.x + Math.cos(angle) * radius,
        z = spot.z + Math.sin(angle) * radius
      const ok = deep(x, z, population)
      Object.assign(one, {
        species: kind,
        shape: silhouetteOf(kind),
        scale: population.scale * (0.85 + rng() * 0.3),
        depth: population.depth * (0.8 + rng() * 0.5),
        speed: population.speed * (0.85 + rng() * 0.3),
        x: ok ? x : spot.x,
        z: ok ? z : spot.z,
        vx: 0,
        vz: 0,
        flee: 0,
        heading: angle + Math.PI / 2,
      })
    })
  }

  const batches = Object.fromEntries(
    SILHOUETTES.map((shape) => [
      shape,
      createFishBatch(ctx, shape, Math.max(1, counts[shape]), {
        name: `Reef life · ${shape}`,
        sink: true,
      }),
    ]),
  ) as Record<Silhouette, FishBatch>
  /** 每个实例下标上此刻画的是哪种鱼：条件鱼不出现时后面的鱼往前挪，长相要跟着换。 */
  const drawn: Record<Silhouette, (string | undefined)[]> = {
    fish: [],
    ray: [],
    lamprey: [],
    jellyfish: [],
  }
  // 夜里发光的鱼（灯笼鱼头前的灯、发光水母的伞）：影子是灰的，光要看得见。一个实例化的
  // 小亮点，不受光照、叠加发光，每个实例自己的颜色；这些鱼只在夜里出来，白天不画。
  const glowers = fish.filter((one) => one.species.glow).length
  const lures = new THREE.InstancedMesh(
    ctx.geometry(new THREE.SphereGeometry(1, 8, 6)),
    ctx.material(
      // 柔光球：中心亮、越往边越淡（按球面朝向算），叠加发光；每个实例自己的颜色（`instanceColor`）。
      // 做成「光晕」而不是一个实心的亮点——水母整把伞外面一圈淡淡的光。
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `
          varying vec3 vNormalView;
          varying vec3 vToCamera;
          varying vec3 vGlow;
          void main() {
            vec4 viewPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
            vNormalView = normalize(normalMatrix * mat3(instanceMatrix) * normal);
            vToCamera = normalize(-viewPosition.xyz);
            #ifdef USE_INSTANCING_COLOR
              vGlow = instanceColor;
            #else
              vGlow = vec3(1.0);
            #endif
            gl_Position = projectionMatrix * viewPosition;
          }`,
        fragmentShader: `
          varying vec3 vNormalView;
          varying vec3 vToCamera;
          varying vec3 vGlow;
          void main() {
            float facing = clamp(dot(normalize(vNormalView), normalize(vToCamera)), 0.0, 1.0);
            float falloff = pow(facing, 1.7);
            gl_FragColor = vec4(vGlow, falloff * 0.8);
          }`,
      }),
    ),
    Math.max(
      1,
      glowers +
        staticGlows.length +
        FISHING_TUNING.activeSpots * SPOT_SCHOOL_MAX +
        (extraGlows?.capacity ?? 0),
    ),
  )
  lures.name = 'Reef life · glow lights'
  lures.frustumCulled = false
  lures.count = 0
  lures.visible = false
  const group = new THREE.Group()
  group.name = 'archipelago-reef-life'
  group.add(...Object.values(batches).map((batch) => batch.mesh), lures)
  root.add(group)
  const initial = fish.map((one) => ({ x: one.x, z: one.z, heading: one.heading }))

  const heightAt = (x: number, z: number) => archipelagoHeight(layout, x, z)
  const matrix = new THREE.Matrix4(),
    position = new THREE.Vector3(),
    quaternion = new THREE.Quaternion(),
    euler = new THREE.Euler(0, 0, 0, 'YXZ'),
    scale = new THREE.Vector3(),
    lure = new THREE.Vector3(),
    lureScale = new THREE.Vector3()
  const order: Record<Silhouette, number> = { fish: 0, ray: 0, lamprey: 0, jellyfish: 0 }
  let previousTime = -1
  let wreckOpenNow = false

  function anchorOf(g: Group, t: number): [number, number] {
    const a = t * g.speed + g.phase
    // 半径慢慢一胀一缩，圈不是正圆：锚点不会每圈都走同一条线。
    const r = g.roam * (0.75 + 0.25 * Math.sin(a * 0.37 + g.phase))
    return [g.homeX + Math.cos(a) * r, g.homeZ + Math.sin(a * 1.13) * r * 0.8]
  }

  function step(one: Fish, dt: number, t: number, boat: BoatPose | null) {
    const T = REEF_LIFE_TUNING
    const [ax, az] = anchorOf(groups[one.group]!, t)
    let fx = 0,
      fz = 0
    // 1. 跟着群锚点：离得近就松，离远了才往回拉。
    const toX = ax - one.x,
      toZ = az - one.z
    const distance = Math.hypot(toX, toZ)
    const leash = one.scale * 4
    const pull = distance > leash ? 0.9 : 0.25
    fx += (toX / Math.max(distance, 0.01)) * pull * one.speed
    fz += (toZ / Math.max(distance, 0.01)) * pull * one.speed
    // 2. 同群：太近散开，方向看齐一点。
    let mates = 0,
      avx = 0,
      avz = 0
    for (const other of fish) {
      if (other === one || other.group !== one.group || other.hidden) continue
      const dx = one.x - other.x,
        dz = one.z - other.z
      const d = Math.hypot(dx, dz)
      const personal = (one.scale + other.scale) * 0.9
      if (d < personal && d > 1e-4) {
        fx += (dx / d) * (personal - d) * 2.5
        fz += (dz / d) * (personal - d) * 2.5
      }
      if (d < one.scale * 6) {
        avx += other.vx
        avz += other.vz
        mates++
      }
    }
    if (mates) {
      fx += (avx / mates - one.vx) * 0.6
      fz += (avz / mates - one.vz) * 0.6
    }
    // 3. 自己想往哪偏：随机漫步，慢慢漂。
    one.wander += (Math.sin(t * (0.7 + one.seed) + one.seed * 40) * 1.4 - one.wander * 0.3) * dt
    const desired = one.heading + one.wander * 0.6
    fx += Math.sin(desired) * one.speed * 0.6
    fz += Math.cos(desired) * one.speed * 0.6
    // 3b. 沉船开放后，船体和沙洲平顶是鱼的禁区：靠近了顺着往外拐（别穿过船体）。
    if (wreckSchool && wreckOpenNow) {
      const dx = one.x - wreckSchool.x,
        dz = one.z - wreckSchool.z
      const d = Math.hypot(dx, dz)
      if (d < WRECK_KEEP_OUT + 2.5 && d > 1e-4) {
        const push = (WRECK_KEEP_OUT + 2.5 - d) * one.speed * 0.9
        fx += (dx / d) * push
        fz += (dz / d) * push
      }
    }
    // 4. 船近了：朝背离船的方向猛冲。
    if (boat) {
      const dx = one.x - boat.x,
        dz = one.z - boat.z
      const d = Math.hypot(dx, dz)
      if (d < T.fearRadius + one.scale && one.flee <= 0) {
        one.flee = T.fleeSeconds * (0.8 + one.seed * 0.4)
        // 各自的逃逸方向偏一点：整群不是平移出去，而是散开。
        const away = Math.atan2(dx, dz) + (one.seed - 0.5) * 1.2
        one.vx = Math.sin(away) * one.speed * T.fleeBoost
        one.vz = Math.cos(away) * one.speed * T.fleeBoost
      }
    }
    // 积分：时快时慢（滑一段、甩一下尾），受惊时更快、慢慢衰减回来。
    one.pulse += dt * (1.1 + one.seed * 0.8)
    const rhythm = 0.75 + 0.35 * Math.max(0, Math.sin(one.pulse))
    if (one.flee > 0) one.flee -= dt
    else {
      one.vx += fx * dt * 1.6
      one.vz += fz * dt * 1.6
    }
    const speed = Math.hypot(one.vx, one.vz)
    const limit = one.flee > 0 ? one.speed * T.fleeBoost : one.speed * rhythm * 1.3
    if (speed > limit) {
      const k = one.flee > 0 ? 1 : Math.max(limit / speed, 1 - dt * 2.5)
      one.vx *= k
      one.vz *= k
    }
    let nx = one.x + one.vx * dt,
      nz = one.z + one.vz * dt
    // 5. 前面水浅：顺着海床往深处的方向拐，实在不行就停在原地。
    const floor = one.species.id === 'whale-shark' ? -6.2 : floorFor(one.depth, one.scale)
    if (heightAt(nx, nz) > floor) {
      const e = Math.max(0.6, one.scale)
      const gx = heightAt(one.x + e, one.z) - heightAt(one.x - e, one.z),
        gz = heightAt(one.x, one.z + e) - heightAt(one.x, one.z - e)
      const g = Math.hypot(gx, gz) || 1
      const speedNow = Math.hypot(one.vx, one.vz)
      // 速度去掉朝浅处的分量，再加一点朝深处的。
      const into = (one.vx * gx + one.vz * gz) / g
      if (into > 0) {
        one.vx -= (gx / g) * into * 1.2
        one.vz -= (gz / g) * into * 1.2
      }
      one.vx -= (gx / g) * speedNow * 0.3
      one.vz -= (gz / g) * speedNow * 0.3
      nx = one.x + one.vx * dt
      nz = one.z + one.vz * dt
      if (heightAt(nx, nz) > floor) {
        nx = one.x
        nz = one.z
      }
    }
    if (wreckSchool && wreckOpenNow) {
      const dx = nx - wreckSchool.x,
        dz = nz - wreckSchool.z
      const d = Math.hypot(dx, dz)
      if (d < WRECK_KEEP_OUT && d > 1e-4) {
        // 硬边界：推回到禁区边上，并去掉朝船体的速度分量。
        nx = wreckSchool.x + (dx / d) * WRECK_KEEP_OUT
        nz = wreckSchool.z + (dz / d) * WRECK_KEEP_OUT
        const into = (one.vx * dx + one.vz * dz) / d
        if (into < 0) {
          one.vx -= (dx / d) * into
          one.vz -= (dz / d) * into
        }
      }
    }
    if (rigSchool?.active()) {
      for (const [x, z, radius] of RIG_COLUMNS) {
        const dx = nx - rigSchool.x - x,
          dz = nz - rigSchool.z - z
        const d = Math.hypot(dx, dz),
          clearance = radius - 0.3 + 0.85 + one.scale * 0.15
        if (d < clearance && d > 0.0001) {
          nx = rigSchool.x + x + (dx / d) * clearance
          nz = rigSchool.z + z + (dz / d) * clearance
        }
      }
    }
    one.x = nx
    one.z = nz
    const moving = Math.hypot(one.vx, one.vz)
    if (moving > 0.02) {
      const target = Math.atan2(one.vx, one.vz)
      const delta = Math.atan2(Math.sin(target - one.heading), Math.cos(target - one.heading))
      one.heading += delta * (1 - Math.exp(-dt * (one.flee > 0 ? 9 : 3.5)))
    }
    // 摆尾频率跟着相对游速和体长走：小鱼甩得快，大鱼、蝠鲼、翻车鲀慢慢划。
    const relative = moving / Math.max(one.speed, 0.01)
    one.phase +=
      dt *
      (one.shape === 'fish'
        ? swimMotion(one.species, one.scale, relative).beat
        : 1.4 + relative * 0.8)
  }

  /**
   * @param boat 小艇位姿；`null` 表示没在开船（预览巡游），鱼不受惊。
   * @param spots 活跃钓点：每个钓点配一群它那片水域能钓到的鱼。
   */
  function update(
    elapsed: number,
    boat: BoatPose | null,
    conditions: FishingConditions,
    spots: readonly SpotLike[] = [],
  ) {
    const t = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0
    const jumped = t < previousTime || t - previousTime > 1
    const dt = jumped ? 0 : Math.min(0.1, t - previousTime)
    previousTime = t
    if (jumped)
      fish.forEach((one, i) => {
        if (groups[one.group]!.slot === null)
          Object.assign(one, initial[i], { vx: 0, vz: 0, flee: 0, wander: 0 })
      })
    for (let slot = 0; slot < spotFish.length; slot++) assignSpot(slot, spots[slot], conditions)
    const wreckOpen = wreckSchool?.active() ?? false
    wreckOpenNow = wreckOpen
    for (const one of residents) one.hidden = !wreckOpen
    for (const one of rigResidents) one.hidden = !(rigSchool?.active() ?? false)
    for (const shape of SILHOUETTES) order[shape] = 0
    let lureCount = 0
    for (const one of fish) {
      if (one.hidden) continue
      if (dt > 0) step(one, dt, t, boat)
      // 条件鱼只在它的条件下出现（狮子鱼夜里、翻车鲀雨天）。
      if (!speciesActive(one.species, conditions)) continue
      const batch = batches[one.shape]
      const index = order[one.shape]++
      const look = silhouetteLook(one.species)
      if (drawn[one.shape][index] !== one.species.id) {
        batch.setLook(index, look)
        drawn[one.shape][index] = one.species.id
      }
      const [length, height, width] = look.proportions
      const turn = one.shape === 'ray' ? Math.sin(t * 0.3 + one.seed * 9) * 0.12 : 0
      euler.set(0, one.heading, turn)
      quaternion.setFromEuler(euler)
      position.set(one.x, -one.depth, one.z)
      scale.set(one.scale * width, one.scale * height, one.scale * length)
      matrix.compose(position, quaternion, scale)
      batch.mesh.setMatrixAt(index, matrix)
      if (one.species.glow && lureCount < lures.instanceMatrix.count) {
        const pulseGlow = 1 + 0.18 * Math.sin(t * 2.2 + one.seed * 11)
        if (one.species.id === 'lantern-fish') {
          // 灯在原来灯笼鱼模型上的位置：头顶前方（局部 0, 0.5, 0.57），按原模型的身材比例放。
          const [l, h] = one.species.look.proportions
          lure.set(0, 0.5 * one.scale * h, 0.57 * one.scale * l).applyQuaternion(quaternion)
          lure.add(position)
          const glow = one.scale * 0.11 * pulseGlow
          lureScale.set(glow, glow, glow)
        } else {
          // 水母：整把伞亮起来，一明一暗跟着伞的呼吸（相位同摆动）走。
          lure.set(0, 0.12 * one.scale * height, 0).applyQuaternion(quaternion)
          lure.add(position)
          const breathe = 1 + 0.22 * Math.sin(one.phase * 1.0)
          const glow = one.scale * 0.62 * breathe
          lureScale.set(glow * width, glow * 0.8, glow * width)
        }
        matrix.compose(lure, quaternion, lureScale)
        lures.setMatrixAt(lureCount, matrix)
        lures.setColorAt(lureCount, glowColor(one.species.glow))
        lureCount++
      }
      const amplitude =
        one.shape === 'fish'
          ? swimMotion(one.species, one.scale, Math.hypot(one.vx, one.vz) / one.speed).amplitude
          : 0.9
      batch.setSwim(index, one.phase, amplitude)
    }
    for (const lamp of staticGlows) {
      if (lureCount >= lures.instanceMatrix.count || !lamp.active(conditions)) continue
      // 灯微微晃：像挂在桅杆上被浪推着。
      const flicker = lamp.size * (1 + 0.1 * Math.sin(t * 2.7 + lamp.x) + 0.05 * Math.sin(t * 6.1))
      position.set(lamp.x, lamp.y, lamp.z)
      lureScale.set(flicker, flicker, flicker)
      matrix.compose(position, quaternion.identity(), lureScale)
      lures.setMatrixAt(lureCount, matrix)
      lures.setColorAt(lureCount, glowColor(lamp.color))
      lureCount++
    }
    for (const point of extraGlows?.points() ?? []) {
      if (lureCount >= lures.instanceMatrix.count) break
      position.set(point.x, point.y, point.z)
      lureScale.set(point.size, point.size * (point.stretch ?? 1), point.size)
      matrix.compose(position, quaternion.identity(), lureScale)
      lures.setMatrixAt(lureCount, matrix)
      lures.setColorAt(lureCount, glowColor(point.color))
      lureCount++
    }
    for (const shape of SILHOUETTES) batches[shape].commit(order[shape])
    // 水母的批次只在水里真有水母时才画：别的时候不占那一次绘制。
    batches.jellyfish.mesh.visible = order.jellyfish > 0
    lures.count = lureCount
    lures.visible = lureCount > 0
    lures.instanceMatrix.needsUpdate = true
    if (lures.instanceColor) lures.instanceColor.needsUpdate = true
  }

  update(0, null, { night: false, rain: false })
  return {
    group,
    fish: fish as readonly Readonly<Fish>[],
    update,
  }
}
