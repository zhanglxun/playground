import type { VillageItem } from './whaleIsleLayout'
import { SPRING, backShore, frontShore } from './whaleIsleTerrain'

/**
 * 渔村以外的四处生活场景：林间温泉、灯塔岬、西滩营地、东岬潮池。
 *
 * 每处只讲一件事，彼此隔开一大片空草地——那是留给玩家的。坐标约定同 `whaleIsleLayout.ts`。
 */

/** 面朝另一个点的朝向角。 */
const towards = (s: number, n: number, ts: number, tn: number) => Math.atan2(ts - s, tn - n)
/** 离水线 `inland` 远的沙滩点。 */
const beach = (s: number, inland: number) => [s, frontShore(s) - inland] as const

// —— 林间温泉 ——
/** 汤池：中心 `(s, n)`，半径是世界单位。 */
export const POOL = { s: SPRING.s + 3.4, n: SPRING.n + 0.3, rx: 5.6, rz: 3.9, lift: 0.42 } as const
export const POOL_Y = SPRING.height + POOL.lift
/** 池沿在角度 `a` 处的相对半径：圆润但不是标准椭圆。 */
export const poolEdge = (a: number) => 1 + 0.09 * Math.sin(a * 2 + 0.7) + 0.05 * Math.sin(a * 3)

const BATHER_CUT = 1.05
const bather = (a: number, scale = 1.3): VillageItem => {
  const reach = 0.76
  return {
    model: 'bather',
    s: POOL.s + (Math.cos(a) * POOL.rx * reach) / 1.5,
    n: POOL.n + (Math.sin(a) * POOL.rz * reach) / 1.5,
    turn: Math.atan2(-Math.cos(a), -Math.sin(a)),
    scale,
    y: POOL_Y - BATHER_CUT * scale - 0.04,
  }
}
export const STEPS = { s: SPRING.s + 4.4, n: -9.5 } as const

export const SPRING_ITEMS: readonly VillageItem[] = [
  { model: 'bathhouse', s: SPRING.s - 5.6, n: SPRING.n - 1.2, turn: 0.32, scale: 0.82 },
  { model: 'stoneSteps', s: STEPS.s, n: STEPS.n, turn: 0, scale: 2, y: 3.16 },
  // 池沿的石头：大小错开，正对台阶留一个下水的口。
  ...Array.from({ length: 17 }, (_, i): VillageItem => {
    const a = Math.PI * 0.62 + (i / 16) * Math.PI * 1.78
    const reach = poolEdge(a) * 1.03
    const size = 0.62 + ((i * 7) % 5) * 0.09 + (Math.sin(a) < -0.4 ? 0.22 : 0)
    return {
      model: 'boulder',
      s: POOL.s + (Math.cos(a) * POOL.rx * reach) / 1.5,
      n: POOL.n + (Math.sin(a) * POOL.rz * reach) / 1.5,
      turn: a * 2.3 + i,
      scale: size,
      y: SPRING.height - 0.32,
    }
  }),
  bather(-2.2),
  bather(-0.75, 1.24),
  bather(2.5, 1.28),
  { model: 'umbrella', s: SPRING.s - 1.9, n: SPRING.n + 3.1, turn: 0.3, scale: 4.4 },
  { model: 'teaBench', s: SPRING.s - 1.9, n: SPRING.n + 3, turn: 0.1, scale: 1.6 },
  { model: 'bucket', s: SPRING.s - 0.2, n: SPRING.n + 2.6, turn: 0.7, scale: 1.7 },
  { model: 'bucket', s: SPRING.s + 7.6, n: SPRING.n + 2.2, turn: 2, scale: 1.6 },
  { model: 'basin', s: SPRING.s - 4.6, n: SPRING.n + 3.4, turn: -0.4, scale: 1.7 },
  { model: 'bambooFence', s: SPRING.s + 0.4, n: SPRING.n - 3.9, turn: 0.18, scale: 1.7 },
  { model: 'bambooFence', s: SPRING.s + 2.7, n: SPRING.n - 4.2, turn: 0.02, scale: 1.7 },
  { model: 'bambooFence', s: SPRING.s + 5, n: SPRING.n - 4, turn: -0.18, scale: 1.7 },
]
export const ANDONS: readonly VillageItem[] = [
  { model: 'andon', s: STEPS.s - 1.9, n: STEPS.n + 1.9, scale: 1.9, y: 3.2 },
  { model: 'andon', s: STEPS.s + 1.9, n: STEPS.n + 1.9, scale: 1.9, y: 3.2 },
  { model: 'andon', s: SPRING.s - 0.7, n: SPRING.n - 2.2, turn: 0.3, scale: 1.9 },
  { model: 'andon', s: SPRING.s + 8.3, n: SPRING.n + 0.2, turn: -0.3, scale: 1.9 },
]

