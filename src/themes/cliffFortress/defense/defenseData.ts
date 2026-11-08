/**
 * 崖岛要塞海防塔防 · MVP 数据（1.17.0 设计稿的最小子集）。
 *
 * MVP 只有：两条海线（B 海湾线、C 东海线）、一种工事（岸防炮）、两种海盗（划艇、武装渔船）、
 * 8 个炮位。所有常数集中在这里，模拟与测试共用同一份，调数值只改这个文件。
 * 设计稿：docs/planning/1.17.0-崖岛要塞玩法升级计划.md
 */

export type LaneId = 'B' | 'C'
export type EnemyKind = 'skiff' | 'gunboat'
export type XZ = readonly [x: number, z: number]

export interface LaneDef {
  id: LaneId
  name: string
  /** 折线，起点在画外，终点是攻击目标。 */
  points: readonly XZ[]
}

/** 海湾线 B：进海湾登陆沙滩；桥下线 C：绕要塞南面，从桥中段登陆。 */
export const LANES: readonly LaneDef[] = [
  {
    id: 'B',
    name: '海湾线',
    // 从东南外海沿主岛东岸驶入海湾，在沙滩登陆。
    points: [
      [100, 100],
      [58, 90],
      [42, 70],
      [26, 52],
      [10, 36],
      [1, 16],
    ],
  },
  {
    id: 'C',
    name: '桥下线',
    // 绕过要塞南面，钻进石桥中段的桥洞登陆（桥是要塞与主岛之间的咽喉）。
    // 绕要塞的三个折点按要塞的**实际**摆位重调过（编辑器挪过要塞，原先炮位按旧原点算、偏了
    // 2.1；修正后东北角楼够不着航线、渔船也够不着最近的角楼）。调整时保持离礁石 ≥ 3。
    points: [
      [115, -25],
      [90, 0],
      [78, 30],
      [70, 52],
      [48, 45],
      [36, 38],
      [32, 29],
    ],
  },
]

export interface EnemyDef {
  kind: EnemyKind
  name: string
  hp: number
  /** 沿航线的速度，单位/秒。 */
  speed: number
  /** 登陆成功后每次“洗劫”造成的防线耐久损失。 */
  landDamage: number
  /** 登陆成功后每次“洗劫”抢走的金币。 */
  steal: number
  /** 击沉得到的金币。 */
  bounty: number
  /** 武装渔船会边走边打工事。 */
  gun?: { range: number; damage: number; interval: number }
  /** 命中判定半径（炮弹落点溅射用）。 */
  radius: number
  /** 船长，渲染与溅射用。 */
  length: number
}

export const ENEMIES: Readonly<Record<EnemyKind, EnemyDef>> = {
  skiff: {
    kind: 'skiff',
    name: '划艇',
    hp: 30,
    speed: 4.4,
    landDamage: 1,
    steal: 6,
    bounty: 6,
    radius: 1.4,
    length: 3,
  },
  gunboat: {
    kind: 'gunboat',
    name: '武装渔船',
    hp: 90,
    speed: 2.6,
    landDamage: 2,
    steal: 14,
    bounty: 18,
    radius: 2.2,
    length: 5,
    gun: { range: 13, damage: 6, interval: 2 },
  },
}

export interface TowerDef {
  id: 'cannon'
  name: string
  icon: string
  blurb: string
  cost: number
  range: number
  damage: number
  interval: number
  /** 炮弹飞行速度，单位/秒。 */
  shellSpeed: number
  /** 落点溅射半径。 */
  splash: number
  hp: number
  /** 拆除退款比例。 */
  refundRate: number
  /** 被摧毁后重建的价格比例。 */
  rebuildRate: number
}

export const CANNON: TowerDef = {
  id: 'cannon',
  name: '岸防炮',
  icon: '💣',
  blurb: '抛射炮弹，会预判航向，范围溅射',
  cost: 90,
  range: 24,
  damage: 22,
  interval: 1.6,
  shellSpeed: 30,
  splash: 2.4,
  hp: 120,
  refundRate: 0.7,
  rebuildRate: 0.6,
}

