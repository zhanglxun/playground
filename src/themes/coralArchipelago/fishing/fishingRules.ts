import type { FishingRarity } from '../../shared/boatFishing'

/**
 * 珊瑚群岛钓鱼的全部数据：水域、鱼种、手感参数。
 *
 * 手感（力度条、咬钩窗口、张力曲线）**只能靠试玩调**，单测守不住——所以全部集中
 * 在 `FISHING_TUNING` 一处，改数字不用碰状态机。规划 §6.3、阶段 D。
 */

export type FishingZone = 'shallow' | 'reef' | 'drop' | 'open'

/** 按钓点中心的海床深度分区（与海床配色的分层一致，见 `seabedColor`）。 */
export function fishingZoneAt(seabedY: number): FishingZone {
  const depth = -seabedY
  if (depth < 1.5) return 'shallow'
  if (depth < 3.2) return 'reef'
  if (depth < 6.2) return 'drop'
  return 'open'
}

export const ZONE_LABELS: Record<FishingZone, string> = {
  shallow: '沙晕浅滩',
  reef: '礁坪',
  drop: '断崖边',
  open: '外海',
}

export interface FishSpecies {
  id: string
  name: string
  rarity: FishingRarity
  color: string
  sizeCm: readonly [number, number]
  /** 挣扎力度：越大张力涨得越快、挣扎越久。 */
  strength: number
  /** 各水域里的出现权重；不出现的水域写 0。 */
  zones: Readonly<Record<FishingZone, number>>
}

/**
 * 阶段 D 的三种鱼：先把一竿的手感做对，用户认可后阶段 G 扩到 10 种。
 * 普通 / 少见 / 稀有各一，水域从浅到深错开，玩家换个地方钓就能钓到别的鱼。
 */
export const FISH_SPECIES: readonly FishSpecies[] = [
  {
    id: 'blue-stripe-damsel',
    name: '蓝纹雀鲷',
    rarity: 'common',
    color: '#4aa8e0',
    sizeCm: [9, 18],
    strength: 0.6,
    zones: { shallow: 10, reef: 6, drop: 1, open: 0 },
  },
  {
    id: 'golden-pompano',
    name: '金鲳',
    rarity: 'uncommon',
    color: '#f2c14e',
    sizeCm: [24, 46],
    strength: 0.85,
    zones: { shallow: 1, reef: 4, drop: 5, open: 3 },
  },
  {
    id: 'coral-grouper',
    name: '珊瑚石斑',
    rarity: 'rare',
    color: '#e2574c',
    sizeCm: [38, 78],
    strength: 1.15,
    zones: { shallow: 0, reef: 0.6, drop: 2.2, open: 1.6 },
  },
]

export const RARITY_LABELS: Record<FishingRarity, string> = {
  common: '普通',
  uncommon: '少见',
  rare: '稀有',
}

export const FISHING_TUNING = {
  /** 钓点涟漪圈半径。 */
  spotRadius: 3.5,
  /** 小艇离钓点中心多近、多慢才能抛竿。 */
  readyDistance: 7.5,
  readySpeed: 0.4,
  /** 同时存在的钓点数、每个钓点有几条鱼、钓点多久不钓会换地方（秒）。 */
  activeSpots: 4,
  fishPerSpot: 2,
  spotLifetime: 150,
  /** 抛竿最远距离：力度 1 = 抛出这么远。 */
  castReach: 9,
  /** 力度最小值：船就停在圈心上时也得把饵抛出去一点。 */
  minPower: 0.15,
  /**
   * 力度条往返一趟的秒数。2026-10-27 试玩反馈「太快，控制不到绿色区域」：1.6 → 2.8，
   * 绿色段同时放宽一点（`perfectRadius` 1.1 → 1.3），游标穿过绿段约 0.45 秒。
   */
  powerPeriod: 2.8,
  /** 落点离圈心多近算「完美抛竿」。 */
  perfectRadius: 1.3,
  /** 完美抛竿：等鱼更快、咬钩窗口更宽、稀有鱼权重更高。 */
  perfectWaitScale: 0.65,
  perfectRareBoost: 1.6,
  /** 等鱼：真咬钩前的秒数区间、假咬次数上限、假咬时长、真咬窗口。 */
  waitSeconds: [2.5, 6] as const,
  maxNibbles: 2,
  nibbleSeconds: 0.35,
  biteWindow: 1.2,
  perfectBiteWindow: 1.5,
  /** 咬钩后这么多秒内提竿算「完美提竿」：收线进度先拿一截，第一次挣扎来得晚一些。 */
  strikePerfectSeconds: 0.45,
  strikeHeadStart: 0.12,
  strikeStruggleDelay: 0.8,
  /**
   * 收线：按住时进度/秒（一条鱼约 4.8 秒收满）；挣扎时打折。
   * 2026-10-27 第二轮试玩「试了几次都没成功」：原来 0.15，而且光按住不松手 6.2 秒就断线、
   * 收满却要 6.7 秒——不松手必断。改成只有鱼冲的时候张力才会涨。
   */
  reelRate: 0.21,
  struggleReelPenalty: 0.55,
  /**
   * 张力：鱼不挣扎时按住收线，张力停在 `tensionHold` 这一档（绷着但安全），以 `tensionSettle`
   * 的速度靠过去——光按住 F 永远不会断线。鱼冲时额外上涨（乘鱼的力度）；松手回落。
   */
  tensionHold: 0.3,
  tensionSettle: 1.5,
  struggleTensionRise: 0.8,
  tensionFall: 0.55,
  /** 松手且鱼在挣扎时，进度被拉回多少/秒（乘鱼的力度）。 */
  slackLoss: 0.05,
  /**
   * 挣扎时鱼往画面左或右冲。往反方向拉竿（按住 A/← 或 D/→）就是「顶住」：
   * 挣扎带来的张力只涨这么多倍、收线几乎不打折、松手也不被拖回；
   * 顺着鱼的方向拉反而张力涨得更快。
   */
  counterTensionScale: 0.25,
  counterReelPenalty: 0.15,
  wrongWayTensionScale: 1.4,
  /** 挣扎的间隔与持续（秒，持续再乘鱼的力度）。 */
  struggleGap: [1.2, 2.8] as const,
  struggleLength: [0.6, 1.2] as const,
  /** 结果卡片自己消失前停留的秒数（玩家也可以直接开船走）。 */
  resultSeconds: 8,
} as const

/** 按水域（和是否完美抛竿）挑一种鱼；`roll` 是 [0, 1) 的随机数。 */
export function pickSpecies(zone: FishingZone, perfect: boolean, roll: number): FishSpecies {
  const weights = FISH_SPECIES.map(
    (species) =>
      species.zones[zone] *
      (perfect && species.rarity === 'rare' ? FISHING_TUNING.perfectRareBoost : 1),
  )
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  let threshold = roll * total
  for (let i = 0; i < FISH_SPECIES.length; i++) {
    threshold -= weights[i]!
    if (threshold < 0 && weights[i]! > 0) return FISH_SPECIES[i]!
  }
  return FISH_SPECIES[weights.findIndex((weight) => weight > 0)]!
}