// —— 灯塔岬：守塔人的小院 ——
export const SHED = { s: 44.6, n: -3.4, radius: 5 } as const
export const PLOTS: readonly (readonly [number, number, number])[] = [
  [42.6, 3.4, 0.12],
  [42.3, 6.6, 0.12],
]
export const CAPE_ITEMS: readonly VillageItem[] = [
  { model: 'shed', ...SHED, turn: 0.22, scale: 1.35 },
  { model: 'firewood', s: 41.5, n: -3.2, turn: 0.22, scale: 1.5 },
  { model: 'washing', s: 48.8, n: -4.4, turn: -0.35, scale: 1.25 },
  ...PLOTS.map(([s, n, turn]): VillageItem => ({
    model: 'vegetables',
    s,
    n,
    turn,
    scale: 1.05,
    y: 3.3,
  })),
  { model: 'railFence', s: 40.7, n: 2.6, turn: Math.PI / 2 + 0.12, scale: 1.25 },
  { model: 'railFence', s: 40.5, n: 4.3, turn: Math.PI / 2 + 0.12, scale: 1.25 },
  { model: 'railFence', s: 40.3, n: 6, turn: Math.PI / 2 + 0.12, scale: 1.25 },
  { model: 'railFence', s: 41.2, n: 8.4, turn: 0.12, scale: 1.25 },
  { model: 'railFence', s: 42.9, n: 8.7, turn: 0.12, scale: 1.25 },
  { model: 'beehive', s: 38.2, n: -4.6, turn: 0.3, scale: 2.1 },
  { model: 'beehive', s: 37, n: -5.4, turn: 0.1, scale: 2.1 },
  { model: 'beehive', s: 35.7, n: -5, turn: -0.2, scale: 2.1 },
  { model: 'keeper', s: 49, n: 8.4, turn: 0.75, scale: 1.35 },
  { model: 'signpost', s: 17.2, n: 1.4, turn: 0.2, scale: 1.6 },
]

// —— 西滩：露营的人，和玩沙子的孩子 ——
const FIRE = beach(-38.6, 7)
const byFire = (a: number, model: 'logBench' | 'camper', reach: number): VillageItem => {
  const s = FIRE[0] + Math.cos(a) * reach,
    n = FIRE[1] + Math.sin(a) * reach
  return { model, s, n, turn: towards(s, n, ...FIRE), scale: model === 'camper' ? 1.3 : 1.25 }
}
const CASTLE = beach(-26.4, 4.6)
export const WEST_ITEMS: readonly VillageItem[] = [
  { model: 'campfire', s: FIRE[0], n: FIRE[1], scale: 1.5 },
  byFire(-2.7, 'logBench', 2.5),
  byFire(-0.5, 'logBench', 2.5),
  byFire(-2.5, 'camper', 2.35),
  byFire(-0.65, 'camper', 2.35),
  { model: 'tent', s: -43.2, n: frontShore(-43.2) - 9.4, turn: 0.55, scale: 2 },
  {
    model: 'tent',
    s: -36,
    n: frontShore(-36) - 11.6,
    turn: -0.3,
    scale: 1.85,
    paint: [0xe0d0b0, 0xe8a27a],
  },
  { model: 'dog', s: -40.9, n: frontShore(-40.9) - 4.6, turn: 1.1, scale: 1.45 },
  { model: 'board', s: -45.4, n: frontShore(-45.4) - 4, turn: 0.9, scale: 1.6 },
  {
    model: 'board',
    s: -46.6,
    n: frontShore(-46.6) - 4.6,
    turn: 0.7,
    scale: 1.6,
    paint: [0xd83828, 0x3f9fb8],
  },
  { model: 'hammock', s: -48.6, n: frontShore(-48.6) - 7, turn: 0.35, scale: 1.45 },
  { model: 'sandcastle', s: CASTLE[0], n: CASTLE[1], turn: 0.2, scale: 2.2 },
  { model: 'kid', s: CASTLE[0] - 1.35, n: CASTLE[1] - 0.2, turn: Math.PI / 2, scale: 1.4 },
  { model: 'parasol', s: -30.2, n: frontShore(-30.2) - 6.4, turn: 0.4, scale: 1.7 },
  { model: 'deckChair', s: -30.9, n: frontShore(-30.9) - 6, turn: 0.15, scale: 1.7 },
  { model: 'deckChair', s: -29.4, n: frontShore(-29.4) - 5.9, turn: -0.1, scale: 1.7 },
  { model: 'parasol', s: -22.6, n: frontShore(-22.6) - 7.2, turn: 1.4, scale: 1.6 },
]

