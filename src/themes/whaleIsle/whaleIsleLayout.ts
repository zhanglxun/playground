import { smoothstep } from '../shared/proceduralMath'
import type { VillageModel } from './villageModels'
import {
  GROUND_Y,
  LOBES,
  MAX_STAGE,
  frontShore,
  isleHeight,
  shoreDistance,
  type Footprint,
} from './whaleIsleTerrain'
import { PLACES, PLACE_LAMPS, SHED, SPRING_ITEMS, STEPS, TIDE_ITEMS } from './whaleIslePlaces'
import { PLAN_RADIUS, WHALE_SCALE, planToWorld } from './whaleShape'

/**
 * 岛上预置物的位置：建模、地面上色和占地保护格读同一份。
 *
 * 坐标是 `(s, n)`（沿鲸背、横向，放大前）；`turn` 是在"正面朝海湾"的基础上再转多少（弧度）。
 */
export interface VillageItem {
  model: VillageModel
  s: number
  n: number
  turn?: number
  scale?: number
  /** 世界高度；缺省贴地。 */
  y?: number
  /** 墙面换色（同一个棚子刷成不同颜色）。 */
  paint?: readonly [match: number, to: number]
}

/** 码头中线的 s；村子的主路、鲸骨门、栈桥都对着它。 */
export const PIER_S = 13
/** 栈桥桥面高度。 */
export const DECK_Y = 2.05

/** 垫高的木平台：`[s, n, 宽, 深, 高, 转角]`，宽深高是世界单位。村子的高低错落从这里来。 */
export const TERRACES: readonly (readonly [number, number, number, number, number, number])[] = [
  [6.2, 14.6, 8.4, 8.6, 2.2, 0.18],
  [29.6, 22.4, 8, 7.6, 1.5, -0.42],
]
/** 架在水上的平台：`[s, n, 宽, 深]`，桥面同 {@link DECK_Y}。 */
export const WATER_DECKS: readonly (readonly [number, number, number, number])[] = [
  [2.6, 44, 9.4, 9.4],
  [23.6, 45.5, 9, 9],
  [PIER_S, 50.6, 10.5, 6.5],
]
/** 栈桥：`(s, n)` 折线。 */
export const BOARDWALKS: readonly (readonly (readonly [number, number])[])[] = [
  [
    [PIER_S, frontShore(PIER_S) - 5.2],
    [PIER_S, 49],
  ],
  [
    [PIER_S, 41.5],
    [4.6, 43.4],
  ],
  [
    [PIER_S, 46],
    [21.6, 46],
  ],
]

const MINT = 0xa8c8c8
/** 会占地的房子。五种房型、七座，没有两座朝向和高度相同。 */
export const HOUSES: readonly (VillageItem & { radius: number })[] = [
  { model: 'plate', s: 6.2, n: 14.2, turn: 0.18, scale: 1.3, y: 5.4, radius: 6 },
  { model: 'porch', s: 21.4, n: 13.2, turn: -0.2, scale: 0.92, radius: 6.2 },
  { model: 'thatch', s: -2.6, n: 22.4, turn: 0.46, scale: 1.2, radius: 5.6 },
  { model: 'shack', s: 29.6, n: 22, turn: -0.42, scale: 1.15, y: 4.7, radius: 5.8 },
  { model: 'hut', s: -8.6, n: 29.6, turn: 0.62, scale: 1.15, radius: 4.6, paint: [MINT, 0xf0b8a0] },
]
export const WATER_HOUSES: readonly VillageItem[] = [
  { model: 'shack', s: 2.2, n: 43.2, turn: 0.32, scale: 1.18, y: DECK_Y },
  { model: 'hut', s: 24, n: 44.8, turn: -0.3, scale: 1.22, y: DECK_Y - 0.7 },
]

