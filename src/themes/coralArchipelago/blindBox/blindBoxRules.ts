import {
  BOX_EGGS,
  TOYS,
  TOY_SERIES,
  type BoxEgg,
  type Toy,
  type ToySeries,
  type ToyTier,
} from './toyCatalog'

/**
 * 盲盒的全部数值（规划 1.15.0 §3、§12）：开箱概率、保底、货轮的掉箱限流、开箱仪式的节奏。
 * **只能靠试玩调**，所以集中在这一处，改数字不用碰状态机。改了抽取或节奏就升
 * `FISHING_LOG_REVISION`（`fishingRules.ts`）。
 */
export const BLIND_BOX_TUNING = {
  /** 图鉴里集齐这么多种鱼，货轮开始出现（规划 Q2）。 */
  unlockFish: 15,
  /** 每只箱子：空箱、普通、稀有、隐藏款（金色版）的概率。 */
  odds: { empty: 0.3, common: 0.4, rare: 0.25, hidden: 0.05 },
  /** 连续这么多次空箱后，下一只必不空（规划 Q5）。 */
  pityEmpty: 2,
  /** 还没拿过的玩具（和彩蛋）权重乘这个倍数。 */
  unseenBoost: 3,
  /**
   * 抽中某个稀有度以后，三个系列的权重（规划 §3.4：三系列等权）。某个系列没有这一档的玩具
   * （mecha 系列没有隐藏款）就在剩下的系列里分。
   */
  seriesWeights: { mecha: 1, car: 1, dino: 1, space: 0 } as Record<ToySeries, number>,

  // —— 货轮的掉箱限流（2026-11-06 用户决策 §12.1）——
  /** 货轮到达时水里漂着几只。 */
  initialFloating: 3,
  /** 水里同时最多几只。 */
  floatCap: 4,
  /** 水里不满时，隔多少秒从甲板掉一只（每次在区间里随机）。 */
  dropInterval: [70, 110] as const,
  /** 甲板库存：掉完以后货轮鸣笛离开（水里剩下的箱子留在原地，到寿命才沉）。 */
  deckStock: 12,
  /** 离开多少分钟后装满货回来。 */
  restockMinutes: 10,
  /** 每开一只之后的全局冷却（秒），防连点。 */
  openCooldown: 6,

  // —— 落水的箱子（第二轮：和船分离，是世界里独立的漂浮物）——
  /** 没人捞的箱子漂多少秒后沉下去（沉了就让出水里的名额）。 */
  floatLifetime: 240,
  /** 沉下去的那几秒（淡出 + 冒泡）。 */
  sinkSeconds: 1.6,
  /** 落水那一下往船外侧的初速度（单位/秒），以及带上船速的几成。 */
  dropKick: 1.4,
  dropCarry: 0.3,
  /** 水的阻力：初速度每秒衰减到 e^-k。 */
  waterDrag: 1.1,
  /** 之后只剩很慢的海流漂移（单位/秒，每只箱子在区间里随机一个方向和速度）。 */
  driftSpeed: [0.05, 0.15] as const,

  // —— 货轮的漂移 ——
  /** 沿环线走一圈的秒数（约 10 分钟一圈）。 */
  loopSeconds: 600,
  /** 驶离 / 驶回的秒数，以及这段时间往外开多远（开出硬边界就看不见了）。 */
  sailSeconds: 30,
  sailDistance: 95,
  /**
   * 小艇在货轮这么近、正在**钓鱼**时，货轮暂停漂移（掉箱计时照走）。第二轮：捞箱子不再
   * 让货轮停（箱子已经和船分开了）。
   */
  pauseRadius: 25,
  /** 重叠时每秒把小艇往外推多远（轻推，不弹）。 */
  pushSpeed: 4,
  /** 汽笛之后目标条指向货轮多少秒（开到 30 以内就不再指）。 */
  guideSeconds: 120,
  guideReachedDistance: 30,
  /** 货轮航行时船头波、船尾白沫的最大长度（按船速比例缩放，停下来就收掉）。 */
  wakeLength: 22,

  // —— 捞箱子（第二轮：抓钩 + 大圈 + 自动靠泊）——
  /** 抓钩够得着的距离：这个圈里最近的箱子可以捞。 */
  hookReach: 22,
  /** 小艇比这快就先不让捞（提示「慢一点」）。 */
  hookMaxSpeed: 3,
  /** 拉箱途中箱子离小艇超过这么远，绳子断开，箱子回到水里。 */
  hookBreakDistance: 30,
  /** 收绳把箱子沿水面拖过来的速度（单位/秒）。 */
  pullSpeed: 9,
  /** 收绳至少这么多秒：离得近也要拉一小会儿，面板上的进度条才看得清。 */
  pullMinSeconds: 2.2,
  /** 靠泊点：小艇右舷外这么远（跟着小艇走）。 */
  dockOffset: 3.2,
  /**
   * 开箱的节奏（秒）：先收线（只有正在钓鱼时）→ 收竿换抓钩 → 甩出去钩住 →（拖到船边，按
   * 距离）→ 中央仪式：越转越快 → 炸开 → 玩具升起 → 卡片（等「收下」，最多 `card` 秒）。
   * `unstow` 是换回鱼竿的秒数（和仪式重叠）。
   */
  stages: {
    retract: 0.6,
    stow: 0.45,
    hook: 0.55,
    spin: 2.6,
    burst: 0.45,
    reveal: 1.6,
    card: 45,
    unstow: 0.4,
  },
  /** 甲板上的箱子滑出、落水的秒数。 */
  dropSeconds: 1.6,
  /** 直升机空投的补给箱带伞下降的秒数（规划 1.16.0）。 */
  airdropSeconds: 6,
  /** 降落伞落到水面以后瘪下去、消失的秒数。 */
  chuteCollapseSeconds: 4,

  // —— 跟船钓点 ——
  /** 跟船钓点有几个、每个几条鱼、钓空后多久补上。 */
  freighterSpots: 3,
  freighterSpotFish: 4,
  freighterSpotRespawn: 60,
}