/** 建造栏里的工事清单。MVP 只有岸防炮，之后的新工事往这里加。 */
export const TOWER_LIST: readonly TowerDef[] = [CANNON]

export interface PadDef {
  id: string
  zone: 'bay' | 'coast' | 'fort'
  label: string
  x: number
  z: number
  /** 炮位台面比地面高出多少（要塞角楼顶）。默认 0。 */
  lift?: number
  /** 炮位整体缩放（角楼顶比较小）。默认 1。 */
  scale?: number
}

/**
 * 岸上的炮位：主岛东岸沿海一线（`coast`）与海湾西岸（`bay`）。
 * 要塞六个角楼顶的炮位在 `defensePads.ts` 里按六边形要塞算出。
 */
export const SHORE_PADS: readonly PadDef[] = [
  { id: 'bay-1', zone: 'bay', label: '湾岸 1 号', x: -11, z: 24 },
  { id: 'bay-2', zone: 'bay', label: '湾岸 2 号', x: -11, z: 15 },
  { id: 'bay-3', zone: 'bay', label: '湾岸 3 号', x: -14, z: 31 },
  { id: 'coast-1', zone: 'coast', label: '东岸 1 号', x: -5, z: 41 },
  { id: 'coast-2', zone: 'coast', label: '东岸 2 号', x: 1, z: 51 },
  { id: 'coast-3', zone: 'coast', label: '东岸 3 号', x: 6.5, z: 58 },
  { id: 'coast-4', zone: 'coast', label: '东岸 4 号', x: 13, z: 65 },
  { id: 'coast-5', zone: 'coast', label: '岬角 1 号', x: 19, z: 72 },
  { id: 'coast-6', zone: 'coast', label: '岬角 2 号', x: 23, z: 79 },
]

export const CORE = { maxHp: 24 }
export const START_COINS = 300

/** 登陆成功的海盗留在原地洗劫：每隔 `interval` 秒扣防线耐久并抢金币，直到被击沉。 */
export const LANDING = { interval: 2.5, firstDelay: 1.5 }

export const WAVE = {
  /** 第 1 波开战前的备战秒数，之后每波之间的备战秒数。 */
  firstPrep: 25,
  prep: 12,
  /** 同一编队里相邻两艘船出场的间隔。 */
  skiffGap: 2.2,
  gunboatGap: 4,
  /** 波次通关奖励 = base + perWave × 波数。 */
  clearBase: 30,
  clearPerWave: 5,
}

export interface WaveGroup {
  kind: EnemyKind
  lane: LaneId
  count: number
  /** 编队出场的起始延迟（秒）。 */
  delay: number
  gap: number
}

/**
 * 第 n 波的编排：划艇数随波数增长，从第 3 波起加入武装渔船；两条线交替承担。
 * 难度公式刻意最简（线性），先把一局跑通，之后再换成设计稿 §3.5 的预算式。
 */
export function waveGroups(n: number): WaveGroup[] {
  const groups: WaveGroup[] = []
  const skiffs = 3 + n
  groups.push({
    kind: 'skiff',
    lane: 'B',
    count: Math.ceil(skiffs / 2),
    delay: 0,
    gap: WAVE.skiffGap,
  })
  groups.push({
    kind: 'skiff',
    lane: 'C',
    count: Math.floor(skiffs / 2),
    delay: 2,
    gap: WAVE.skiffGap,
  })
  const gunboats = Math.floor((n - 1) / 2)
  for (let i = 0; i < gunboats; i++) {
    groups.push({
      kind: 'gunboat',
      lane: i % 2 === 0 ? 'B' : 'C',
      count: 1,
      delay: 6 + i * WAVE.gunboatGap,
      gap: WAVE.gunboatGap,
    })
  }
  return groups
}

/** 耐久倍率：每波 +6%，让后期的船更肉。 */
export const hpMultiplier = (n: number): number => 1 + 0.06 * (n - 1)