/** 过日子的东西和人。 */
export const LIFE: readonly VillageItem[] = [
  // 码头头上：鱼市。
  { model: 'stall', s: 17.4, n: 22.6, turn: -0.5, scale: 1.2 },
  { model: 'crate', s: 15.6, n: 25.4, turn: 0.4, scale: 1.7 },
  { model: 'crate', s: 16.3, n: 26.2, turn: -0.3, scale: 1.7 },
  { model: 'barrel', s: 20.4, n: 22.2, scale: 1.3 },
  { model: 'barrel', s: 20.9, n: 22.9, scale: 1.15 },
  // 左滩：晾网、补网。
  { model: 'netRack', s: -0.6, n: 30, turn: 0.3, scale: 1.75 },
  { model: 'netRack', s: 3, n: 28.8, turn: 0.12, scale: 1.75 },
  { model: 'mender', s: 1.4, n: 31.4, turn: 0.5, scale: 1.3 },
  { model: 'netHeap', s: 2.7, n: 32.1, turn: 0.8, scale: 1.4 },
  { model: 'netHeap', s: -3.6, n: 32.6, turn: 2.1, scale: 1.2 },
  { model: 'pots', s: 5.4, n: 27.9, turn: 0.4, scale: 1.7 },
  { model: 'pots', s: 6.3, n: 28.5, turn: -0.2, scale: 1.55 },
  { model: 'octopus', s: -5.6, n: 27.2, turn: 0.7, scale: 1.5 },
  { model: 'washing', s: -7.4, n: 23.6, turn: 0.5, scale: 1.25 },
  // 右滩：拖上岸的船、抡锤的人。
  { model: 'trawler', s: 33.2, n: 34.2, turn: 0.5, scale: 1.35 },
  { model: 'carpenter', s: 30.7, n: 35.6, turn: 1.75, scale: 1.3 },
  { model: 'barrel', s: 29.7, n: 32.6, scale: 1.3 },
  { model: 'crate', s: 30.4, n: 32, turn: 1, scale: 1.6 },
  { model: 'octopus', s: 25.6, n: 28.6, turn: -0.35, scale: 1.45 },
  // 沙滩上喂海鸥。
  { model: 'feeder', s: 21.2, n: 31.6, turn: 0.5, scale: 1.3 },
  { model: 'gull', s: 22, n: 32.9, turn: -2.4, scale: 1.8 },
  { model: 'gull', s: 23.1, n: 32.1, turn: -1.7, scale: 1.65 },
  // 栈桥尽头：放线的人、网架、灯。
  { model: 'liner', s: 15, n: 51.9, turn: 0.1, scale: 1.3, y: DECK_Y },
  { model: 'gull', s: 10.3, n: 52.1, turn: -0.6, scale: 1.7, y: DECK_Y },
  { model: 'netRack', s: 10.6, n: 50, turn: 0.1, scale: 1.4, y: DECK_Y },
  { model: 'crate', s: 14.9, n: 49.6, turn: 0.2, scale: 1.6, y: DECK_Y },
  { model: 'pots', s: 0.2, n: 45.9, turn: 0.2, scale: 1.5, y: DECK_Y },
  { model: 'barrel', s: 21.9, n: 47.4, scale: 1.2, y: DECK_Y },
  { model: 'rowboat', s: -14.6, n: 36.8, turn: 0.95, scale: 1.7 },
]
/** 灯柱：夜里的暖光池跟着它们走。 */
export const LANTERNS: readonly VillageItem[] = [
  { model: 'lantern', s: 11.2, n: 24.4, turn: 1.5, scale: 1.5 },
  { model: 'lantern', s: 25.6, n: 20, turn: -0.4, scale: 1.5 },
  { model: 'lantern', s: 2.4, n: 24.6, turn: 0.6, scale: 1.5 },
  { model: 'lantern', s: 27.6, n: 31, turn: -0.2, scale: 1.5 },
  { model: 'lantern', s: 11.6, n: 40, turn: 1.6, scale: 1.4, y: DECK_Y },
  { model: 'lantern', s: 16.2, n: 49.4, turn: 0, scale: 1.4, y: DECK_Y },
  { model: 'lantern', s: 5.4, n: 45.6, turn: 0.4, scale: 1.4, y: DECK_Y },
]
/** 潮线：海藻、碎贝、漂流木沿着最后一道浪的位置躺着。 */
export const SHORE_LITTER: readonly VillageItem[] = [
  ...[-44, -37, -29.5, -23, -17.5, -9.6, -4.4, 8.6, 18.6, 25.4, 37.5, 42.5, 47.5].map(
    (s, i): VillageItem => ({
      model: 'wrack',
      s,
      n: frontShore(s) - 1.7 - (i % 3) * 0.5,
      turn: Math.atan((frontShore(s + 1) - frontShore(s - 1)) / -2) + ((i % 3) - 1) * 0.25,
      scale: 2.1 + (i % 4) * 0.22,
    }),
  ),
  { model: 'driftwood', s: -33, n: frontShore(-33) - 3.4, turn: 0.5, scale: 2.2 },
  { model: 'driftwood', s: -11.6, n: frontShore(-11.6) - 2.6, turn: -0.3, scale: 1.8 },
  { model: 'driftwood', s: 40.6, n: frontShore(40.6) - 3, turn: 0.9, scale: 2 },
]
/** 浅湾里的珊瑚：成簇长在露出来的鲸皮上。 */
export const CORALS: readonly VillageItem[] = (
  [
    [5.4, 50.4, 0],
    [20.2, 52, 4],
    [29.8, 50.6, 1],
    [-4.6, 50.4, 2],
    [-12.4, 52, 3],
    [8.4, 55.4, 5],
    [16.8, 55.8, 6],
    [-22.5, 53.4, 7],
    [36, 53, 8],
  ] as const
).flatMap(([s, n, seed]) =>
  (['tableCoral', 'staghorn', 'pillarCoral', 'staghorn'] as const)
    .slice(0, 2 + (seed % 3))
    .map((model, i): VillageItem => ({
      model,
      s: s + Math.cos(seed + i * 2.2) * 1.5,
      n: n + Math.sin(seed + i * 2.2) * 1.3,
      turn: seed * 1.7 + i,
      scale: 1.5 + ((seed * 3 + i * 5) % 4) * 0.22,
      ...(model === 'staghorn' && (seed + i) % 2 ? { paint: [0xf89878, 0xf2a6c4] as const } : {}),
    })),
)