export type BlindBoxTuning = typeof BLIND_BOX_TUNING

export type BoxTier = 'empty' | ToyTier

export type BoxDraw = { kind: 'toy'; toy: Toy } | { kind: 'empty'; egg: BoxEgg }

/** 连续空箱的次数（保底用）。存在本机（`blindBoxStore`），刷新接着算。 */
export interface BoxLuck {
  emptyStreak: number
}

const TIERS: readonly BoxTier[] = ['empty', 'common', 'rare', 'hidden']

function pick<T>(items: readonly T[], weights: readonly number[], roll: number): T {
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  let left = roll * total
  for (let i = 0; i < items.length; i++) {
    if (weights[i]! <= 0) continue
    left -= weights[i]!
    if (left < 0) return items[i]!
  }
  return items[weights.findIndex((weight) => weight > 0)]!
}

/** 这一只箱子是哪一档（空 / 普通 / 稀有 / 隐藏款）；保底到了就不抽空箱。 */
export function drawTier(
  roll: number,
  luck: BoxLuck,
  tuning: Pick<BlindBoxTuning, 'odds' | 'pityEmpty'> = BLIND_BOX_TUNING,
): BoxTier {
  const pity = luck.emptyStreak >= tuning.pityEmpty
  return pick(
    TIERS,
    TIERS.map((tier) => (pity && tier === 'empty' ? 0 : tuning.odds[tier])),
    roll,
  )
}

/**
 * 开一只箱子（`random` 抽三个数：档位、系列或彩蛋、件）。`owned` 是图鉴里已有的玩具和彩蛋 id：
 * 没拿过的权重乘 `unseenBoost`。会更新 `luck.emptyStreak`。
 */
export function drawBox(
  random: () => number,
  luck: BoxLuck,
  owned: ReadonlySet<string>,
  tuning: BlindBoxTuning = BLIND_BOX_TUNING,
  /** 空投补给箱：保底不空，也不影响（不重置、不累加）连续空箱的计数。 */
  guaranteed = false,
): BoxDraw {
  if (!guaranteed) return drawBoxInner(random, luck, owned, tuning)
  const saved = luck.emptyStreak
  luck.emptyStreak = Math.max(saved, tuning.pityEmpty)
  try {
    return drawBoxInner(random, luck, owned, tuning)
  } finally {
    luck.emptyStreak = saved
  }
}

function drawBoxInner(
  random: () => number,
  luck: BoxLuck,
  owned: ReadonlySet<string>,
  tuning: BlindBoxTuning,
): BoxDraw {
  const tier = drawTier(random(), luck, tuning)
  const boost = (id: string) => (owned.has(id) ? 1 : tuning.unseenBoost)
  if (tier === 'empty') {
    luck.emptyStreak += 1
    random() // 和玩具那一路用同样多的随机数，固定种子下好对照。
    const egg = pick(BOX_EGGS, BOX_EGGS.map((egg) => boost(egg.id)), random())
    return { kind: 'empty', egg }
  }
  luck.emptyStreak = 0
  const series = TOY_SERIES.filter((one) => TOYS.some((toy) => toy.series === one && toy.tier === tier))
  const chosen = pick(series, series.map((one) => tuning.seriesWeights[one]), random())
  const pool = TOYS.filter((toy) => toy.series === chosen && toy.tier === tier)
  const toy = pick(pool, pool.map((one) => boost(one.id)), random())
  return { kind: 'toy', toy }
}

/** 一次开箱的结果交给界面和存档（`collection_entries`：玩具 `toys`，彩蛋 `boxeggs`）。 */
export const drawTierOf = (draw: BoxDraw): BoxTier => (draw.kind === 'empty' ? 'empty' : draw.toy.tier)

/** 发射回收舱里开出来的航天玩具（规划 1.16.0 R3）：保底不空，只在航天系列里抽，没拿过的权重乘 `unseenBoost`。 */
export const CAPSULE_ODDS = { common: 0.6, rare: 0.32, hidden: 0.08 } as const

export function drawCapsule(
  random: () => number,
  owned: ReadonlySet<string>,
  tuning: Pick<BlindBoxTuning, 'unseenBoost'> = BLIND_BOX_TUNING,
): BoxDraw {
  const tiers = ['common', 'rare', 'hidden'] as const
  const tier = pick(tiers, tiers.map((one) => CAPSULE_ODDS[one]), random())
  const pool = TOYS.filter((toy) => toy.series === 'space' && toy.tier === tier)
  const toy = pick(pool, pool.map((one) => (owned.has(one.id) ? 1 : tuning.unseenBoost)), random())
  return { kind: 'toy', toy }
}
