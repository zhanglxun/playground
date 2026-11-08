/**
 * 崖岛要塞海防：古代弓弩 → 火药 → 近现代的分时代数据。
 *
 * 两条海线、15 个固定工位；数值和时代门槛由模拟与 HUD 共用。
 * 设计稿：docs/planning/1.17.0-崖岛要塞玩法升级计划.md
 */

export type LaneId = 'B' | 'C'
export type EnemyKind = 'skiff' | 'longboat' | 'gunboat' | 'raider' | 'transport'
export type TowerKind = 'arrow' | 'ballista' | 'cannon' | 'machinegun'
export type WeaponKind = 'arrow' | 'bolt' | 'shell' | 'bullet'
export type Era = '古代海防' | '火药海战' | '近现代海战'
export const eraAt = (wave: number): Era =>
  wave < 6 ? '古代海防' : wave < 11 ? '火药海战' : '近现代海战'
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
  armor: number
  threat: number
  unlockWave: number
  weapon: WeaponKind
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
    name: '弓手划艇',
    hp: 44,
    armor: 0,
    threat: 2,
    unlockWave: 1,
    weapon: 'arrow',
    gun: { range: 22, damage: 4, interval: 2.4 },
    speed: 4.4,
    landDamage: 1,
    steal: 6,
    bounty: 6,
    radius: 1.4,
    length: 3,
  },
  longboat: {
    kind: 'longboat',
    name: '盾牌弓船',
    hp: 100,
    armor: 1,
    threat: 5,
    unlockWave: 3,
    weapon: 'bolt',
    speed: 3.2,
    landDamage: 2,
    steal: 10,
    bounty: 15,
    radius: 1.8,
    length: 4.6,
    gun: { range: 23, damage: 7, interval: 2.1 },
  },
  raider: {
    kind: 'raider',
    name: '快艇突袭艇',
    hp: 105,
    armor: 0,
    threat: 6,
    unlockWave: 11,
    weapon: 'bullet',
    speed: 6.2,
    landDamage: 2,
    steal: 12,
    bounty: 18,
    radius: 1.3,
    length: 3.4,
    gun: { range: 18, damage: 3, interval: 0.45 },
  },
  transport: {
    kind: 'transport',
    name: '装甲运输船',
    hp: 360,
    armor: 5,
    threat: 15,
    unlockWave: 8,
    weapon: 'shell',
    speed: 2.3,
    landDamage: 4,
    steal: 24,
    bounty: 45,
    radius: 2.5,
    length: 7,
    gun: { range: 22, damage: 10, interval: 2.8 },
  },
  gunboat: {
    kind: 'gunboat',
    name: '武装渔船',
    hp: 170,
    armor: 3,
    threat: 8,
    unlockWave: 6,
    weapon: 'shell',
    speed: 2.6,
    landDamage: 2,
    steal: 14,
    bounty: 18,
    radius: 2.2,
    length: 5,
    gun: { range: 26, damage: 12, interval: 2.8 },
  },
}

export interface TowerDef {
  id: TowerKind
  weapon: WeaponKind
  unlockWave: number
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
  weapon: 'shell',
  unlockWave: 6,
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

/** 四种工事都保留独立用途；升级不跨时代变成另一种武器。 */
export const ARROW: TowerDef = {
  id: 'arrow',
  name: '箭塔',
  icon: '🏹',
  blurb: '古代 · 单体快射，适合拦截划艇',
  weapon: 'arrow',
  unlockWave: 1,
  cost: 65,
  range: 24,
  damage: 12,
  interval: 0.85,
  shellSpeed: 38,
  splash: 0,
  hp: 120,
  refundRate: 0.7,
  rebuildRate: 0.6,
}
export const BALLISTA: TowerDef = {
  ...ARROW,
  id: 'ballista',
  name: '重弩塔',
  icon: '⚒️',
  blurb: '古代 · 重弩破甲，射速慢，优先对付盾牌弓船',
  weapon: 'bolt',
  unlockWave: 3,
  cost: 110,
  range: 29,
  damage: 38,
  interval: 2.2,
  shellSpeed: 42,
  hp: 160,
}
export const MACHINEGUN: TowerDef = {
  ...ARROW,
  id: 'machinegun',
  name: '机枪阵地',
  icon: '🛡️',
  blurb: '近现代 · 短程连射克快艇，难以击穿装甲',
  weapon: 'bullet',
  unlockWave: 11,
  cost: 145,
  range: 23,
  damage: 7,
  interval: 0.22,
  shellSpeed: 90,
  hp: 180,
}
export const TOWER_LIST: readonly TowerDef[] = [ARROW, BALLISTA, CANNON, MACHINEGUN]
export const TOWERS = Object.fromEntries(TOWER_LIST.map((t) => [t.id, t])) as Record<
  TowerKind,
  TowerDef
>
export const isTowerKind = (id: unknown): id is TowerKind =>
  typeof id === 'string' && Object.hasOwn(TOWERS, id)
export const towerStats = (kind: TowerKind, level: number): TowerDef => {
  const def = TOWERS[kind]
  const n = Math.max(0, Math.min(2, level - 1))
  return {
    ...def,
    damage: Math.round(def.damage * 1.5 ** n),
    hp: Math.round(def.hp * 1.5 ** n),
    range: def.range * (1 + n * 0.1),
    interval: def.interval / (1 + n * 0.08),
  }
}
export const upgradePrice = (kind: TowerKind, level: number): number =>
  Math.round(TOWERS[kind].cost * (level === 1 ? 1 : 1.6))
export const totalInvestment = (kind: TowerKind, level: number): number =>
  TOWERS[kind].cost +
  (level >= 2 ? upgradePrice(kind, 1) : 0) +
  (level >= 3 ? upgradePrice(kind, 2) : 0)
export const LIMITS = { enemies: 80, projectiles: 128, particles: 600 }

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

/** 确定性威胁预算；时代限制同时作用于波次与建造，不让现代武器提前碾压。 */
export const waveBudget = (n: number): number => Math.round(6 + 4 * n + 0.45 * n * n)
export function waveGroups(n: number): WaveGroup[] {
  let budget = waveBudget(n)
  const available = Object.values(ENEMIES).filter((e) => e.unlockWave <= n)
  const groups: WaveGroup[] = []
  let i = 0
  while (budget >= 2 && i < LIMITS.enemies) {
    const affordable = available.filter((e) => e.threat <= budget)
    if (!affordable.length) break
    const def = affordable[(n + i) % affordable.length]!
    groups.push({
      kind: def.kind,
      lane: i % 2 === 0 ? 'B' : 'C',
      count: 1,
      delay: i * 2.4,
      gap: 2.4,
    })
    budget -= def.threat
    i++
  }
  return groups
}
export const hpMultiplier = (n: number): number => 1 + 0.035 * (n - 1)