/** 鲸骨门：一排越往海边越矮的肋骨，`[n, 高, 半宽]`（高和半宽是世界单位）。 */
export const RIBS: readonly (readonly [number, number, number])[] = [
  [5.2, 11.4, 5.4],
  [8, 10.6, 5.1],
  [10.8, 9.4, 4.6],
  [13.4, 7.8, 4],
]

/** 沙滩椰树：`[s, n, 高, 弯向]`。 */
export const PALMS: readonly (readonly [number, number, number, number])[] = [
  [-44, 23, 9.4, 1.9],
  [-40.5, 25, 7.6, 1.3],
  [-21, 37.5, 8.6, 1.7],
  [38, 34, 9.2, 1.2],
  [41.5, 31, 7.4, 2],
]

/** 灯塔立在岛的最前端——后来你才知道那是船头。 */
export const LIGHTHOUSE = { s: 55, n: 1.5, scale: 2, radius: 8.4 } as const

/** 夜里地面上的暖光池中心 `(s, n)`。 */
export const VILLAGE_LAMPS: readonly (readonly [number, number])[] = [
  ...HOUSES.map(({ s, n }) => [s, n + 4.6] as const),
  ...LANTERNS.filter(({ y }) => y === undefined).map(({ s, n }) => [s, n] as const),
  [PIER_S, 9.4],
  ...PLACE_LAMPS,
]

/** 村里踩出来的路：鲸骨门 → 栈桥，再分到两边滩上。 */
const LANES: readonly (readonly [number, number, number, number])[] = [
  [PIER_S, 1.5, PIER_S, 29],
  [PIER_S, 23.4, 0, 27.6],
  [PIER_S, 23.4, 27, 27.4],
  // 出村的两条小路：一条去温泉，一条去灯塔。
  [PIER_S, 2, 4, -2.4],
  [4, -2.4, -8, -3.6],
  [-8, -3.6, STEPS.s, -5.4],
  [PIER_S, 2, 24, -0.6],
  [24, -0.6, 36, 0.4],
  [36, 0.4, 47.4, 0.4],
]
export function lanePresence(s: number, n: number): number {
  let best = Infinity
  for (const [s0, n0, s1, n1] of LANES) {
    const ds = s1 - s0,
      dn = n1 - n0
    const t = Math.min(1, Math.max(0, ((s - s0) * ds + (n - n0) * dn) / (ds * ds + dn * dn)))
    best = Math.min(best, Math.hypot(s - s0 - ds * t, n - n0 - dn * t))
  }
  return 1 - smoothstep(best + Math.sin(s * 1.9 + n * 1.3) * 0.18, 1.1, 2)
}

/** 村子范围内不长野花灌木。 */
export const inVillage = (s: number, n: number): boolean =>
  lanePresence(s, n) > 0 ||
  [...HOUSES, SHED].some((h) => Math.hypot(h.s - s, h.n - n) < h.radius / WHALE_SCALE + 0.6) ||
  [...LIFE, ...LANTERNS, ...PLACES].some((item) => Math.hypot(item.s - s, item.n - n) < 1.6)

export function spotToWorld(s: number, n: number): [number, number, number] {
  const [x, z] = planToWorld(s, n)
  return [x, isleHeight(s, n), z]
}

/** 让局部 +z 指向 +n（海湾、镜头一侧）的朝向角。 */
export const facingCove = (s: number, turn = 0) => -s / PLAN_RADIUS + turn

/** 个头大的东西占的半径（世界单位），其余一律 1.5。 */
const ROOM: Partial<Record<VillageModel, number>> = {
  trawler: 4.6,
  stall: 2.8,
  vegetables: 2.6,
  tent: 3,
  hammock: 2.4,
}