// —— 东岬：退潮后的礁石和潮池 ——
export const TIDE_ITEMS: readonly VillageItem[] = [
  ...(
    [
      [46.6, 2.6, 2.3],
      [51.6, 3, 2.6],
    ] as const
  ).map(([s, inland, scale], i): VillageItem => ({
    model: 'rockPool',
    s,
    n: frontShore(s) - inland,
    turn: i * 1.9,
    scale,
  })),
  { model: 'crab', s: 49, n: frontShore(49) - 3.4, turn: 0.5, scale: 6 },
  { model: 'starfish', s: 48, n: frontShore(48) - 1.8, turn: 0.4, scale: 5.5 },
  {
    model: 'starfish',
    s: 53.4,
    n: frontShore(53.4) - 1.7,
    turn: 1.4,
    scale: 6,
    paint: [0x3058c8, 0xf08a5a],
  },
  {
    model: 'starfish',
    s: -24.4,
    n: frontShore(-24.4) - 1.9,
    scale: 5.5,
    paint: [0x3058c8, 0xf08a5a],
  },
]
/** 岸边的大石头：一簇三块，只放在几个转角，不沿岸铺一圈。`[s, 离水线, 大小]` */
export const HEADLANDS: readonly VillageItem[] = [
  ...(
    [
      [49.4, 0.2, 1.5],
      [58.6, 0.2, 1.9],
      [-53.4, 0.5, 1.6],
    ] as const
  ).flatMap(([s, inland, size], i) =>
    [0, 1, 2].map((k): VillageItem => ({
      model: 'boulder',
      s: s + [0, 1.7, -1.3][k]! * size * 0.8,
      n: frontShore(s) - inland + [0, 0.9, 1.1][k]! * size,
      turn: i * 1.3 + k * 2.1,
      scale: size * [1, 0.62, 0.45][k]!,
    })),
  ),
  ...[-44, -27, -9, 12, 31, 47].flatMap((s, i) =>
    [0, 1, 2].map((k): VillageItem => ({
      model: 'boulder',
      s: s + [0, 2.2, -1.9][k]!,
      n: backShore(s) + [0.3, -0.9, 0.9][k]!,
      turn: i + k * 2.4,
      scale: (1.5 + (i % 3) * 0.35) * [1, 0.7, 0.5][k]!,
    })),
  ),
]
/** 贴着鲸身的藤壶礁。 */
export const REEFS: readonly VillageItem[] = (
  [
    [-46, 7.4, 1.5],
    [-33, 8.6, 1.9],
    [-16, 9, 1.6],
    [38, 8.6, 1.8],
    [48.5, 7.6, 1.5],
  ] as const
).flatMap(([s, out, scale], i) => [
  { model: 'reefRock', s, n: frontShore(s) + out, turn: i * 1.7, scale } as const,
  {
    model: 'reefRock',
    s: s + 2.1,
    n: frontShore(s) + out + 1.2,
    turn: i * 1.1 + 2,
    scale: scale * 0.6,
  } as const,
  { model: 'staghorn', s: s - 1.9, n: frontShore(s) + out + 0.6, turn: i, scale: 1.7 } as const,
])

/** 踩在地上、要给它留保护格的东西。 */
export const PLACES: readonly VillageItem[] = [
  ...SPRING_ITEMS,
  ...ANDONS,
  ...CAPE_ITEMS,
  ...WEST_ITEMS,
  ...TIDE_ITEMS,
]
/** 夜里的暖光池。 */
export const PLACE_LAMPS: readonly (readonly [number, number])[] = [
  ...ANDONS.slice(1).map(({ s, n }) => [s, n] as const),
  [SPRING.s - 5, SPRING.n + 3.4],
  FIRE,
  [SHED.s, SHED.n + 3.4],
]
