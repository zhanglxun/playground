import type { FishCatalog, FishLook, FishingRarity } from '../../shared/boatFishing'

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

/** 只在某种条件下才咬钩（也只在那时候出现在水里）。 */
export type FishCondition = 'night' | 'rain'

/** 此刻的昼夜和天气，由世界每帧从 `SceneManager` 写的环境里读出来交给钓鱼会话。 */
export interface FishingConditions {
  night: boolean
  rain: boolean
}

export interface FishSpecies {
  id: string
  name: string
  rarity: FishingRarity
  sizeCm: readonly [number, number]
  /** 挣扎力度：越大张力涨得越快、挣扎越久。 */
  strength: number
  /** 各水域里的出现权重；不出现的水域写 0。 */
  zones: Readonly<Record<FishingZone, number>>
  condition?: FishCondition
  look: FishLook
  /** 出没提示（图鉴里未钓到时显示）。 */
  hint: string
}

/**
 * 首版 10 种（2026-10-27 用户定）：按辨识度排，前两种是招牌——蝠鲼、翻车鲀。
 * 普通 5、少见 3、稀有 2；每个水域 3～5 种；狮子鱼只在夜里、翻车鲀只在雨天。
 * 原来阶段 D 的金鲳、珊瑚石斑辨识度一般，换掉（没进过存档）。
 */
export const FISH_SPECIES: readonly FishSpecies[] = [
  {
    id: 'manta-ray',
    name: '蝠鲼',
    rarity: 'rare',
    sizeCm: [180, 420],
    strength: 1.35,
    zones: { shallow: 0, reef: 0, drop: 0.3, open: 1.2 },
    look: {
      shape: 'ray',
      proportions: [1, 1, 1],
      color: '#2b3440',
      accent: '#eeeae0',
      pattern: 'back',
    },
    hint: '外海的大影子，扇着翼滑过去。',
  },
  {
    id: 'ocean-sunfish',
    name: '翻车鲀',
    rarity: 'rare',
    sizeCm: [90, 220],
    strength: 1.25,
    zones: { shallow: 0, reef: 0, drop: 1, open: 1.4 },
    condition: 'rain',
    look: {
      shape: 'disc',
      proportions: [1, 1, 1],
      color: '#9fb0bb',
      accent: '#dfe6ea',
      pattern: 'back',
    },
    hint: '下雨天浮到断崖外的水面上。',
  },
  {
    id: 'clownfish',
    name: '小丑鱼',
    rarity: 'common',
    sizeCm: [6, 11],
    strength: 0.45,
    zones: { shallow: 9, reef: 3, drop: 0, open: 0 },
    look: {
      shape: 'fish',
      proportions: [0.75, 1.1, 1.1],
      color: '#f07a2a',
      accent: '#ffffff',
      pattern: 'bands',
      patternCount: 3,
    },
    hint: '浅滩的珊瑚丛边上。',
  },
  {
    id: 'porcupine-puffer',
    name: '刺鲀',
    rarity: 'uncommon',
    sizeCm: [18, 40],
    strength: 0.8,
    zones: { shallow: 3, reef: 4, drop: 0, open: 0 },
    look: {
      shape: 'fish',
      proportions: [0.85, 1.3, 1.3],
      color: '#d2bd84',
      accent: '#5a4630',
      pattern: 'spots',
      patternCount: 5,
      inflates: true,
    },
    hint: '慢吞吞地在浅水里转悠。',
  },
  {
    id: 'lionfish',
    name: '狮子鱼',
    rarity: 'uncommon',
    sizeCm: [20, 38],
    strength: 0.9,
    zones: { shallow: 0, reef: 4, drop: 3, open: 0 },
    condition: 'night',
    look: {
      shape: 'fish',
      proportions: [0.95, 1.15, 1],
      color: '#f1e6da',
      accent: '#b8402f',
      pattern: 'bands',
      patternCount: 7,
      fins: 'fan',
    },
    hint: '天黑以后才从礁石缝里出来。',
  },
  {
    id: 'moorish-idol',
    name: '镰鱼',
    rarity: 'common',
    sizeCm: [12, 22],
    strength: 0.55,
    zones: { shallow: 1, reef: 6, drop: 0, open: 0 },
    look: {
      shape: 'fish',
      proportions: [0.7, 1.9, 0.7],
      color: '#f4f0e2',
      accent: '#1c1c1c',
      tail: '#f2c94c',
      pattern: 'bands',
      patternCount: 2,
      fins: 'filament',
    },
    hint: '礁坪上成对游，背鳍拖一根长丝。',
  },
  {
    id: 'blue-tang',
    name: '蓝倒吊',
    rarity: 'common',
    sizeCm: [12, 28],
    strength: 0.6,
    zones: { shallow: 2, reef: 7, drop: 0, open: 0 },
    look: {
      shape: 'fish',
      proportions: [0.9, 1.45, 0.8],
      color: '#2f6fd6',
      accent: '#16233f',
      tail: '#f2c94c',
      pattern: 'back',
    },
    hint: '礁坪上一小群宝蓝色。',
  },
  {
    id: 'mahi-mahi',
    name: '鬼头刀',
    rarity: 'uncommon',
    sizeCm: [60, 140],
    strength: 1.05,
    zones: { shallow: 0, reef: 0, drop: 3, open: 4 },
    look: {
      shape: 'fish',
      proportions: [1.45, 1, 0.8],
      color: '#7cc04a',
      accent: '#2f8fd6',
      tail: '#e8c547',
      pattern: 'spots',
      patternCount: 6,
    },
    hint: '断崖外追着沙丁鱼群。',
  },
  {
    id: 'silver-sardine',
    name: '银带沙丁鱼',
    rarity: 'common',
    sizeCm: [10, 20],
    strength: 0.4,
    zones: { shallow: 0, reef: 0, drop: 6, open: 6 },
    look: {
      shape: 'fish',
      proportions: [1.15, 0.7, 0.8],
      color: '#c9d6dc',
      accent: '#3a78a8',
      pattern: 'back',
    },
    hint: '深水里一大群银光。',
  },
  {
    id: 'blue-stripe-damsel',
    name: '蓝纹雀鲷',
    rarity: 'common',
    sizeCm: [6, 12],
    strength: 0.45,
    zones: { shallow: 8, reef: 6, drop: 0, open: 0 },
    look: {
      shape: 'fish',
      proportions: [0.7, 1.05, 0.9],
      color: '#3f9fe3',
      accent: '#1d5fa8',
      pattern: 'back',
    },
    hint: '浅水里到处都是的小蓝鱼。',
  },
]