export function isleFootprints(): Footprint[] {
  const circle = (s: number, n: number, radius: number): Footprint => [...planToWorld(s, n), radius]
  return [
    ...[...HOUSES, SHED, LIGHTHOUSE].map(({ s, n, radius }) => circle(s, n, radius)),
    ...[...LIFE, ...LANTERNS, ...PLACES]
      .filter((item) => item.y === undefined || !SPRING_ITEMS.includes(item))
      // 潮池和海星只属于水边：滩地抬高以后它们会让位（见 `growthOffset`）。
      .filter((item) => !TIDE_ITEMS.includes(item))
      .filter(({ y }) => y === undefined || y > GROUND_Y - 0.1)
      .map(({ s, n, model }) => circle(s, n, ROOM[model] ?? 1.5)),
    ...PALMS.map(([s, n]) => circle(s, n, 1.5)),
    circle(STEPS.s, STEPS.n, 3),
    circle(STEPS.s, STEPS.n + 2.4, 3),
    // 主街：鲸骨门以内留给村民走。
    ...[6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26].map((n) => circle(PIER_S, n, n < 15 ? 4.6 : 2.6)),
  ]
}

/**
 * 滩地抬起来以后，原来在那儿的东西怎么办：每片滩地给一个高度变化。
 * 人和家什跟着地面一起上去；礁石、珊瑚、海藻、潮池本来就是水边的东西，沉到新地面下面，
 * 新的一批会出现在新的岸线上（`lobeDressing`）。
 */
export function growthOffset(item: VillageItem): [number, number, number] {
  const wet = WET.includes(item.model)
  const offsets: [number, number, number] = [0, 0, 0]
  if (item.y !== undefined) return offsets
  for (let k = 0; k < MAX_STAGE; k++) {
    const rise = isleHeight(item.s, item.n, k + 1) - isleHeight(item.s, item.n, k)
    if (wet && rise > 0.5) offsets[k] = -16
    else offsets[k] = rise
  }
  return offsets
}
const WET: readonly VillageModel[] = [
  'boulder',
  'reefRock',
  'staghorn',
  'tableCoral',
  'pillarCoral',
  'wrack',
  'rockPool',
  'crab',
  'starfish',
]

/** 新滩地的水边布置：沿它朝外的那段岸线摆一圈，每片各有一件自己的事。 */
export function lobeDressing(index: number): VillageItem[] {
  const lobe = LOBES[index]!
  const stage = index + 1
  // 从滩地中心往角度 `a` 走，走到离水线 `inland` 的地方。
  const at = (a: number, inland: number): { s: number; n: number; turn: number } => {
    let r = lobe.r * 0.4
    while (
      r < 44 &&
      shoreDistance(lobe.s + Math.cos(a) * r, lobe.n + Math.sin(a) * r, stage) > inland
    )
      r += 0.2
    return {
      s: lobe.s + Math.cos(a) * r,
      n: lobe.n + Math.sin(a) * r,
      turn: Math.PI / 2 - a,
    }
  }
  const out = [Math.PI * 0.5, Math.PI * 0.36, Math.PI * 0.66][index]!
  const items: VillageItem[] = [
    { model: 'wrack', ...at(out - 0.55, 1.8), scale: 2.3 },
    { model: 'wrack', ...at(out + 0.4, 2), scale: 2.5 },
    { model: 'driftwood', ...at(out + 0.1, 3.4), scale: 2 },
    { model: 'starfish', ...at(out + 0.25, 1.6), scale: 5.5, paint: [0x3058c8, 0xf08a5a] },
    { model: 'boulder', ...at(out - 0.95, 0.4), scale: 1.6 },
    { model: 'boulder', ...at(out - 1.05, 0.9), scale: 0.9 },
    { model: 'staghorn', ...at(out + 0.05, -8), scale: 1.8, paint: [0xf89878, 0xf2a6c4] },
    { model: 'tableCoral', ...at(out + 0.18, -8.6), scale: 1.7 },
    { model: 'reefRock', ...at(out - 0.3, -8), scale: 1.6 },
  ]
  if (index === 0)
    items.push(
      { model: 'parasol', ...at(out - 0.2, 6.6), scale: 1.7 },
      { model: 'deckChair', ...at(out - 0.16, 5.8), scale: 1.7 },
      { model: 'deckChair', ...at(out - 0.26, 5.8), scale: 1.7 },
      { model: 'sandcastle', ...at(out + 0.55, 4.6), scale: 2 },
    )
  if (index === 1)
    items.push(
      { model: 'rockPool', ...at(out - 0.35, 2.8), scale: 2.4 },
      { model: 'rockPool', ...at(out - 0.75, 3), scale: 2.1 },
      { model: 'crab', ...at(out - 0.55, 3.6), scale: 6 },
    )
  if (index === 2)
    items.push(
      { model: 'rowboat', ...at(out + 0.6, 3.6), scale: 1.6 },
      { model: 'netRack', ...at(out + 0.32, 5.6), scale: 1.6 },
      { model: 'mender', ...at(out + 0.44, 5.2), scale: 1.3 },
    )
  return items
}