/** 这种鱼此刻能不能出现（条件鱼只在夜里/雨天）。 */
export function speciesActive(species: FishSpecies, conditions: FishingConditions): boolean {
  if (species.condition === 'night') return conditions.night
  if (species.condition === 'rain') return conditions.rain
  return true
}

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

const DAYTIME: FishingConditions = { night: false, rain: false }

/**
 * 按水域、是否完美抛竿和此刻的昼夜天气挑一种鱼；`roll` 是 [0, 1) 的随机数。
 * 条件鱼（狮子鱼、翻车鲀）不在它的条件下时权重为 0。
 */
export function pickSpecies(
  zone: FishingZone,
  perfect: boolean,
  roll: number,
  conditions: FishingConditions = DAYTIME,
): FishSpecies {
  const weights = FISH_SPECIES.map((species) =>
    speciesActive(species, conditions)
      ? species.zones[zone] *
        (perfect && species.rarity === 'rare' ? FISHING_TUNING.perfectRareBoost : 1)
      : 0,
  )
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  let threshold = roll * total
  for (let i = 0; i < FISH_SPECIES.length; i++) {
    threshold -= weights[i]!
    if (threshold < 0 && weights[i]! > 0) return FISH_SPECIES[i]!
  }
  return FISH_SPECIES[weights.findIndex((weight) => weight > 0)]!
}

const ZONE_ORDER: readonly FishingZone[] = ['shallow', 'reef', 'drop', 'open']
const CONDITION_LABELS: Record<FishCondition, string> = { night: '只在夜里', rain: '只在雨天' }

/** 图鉴目录：从浅到深按水域分页，每种鱼放在出现权重最大的那片水域。 */
export const FISH_CATALOG: FishCatalog = {
  pages: ZONE_ORDER.map((zone) => ({
    label: ZONE_LABELS[zone],
    entries: FISH_SPECIES.filter((species) => primaryZone(species) === zone).map((species) => ({
      id: species.id,
      name: species.name,
      rarity: species.rarity,
      look: species.look,
      hint: species.hint,
      habitats: ZONE_ORDER.filter((candidate) => species.zones[candidate] > 0)
        .sort((a, b) => species.zones[b] - species.zones[a])
        .map((candidate) => ZONE_LABELS[candidate]),
      ...(species.condition ? { conditionLabel: CONDITION_LABELS[species.condition] } : {}),
    })),
  })).filter((page) => page.entries.length > 0),
}

function primaryZone(species: FishSpecies): FishingZone {
  return ZONE_ORDER.reduce((best, zone) =>
    species.zones[zone] > species.zones[best] ? zone : best,
  )
}
