/**
 * 崖岛海防：海盗母船战役的数据（1.18.0）。
 *
 * 三幕 = 三个时代（古代海防 → 火药海战 → 近现代海战）。工事与敌船按幕解锁；进攻的节奏由海盗指挥官决定
 * （见 `pirateCommander.ts`），航线来自地形推导的海图走廊（见 `map/seaMap.ts`）。数值集中在这里。
 * 设计：docs/planning/1.18.0-崖岛海防-海盗母船战役-顶层设计.md
 */

/** 航线 id：海图走廊的 id，或者母船临时拼出来的航线 id。 */
export type LaneId = string
export type EnemyKind =
  | 'skiff'
  | 'longboat'
  | 'gunboat'
  | 'raider'
  | 'transport'
  | 'fireship'
  /** 登陆兵：船靠岸后放出来，沿陆路行军去攻占总部（不由指挥官直接派出）。 */
  | 'marine'
/** 六条升级链：射击 / 炮击 / 重击 / 防空 / 侦察（支援）/ 工事（拦截）。 */
export type ChainId =
  | 'shot'
  | 'artillery'
  | 'heavy'
  | 'air'
  | 'recon'
  | 'works'
  /** 后勤：补给站链、码头链（经济系统，见 docs/planning 经济系统与打捞设计）。 */
  | 'supply'
  | 'harbor'
/** 链上每一级的 id（一级一个模型，没有 ★）。 */
export type TierId =
  | 'arrow'
  | 'repeater'
  | 'musket'
  | 'machinegun'
  | 'trebuchet'
  | 'bronze'
  | 'cannon'
  | 'rocket'
  | 'ballista'
  | 'mortar'
  | 'coastal'
  | 'asm'
  | 'watch'
  | 'flak'
  | 'sam'
  | 'beacon'
  | 'lamp'
  | 'signal'
  | 'radar'
  | 'palisade'
  | 'stonewall'
  | 'bunker'
  | 'fortress'
  | 'shed'
  | 'warehouse'
  | 'logistics'
  | 'pier'
  | 'shipyard'
  | 'portoffice'
/**
 * 位类型：塔位（要塞六角楼顶的固定位，只能建炮）、地面位（全图可建格上任意一格，除码头外什么都能建）、
 * 码头位（出海口的固定位，只能建码头链）。
 */
export type SiteKind = 'tower' | 'ground' | 'dock'
/** 建造面板的分类标签。 */
export type BuildCategory = 'towers' | 'air' | 'works' | 'support' | 'logistics'
export type WeaponKind = 'arrow' | 'bolt' | 'shell' | 'bullet'
export type ActId = 1 | 2 | 3
export type Era = '古代海防' | '火药海战' | '近现代海战'
export const ERAS: Readonly<Record<ActId, Era>> = { 1: '古代海防', 2: '火药海战', 3: '近现代海战' }
export const ACT_NAMES: Readonly<Record<ActId, string>> = { 1: '第一幕', 2: '第二幕', 3: '第三幕' }
export const eraOf = (act: ActId): Era => ERAS[act]
export type XZ = readonly [x: number, z: number]

export interface EnemyDef {
  kind: EnemyKind
  name: string
  hp: number
  armor: number
  threat: number
  /** 从第几幕起出现。 */
  unlockAct: ActId
  weapon: WeaponKind
  /** 沿航线的速度，单位/秒。 */
  speed: number
  /** 登陆兵到了总部后，每次攻击对总部造成的耐久损失（船本身不扣总部耐久，只在滩头抢金币）。 */
  landDamage: number
  /** 登陆成功后每次“洗劫”抢走的金币。 */
  steal: number
  /** 击沉得到的金币。 */
  bounty: number
  /** 武装渔船会边走边打工事。 */
  gun?: { range: number; damage: number; interval: number }
  /** 火船：不开火，抵达最近的工事（或航线终点）时自爆，对工事造成伤害，自己随即沉没。 */
  suicide?: {
    /** 离最近的工事不到这么远就引爆。 */
    trigger: number
    /** 爆炸半径：半径内的工事都受伤。 */
    radius: number
    /** 最近的那座工事受到的伤害；半径内其余工事按 `splash` 比例受伤。 */
    damage: number
    splash: number
  }
  /** 船靠岸登陆后放出多少名登陆兵（0 或省略 = 不放）。 */
  marines?: number
  /** 陆上单位（登陆兵）：走陆路，到总部后攻击总部；不是船。 */
  ground?: boolean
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
    unlockAct: 1,
    weapon: 'arrow',
    gun: { range: 22, damage: 4, interval: 2.4 },
    speed: 4.4,
    landDamage: 1,
    steal: 6,
    bounty: 6,
    marines: 1,
    radius: 1.4,
    length: 3,
  },
  longboat: {
    kind: 'longboat',
    name: '盾牌弓船',
    hp: 100,
    armor: 1,
    threat: 5,
    unlockAct: 1,
    weapon: 'bolt',
    speed: 3.2,
    landDamage: 2,
    steal: 10,
    bounty: 15,
    marines: 2,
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
    unlockAct: 3,
    weapon: 'bullet',
    speed: 6.2,
    landDamage: 2,
    steal: 12,
    bounty: 18,
    marines: 2,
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
    unlockAct: 2,
    weapon: 'shell',
    speed: 2.3,
    landDamage: 4,
    steal: 24,
    bounty: 45,
    marines: 5,
    radius: 2.5,
    length: 7,
    gun: { range: 22, damage: 10, interval: 2.8 },
  },
  fireship: {
    kind: 'fireship',
    name: '火船',
    hp: 80,
    armor: 0,
    threat: 7,
    unlockAct: 2,
    weapon: 'bolt',
    speed: 3.4,
    landDamage: 0,
    steal: 0,
    bounty: 14,
    suicide: { trigger: 10, radius: 12, damage: 70, splash: 0.4 },
    radius: 1.6,
    length: 4,
  },
  gunboat: {
    kind: 'gunboat',
    name: '武装渔船',
    hp: 170,
    armor: 3,
    threat: 8,
    unlockAct: 2,
    weapon: 'shell',
    speed: 2.6,
    landDamage: 2,
    steal: 14,
    bounty: 18,
    marines: 2,
    radius: 2.2,
    length: 5,
    gun: { range: 26, damage: 12, interval: 2.8 },
  },
  marine: {
    kind: 'marine',
    name: '登陆兵',
    hp: 38,
    armor: 0,
    threat: 0,
    unlockAct: 1,
    weapon: 'arrow',
    speed: 3.6,
    // 登陆兵到了总部，每次攻击对总部造成的伤害；不抢金币（抢金币是船在滩头干的）。
    landDamage: 1,
    steal: 0,
    bounty: 3,
    ground: true,
    radius: 0.9,
    length: 1,
  },
}

/** 链上一级的数据。`cost` = 建造（一级）或从上一级升到这一级的价格。 */
export interface TierDef {
  id: TierId
  chain: ChainId
  tier: 1 | 2 | 3 | 4
  /** 从第几幕起能造 / 能升到这一级。 */
  unlockAct: ActId
  name: string
  icon: string
  blurb: string
  cost: number
  /** 不开火的工事（木栅、石墙、烽火台……）为 null。 */
  weapon: WeaponKind | null
  range: number
  damage: number
  interval: number
  /** 炮弹飞行速度，单位/秒。 */
  shellSpeed: number
  /** 落点溅射半径。 */
  splash: number
  hp: number
  /** 只打空中目标（防空炮、防空导弹）。 */
  airOnly?: boolean
  /** 侦察链：半径内的攻击型工事射程提高 `range`（比例），多个取最大。 */
  aura?: { radius: number; range: number }
  /** 工事链：半径内敌船航速降低 `slow`，登陆后洗劫间隔延长 `guard`（比例）；船会优先打它们。 */
  block?: { radius: number; slow: number; guard: number }
  /** 补给站链：被动产出（金币/秒）、派出的巡逻车数与车速、补给包收益加成。 */
  supply?: { passive: number; cars: number; carSpeed: number; packBonus: number }
  /** 码头链：巡逻艇数、艇速、一次载货件数。 */
  harbor?: { boats: number; speed: number; capacity: number }
  /** 拆除退款比例。 */
  refundRate: number
  /** 被摧毁后重建的价格比例。 */
  rebuildRate: number
}

type TierSpec = Omit<TierDef, 'refundRate' | 'rebuildRate'>
const tiers = (list: readonly TierSpec[]): readonly TierDef[] =>
  list.map((t) => ({ ...t, refundRate: 0.7, rebuildRate: 0.6 }))

/** 全部 29 级。数值集中在这里；链内一级比一级强、一级比一级贵，升级总比拆掉重造划算。 */
export const TIER_LIST: readonly TierDef[] = tiers([
  // ---- 射击链：单体高射速，克小船与快艇 ----
  {
    id: 'arrow',
    chain: 'shot',
    tier: 1,
    unlockAct: 1,
    name: '箭塔',
    icon: '🏹',
    blurb: '古代 · 单体快射，适合拦截划艇',
    cost: 65,
    weapon: 'arrow',
    range: 24,
    damage: 12,
    interval: 0.85,
    shellSpeed: 38,
    splash: 0,
    hp: 120,
  },
  {
    id: 'repeater',
    chain: 'shot',
    tier: 2,
    unlockAct: 1,
    name: '连弩楼',
    icon: '🏹',
    blurb: '古代 · 连发弩箭，射速翻倍',
    cost: 85,
    weapon: 'arrow',
    range: 26,
    damage: 11,
    interval: 0.5,
    shellSpeed: 42,
    splash: 0,
    hp: 160,
  },
  {
    id: 'musket',
    chain: 'shot',
    tier: 3,
    unlockAct: 2,
    name: '火枪塔',
    icon: '🔫',
    blurb: '火药 · 一枪一个，能打穿轻甲',
    cost: 140,
    weapon: 'bullet',
    range: 28,
    damage: 28,
    interval: 0.9,
    shellSpeed: 80,
    splash: 0,
    hp: 200,
  },
  {
    id: 'machinegun',
    chain: 'shot',
    tier: 4,
    unlockAct: 3,
    name: '机枪阵地',
    icon: '🛡️',
    blurb: '近现代 · 短程连射克快艇，难击穿装甲',
    cost: 200,
    weapon: 'bullet',
    range: 27,
    damage: 9,
    interval: 0.2,
    shellSpeed: 90,
    splash: 0,
    hp: 240,
  },
  // ---- 炮击链：范围溅射，克蜂群 ----
  {
    id: 'trebuchet',
    chain: 'artillery',
    tier: 1,
    unlockAct: 1,
    name: '投石机',
    icon: '🪨',
    blurb: '古代 · 抛射巨石，范围溅射',
    cost: 90,
    weapon: 'shell',
    range: 24,
    damage: 20,
    interval: 2.4,
    shellSpeed: 22,
    splash: 2.8,
    hp: 130,
  },
  {
    id: 'bronze',
    chain: 'artillery',
    tier: 2,
    unlockAct: 1,
    name: '青铜炮台',
    icon: '💣',
    blurb: '古代末 · 青铜炮，射得更快更准',
    cost: 110,
    weapon: 'shell',
    range: 25,
    damage: 26,
    interval: 2.0,
    shellSpeed: 28,
    splash: 3.0,
    hp: 170,
  },
  {
    id: 'cannon',
    chain: 'artillery',
    tier: 3,
    unlockAct: 2,
    name: '岸防炮',
    icon: '💣',
    blurb: '火药 · 抛射炮弹，会预判航向，范围溅射',
    cost: 160,
    weapon: 'shell',
    range: 26,
    damage: 36,
    interval: 1.6,
    shellSpeed: 32,
    splash: 3.2,
    hp: 210,
  },
  {
    id: 'rocket',
    chain: 'artillery',
    tier: 4,
    unlockAct: 3,
    name: '火箭炮阵地',
    icon: '🚀',
    blurb: '近现代 · 齐射火箭，大范围覆盖',
    cost: 230,
    weapon: 'shell',
    range: 28,
    damage: 44,
    interval: 1.2,
    shellSpeed: 40,
    splash: 3.8,
    hp: 240,
  },
  // ---- 重击链：远程破甲，克炮艇、运输船与 Boss ----
  {
    id: 'ballista',
    chain: 'heavy',
    tier: 1,
    unlockAct: 1,
    name: '重弩塔',
    icon: '⚒️',
    blurb: '古代 · 重弩破甲，射速慢，优先对付盾牌弓船',
    cost: 110,
    weapon: 'bolt',
    range: 29,
    damage: 38,
    interval: 2.2,
    shellSpeed: 42,
    splash: 0,
    hp: 160,
  },
  {
    id: 'mortar',
    chain: 'heavy',
    tier: 2,
    unlockAct: 1,
    name: '重型臼炮',
    icon: '💥',
    blurb: '古代末 · 高抛重弹，射程远',
    cost: 130,
    weapon: 'shell',
    range: 31,
    damage: 56,
    interval: 2.8,
    shellSpeed: 30,
    splash: 1.8,
    hp: 190,
  },
  {
    id: 'coastal',
    chain: 'heavy',
    tier: 3,
    unlockAct: 2,
    name: '加农岸炮',
    icon: '🎯',
    blurb: '火药 · 长管重炮，一炮重创装甲船',
    cost: 190,
    weapon: 'shell',
    range: 34,
    damage: 92,
    interval: 3.0,
    shellSpeed: 50,
    splash: 1.2,
    hp: 230,
  },
  {
    id: 'asm',
    chain: 'heavy',
    tier: 4,
    unlockAct: 3,
    name: '反舰导弹',
    icon: '🎯',
    blurb: '近现代 · 超远射程，专克大船与母船',
    cost: 280,
    weapon: 'shell',
    range: 40,
    damage: 180,
    interval: 4.0,
    shellSpeed: 60,
    splash: 1.5,
    hp: 250,
  },
  // ---- 防空链：只打空中（空中敌人第三幕起出现；之前是摆设与瞭望） ----
  {
    id: 'watch',
    chain: 'air',
    tier: 1,
    unlockAct: 3,
    name: '瞭望台',
    icon: '🔭',
    blurb: '防空链起点 · 第三幕敌机出现前先立起来',
    cost: 60,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 110,
    airOnly: true,
  },
  {
    id: 'flak',
    chain: 'air',
    tier: 3,
    unlockAct: 3,
    name: '高射炮',
    icon: '🔫',
    blurb: '近现代 · 只打空中，对飞机范围杀伤',
    cost: 170,
    weapon: 'shell',
    range: 30,
    damage: 30,
    interval: 0.8,
    shellSpeed: 60,
    splash: 3,
    hp: 200,
    airOnly: true,
  },
  {
    id: 'sam',
    chain: 'air',
    tier: 4,
    unlockAct: 3,
    name: '防空导弹',
    icon: '🚀',
    blurb: '近现代 · 只打空中，自动锁定',
    cost: 260,
    weapon: 'shell',
    range: 38,
    damage: 80,
    interval: 1.4,
    shellSpeed: 70,
    splash: 2,
    hp: 230,
    airOnly: true,
  },
  // ---- 侦察链（支援）：光环扩大附近攻击型工事的射程 ----
  {
    id: 'beacon',
    chain: 'recon',
    tier: 1,
    unlockAct: 1,
    name: '烽火台',
    icon: '🔥',
    blurb: '古代 · 附近工事射程 +8%',
    cost: 70,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 110,
    aura: { radius: 22, range: 0.08 },
  },
  {
    id: 'lamp',
    chain: 'recon',
    tier: 2,
    unlockAct: 1,
    name: '灯塔',
    icon: '🏮',
    blurb: '古代末 · 附近工事射程 +14%',
    cost: 100,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 140,
    aura: { radius: 24, range: 0.14 },
  },
  {
    id: 'signal',
    chain: 'recon',
    tier: 3,
    unlockAct: 2,
    name: '信号塔',
    icon: '📡',
    blurb: '火药 · 附近工事射程 +20%',
    cost: 150,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 170,
    aura: { radius: 26, range: 0.2 },
  },
  {
    id: 'radar',
    chain: 'recon',
    tier: 4,
    unlockAct: 3,
    name: '雷达站',
    icon: '📡',
    blurb: '近现代 · 附近工事射程 +28%，覆盖更广',
    cost: 210,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 200,
    aura: { radius: 30, range: 0.28 },
  },
  // ---- 工事链（拦截）：拖慢靠岸的船、拖慢登陆后的洗劫，还吸引敌船火力 ----
  {
    id: 'palisade',
    chain: 'works',
    tier: 1,
    unlockAct: 1,
    name: '木栅',
    icon: '🧱',
    blurb: '古代 · 拖慢近岸敌船 25%，洗劫间隔 +30%',
    cost: 40,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 260,
    block: { radius: 10, slow: 0.25, guard: 0.3 },
  },
  {
    id: 'stonewall',
    chain: 'works',
    tier: 2,
    unlockAct: 1,
    name: '石墙',
    icon: '🧱',
    blurb: '古代末 · 拖慢 35%，洗劫间隔 +50%，更耐打',
    cost: 70,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 420,
    block: { radius: 11, slow: 0.35, guard: 0.5 },
  },
  {
    id: 'bunker',
    chain: 'works',
    tier: 3,
    unlockAct: 2,
    name: '碉堡',
    icon: '🏯',
    blurb: '火药 · 拖慢 40%，射孔里架着枪',
    cost: 130,
    weapon: 'bullet',
    range: 18,
    damage: 8,
    interval: 0.5,
    shellSpeed: 80,
    splash: 0,
    hp: 620,
    block: { radius: 12, slow: 0.4, guard: 0.7 },
  },
  {
    id: 'fortress',
    chain: 'works',
    tier: 4,
    unlockAct: 3,
    name: '混凝土堡垒',
    icon: '🏰',
    blurb: '近现代 · 拖慢 50%，重机枪火力，几乎打不垮',
    cost: 210,
    weapon: 'bullet',
    range: 20,
    damage: 14,
    interval: 0.4,
    shellSpeed: 90,
    splash: 0,
    hp: 900,
    block: { radius: 13, slow: 0.5, guard: 0.9 },
  },
  // ---- 补给站链（后勤）：被动金币 + 派巡逻车收补给包，第二幕起车更多 ----
  {
    id: 'shed',
    chain: 'supply',
    tier: 1,
    unlockAct: 1,
    name: '补给棚',
    icon: '📦',
    blurb: '后勤 · 平静期缓慢产金币，派一辆巡逻车收补给包',
    cost: 100,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 140,
    supply: { passive: 0.3, cars: 1, carSpeed: 3, packBonus: 0 },
  },
  {
    id: 'warehouse',
    chain: 'supply',
    tier: 2,
    unlockAct: 2,
    name: '仓库',
    icon: '📦',
    blurb: '后勤 · 产出更多，两辆巡逻车，补给包多收 15%',
    cost: 150,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 200,
    supply: { passive: 0.5, cars: 2, carSpeed: 3, packBonus: 0.15 },
  },
  {
    id: 'logistics',
    chain: 'supply',
    tier: 3,
    unlockAct: 3,
    name: '物流站',
    icon: '📦',
    blurb: '后勤 · 产出最高，巡逻车更快，补给包多收 30%',
    cost: 220,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 260,
    supply: { passive: 0.8, cars: 2, carSpeed: 3.5, packBonus: 0.3 },
  },
  // ---- 码头链（后勤）：巡逻艇下水点，战斗间隙出海打捞 ----
  {
    id: 'pier',
    chain: 'harbor',
    tier: 1,
    unlockAct: 1,
    name: '小码头',
    icon: '⚓',
    blurb: '后勤 · 一艘巡逻艇，战斗间隙出海捞战利品与沉船',
    cost: 90,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 150,
    harbor: { boats: 1, speed: 8, capacity: 3 },
  },
  {
    id: 'shipyard',
    chain: 'harbor',
    tier: 2,
    unlockAct: 2,
    name: '船坞',
    icon: '⚓',
    blurb: '后勤 · 两艘巡逻艇，更快，一次多载一件',
    cost: 130,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 210,
    harbor: { boats: 2, speed: 9, capacity: 4 },
  },
  {
    id: 'portoffice',
    chain: 'harbor',
    tier: 3,
    unlockAct: 3,
    name: '港务站',
    icon: '⚓',
    blurb: '后勤 · 三艘巡逻艇，最快，一次载五件',
    cost: 190,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 270,
    harbor: { boats: 3, speed: 10, capacity: 5 },
  },
])

export const TIERS = Object.fromEntries(TIER_LIST.map((t) => [t.id, t])) as Record<TierId, TierDef>
/**
 * 兼容导出：1.17.1 的四种工事（箭塔 / 重弩 / 岸防炮 / 机枪）。`models/` 里的契约测试（Codex 所有）
 * 按这四个 id 遍历 `TOWER_MODELS`，所以保留；玩法代码一律用 `TIER_LIST` / `CHAINS`。
 */
export const TOWER_LIST: readonly TierDef[] = (
  ['arrow', 'ballista', 'cannon', 'machinegun'] as const
).map((id) => TIERS[id])
export const isTierId = (id: unknown): id is TierId =>
  typeof id === 'string' && Object.hasOwn(TIERS, id)

export interface ChainDef {
  id: ChainId
  name: string
  icon: string
  category: BuildCategory
  /** 这条链能建在哪些位上。 */
  sites: readonly SiteKind[]
  /** 链上各级（按级数从低到高；防空链没有二级）。 */
  tiers: readonly TierDef[]
}
const chainTiers = (chain: ChainId) => TIER_LIST.filter((t) => t.chain === chain)
export const CHAINS: Readonly<Record<ChainId, ChainDef>> = {
  shot: {
    id: 'shot',
    name: '射击链',
    icon: '🏹',
    category: 'towers',
    sites: ['tower', 'ground'],
    tiers: chainTiers('shot'),
  },
  artillery: {
    id: 'artillery',
    name: '炮击链',
    icon: '💣',
    category: 'towers',
    sites: ['tower', 'ground'],
    tiers: chainTiers('artillery'),
  },
  heavy: {
    id: 'heavy',
    name: '重击链',
    icon: '⚒️',
    category: 'towers',
    sites: ['tower', 'ground'],
    tiers: chainTiers('heavy'),
  },
  air: {
    id: 'air',
    name: '防空链',
    icon: '🔭',
    category: 'air',
    sites: ['tower', 'ground'],
    tiers: chainTiers('air'),
  },
  recon: {
    id: 'recon',
    name: '侦察链',
    icon: '📡',
    category: 'support',
    sites: ['ground'],
    tiers: chainTiers('recon'),
  },
  works: {
    id: 'works',
    name: '工事链',
    icon: '🧱',
    category: 'works',
    sites: ['ground'],
    tiers: chainTiers('works'),
  },
  supply: {
    id: 'supply',
    name: '补给站链',
    icon: '📦',
    category: 'logistics',
    sites: ['ground'],
    tiers: chainTiers('supply'),
  },
  harbor: {
    id: 'harbor',
    name: '码头链',
    icon: '⚓',
    category: 'logistics',
    sites: ['dock'],
    tiers: chainTiers('harbor'),
  },
}
export const CHAIN_LIST: readonly ChainDef[] = Object.values(CHAINS)
export const isChainId = (id: unknown): id is ChainId =>
  typeof id === 'string' && Object.hasOwn(CHAINS, id)

export const CATEGORIES: readonly { id: BuildCategory; label: string; icon: string }[] = [
  { id: 'towers', label: '防御塔', icon: '🏹' },
  { id: 'air', label: '防空', icon: '🛩' },
  { id: 'works', label: '工事', icon: '🧱' },
  { id: 'support', label: '侦察支援', icon: '🔭' },
  { id: 'logistics', label: '后勤', icon: '📦' },
]

/** 这一级升上去的下一级（链顶或下一级尚未解锁时仍返回下一级，是否能升由调用方按幕判断）。 */
export const nextTier = (id: TierId): TierDef | null => {
  const t = TIERS[id]
  return CHAINS[t.chain].tiers.find((x) => x.tier > t.tier) ?? null
}
/** 退一级（链底为 null）。 */
export const prevTier = (id: TierId): TierDef | null => {
  const t = TIERS[id]
  return [...CHAINS[t.chain].tiers].reverse().find((x) => x.tier < t.tier) ?? null
}
export const canBuildOn = (chain: ChainId, site: SiteKind): boolean =>
  CHAINS[chain].sites.includes(site)
/** 累计投入：从一级升到这一级花的总钱（拆除退款与重建价按它算）。 */
export const totalInvestment = (id: TierId): number => {
  const t = TIERS[id]
  return CHAINS[t.chain].tiers.filter((x) => x.tier <= t.tier).reduce((n, x) => n + x.cost, 0)
}
/** 旧存档（v2）的工事种类与等级 → 链级：箭塔 / 重弩 / 岸防炮 / 机枪，同塔每升一级沿链上走一级。 */
export function migrateLegacyTower(kind: unknown, level: unknown): TierId | null {
  const base: Record<string, TierId> = {
    arrow: 'arrow',
    ballista: 'ballista',
    cannon: 'cannon',
    machinegun: 'machinegun',
  }
  const id = typeof kind === 'string' ? base[kind] : undefined
  if (!id) return null
  let t: TierDef = TIERS[id]
  const steps = typeof level === 'number' && level >= 2 ? Math.floor(level) - 1 : 0
  for (let i = 0; i < steps; i++) {
    const n = nextTier(t.id)
    if (!n) break
    t = n
  }
  return t.id
}
export const LIMITS = { enemies: 80, projectiles: 128, particles: 600, towers: 60 }

export interface PadDef {
  id: string
  zone: 'bay' | 'coast' | 'fort' | 'inland' | 'dock'
  /** 位类型：决定能建哪些链（塔位 / 高地位 / 拦截位）。 */
  site: SiteKind
  label: string
  x: number
  z: number
  /** 炮位台面比地面高出多少（要塞角楼顶）。默认 0。 */
  lift?: number
  /** 炮位整体缩放（角楼顶比较小）。默认 1。 */
  scale?: number
}

export const CORE = { maxHp: 30 }
export const START_COINS = 300

/** 登陆成功的海盗船留在泊位洗劫：每隔 `interval` 秒抢金币，直到被击沉；它放出的登陆兵去攻总部。 */
export const LANDING = {
  interval: 3,
  firstDelay: 4,
  /** 登陆兵到了总部后相邻两次攻击的间隔；放出时一名接一名的间隔。 */
  hqInterval: 2,
  marineGap: 0.7,
  /**
   * 洗劫的两道刹车（2026-11-10，试玩发现金币被抽到 0 后无建无赚的死局）：
   * - 保底：钱包只剩这么多时抢不动，永远留一件便宜工事的本钱（含 `reliefFloor` 以下不再被抢）；
   * - 抢够就走：一艘船最多洗劫这么多回，就带着赃款掉头驶离（沿原航线退回，路上仍可被击沉）。
   */
  coinFloor: 35,
  plunderTrips: 8,
}

/**
 * 登陆兵随时代变强（古代 → 火药 → 近现代）：耐久倍率、护甲、每艘船额外多带几个兵。
 * 兵是攻占总部的唯一手段，所以它们的强度就是总部这条防线的难度。
 */
export const MARINE_ACT: Readonly<
  Record<ActId, { hp: number; armor: number; extra: number }>
> = {
  // 数值经整局机器人扫参定下（认真布防通关且总部满血、只走射击链第三幕败、只造箭塔第三幕败）：
  // 护甲对射击链最狠，重击 / 炮击链单发伤害高、几乎不受影响。
  1: { hp: 1, armor: 1, extra: 1 },
  2: { hp: 1.9, armor: 3, extra: 2 },
  3: { hp: 3.3, armor: 7, extra: 3 },
}

/** 三幕的脚本：每幕几次常规进攻、兵力预算（基数 + 每次递增）、幕末高潮的倍数、这一幕会出的船。 */
export interface ActDef {
  act: ActId
  assaults: number
  budget: readonly [base: number, perAssault: number]
  climax: number
  enemies: readonly EnemyKind[]
  /**
   * 每次进攻分几路（下标 = 本幕第几次进攻，最后一项是幕末总攻）。主攻由母船带，其余各路由护卫舰带；
   * 护卫舰数 = 本幕最多路数 - 1。
   */
  prongs: readonly number[]
  /** 通关这一幕的奖励金币。 */
  reward: number
}
export const ACTS: Readonly<Record<ActId, ActDef>> = {
  1: {
    act: 1,
    assaults: 4,
    budget: [10, 4],
    climax: 2,
    enemies: ['skiff', 'longboat'],
    prongs: [1, 1, 1, 1, 2],
    reward: 180,
  },
  2: {
    act: 2,
    assaults: 5,
    budget: [24, 5],
    climax: 2,
    enemies: ['skiff', 'longboat', 'gunboat', 'transport', 'fireship'],
    prongs: [1, 1, 2, 1, 2, 2],
    reward: 160,
  },
  3: {
    act: 3,
    assaults: 5,
    budget: [44, 7],
    climax: 2.2,
    enemies: ['longboat', 'gunboat', 'transport', 'raider', 'fireship'],
    // 第三幕：只有两个登陆口（海湾沙滩 + 要塞岸），常规进攻与总攻都是两路齐发。
    prongs: [2, 2, 2, 2, 2, 2],
    reward: 0,
  },
}

/** 战术：蜂群 = 第一幕的默认打法（行为与 1.18.0 之前一致），其余三种第二幕起由指挥官挑选。 */
export type TacticId = 'swarm' | 'suppress' | 'feint' | 'fireship'
export interface TacticDef {
  id: TacticId
  name: string
  unlockAct: ActId
  /** 一句话讲清它是什么、该怎么应对（HUD 与文档用）。 */
  blurb: string
}
export const TACTICS: Readonly<Record<TacticId, TacticDef>> = {
  swarm: { id: 'swarm', name: '蜂群', unlockAct: 1, blurb: '大量小船同时冲登陆口：用溅射' },
  suppress: {
    id: 'suppress',
    name: '掩护突击',
    unlockAct: 2,
    blurb: '炮艇先在射程外压制工事，运输船等压制开始后再冲：重击链远程点掉炮艇',
  },
  feint: {
    id: 'feint',
    name: '佯攻',
    unlockAct: 2,
    blurb: '护卫舰那一路先出小股船吸火，母船主攻那一路晚几秒才放：侦察链看穿主攻方向',
  },
  fireship: {
    id: 'fireship',
    name: '火船',
    unlockAct: 2,
    blurb: '点燃的空船直冲最近的工事自爆：在走廊前段击沉它们',
  },
}
/** 第二幕起指挥官在这三种之间轮换（蜂群只在第一幕）。 */
export const TACTIC_POOL: readonly TacticId[] = ['suppress', 'fireship', 'feint']

/** 战术数值（秒、米）。 */
export const TACTIC_TUNING = {
  suppress: {
    /** 炮艇在离登陆口这么远的航线上停下来压制（比箭塔射程外，在炮艇自己的射程内）。 */
    standoff: 24,
    /** 炮艇停下压制多久才继续前进。 */
    holdSeconds: 10,
    /** 运输船等非炮艇：比放行命令晚这么久才出发（炮艇已经到位压制）。 */
    lead: 5,
    /** 进攻预算里分给炮艇的比例。 */
    gunboatShare: 0.4,
  },
  feint: {
    /** 每一路佯攻出几艘小船，占预算的上限比例。 */
    decoyBoats: 3,
    decoyShare: 0.25,
    /** 母船主攻那一路比放行命令晚几秒。 */
    mainDelay: 8,
  },
  fireship: {
    /** 进攻预算里分给火船的比例，以及至少几艘。 */
    share: 0.4,
    minCount: 2,
  },
} as const

/** 母船舷炮（第二幕加装后）：集结/出击时往岸边靠近一些，周期性炮击射程内最近的工事（只掉耐久，不会打死、不碰防线）。 */
export const BROADSIDE = {
  fromAct: 2 as ActId,
  /** 集结时朝岛方向靠近走廊入口多少米（吊下水的小船排位同步外移）、靠近的速度。 */
  advance: 12,
  advanceSpeed: 1.5,
  range: 46,
  damage: 6,
  interval: 9,
  /** 靠岸停稳后第一炮的等待。 */
  firstDelay: 4,
  speed: 30,
}

/** 海盗指挥官与舰队的节奏参数（秒、单位/秒）。 */
export const COMMANDER = {
  /** 开局第一次巡航（给玩家布防的时间）。 */
  firstCruise: 40,
  /** 常规巡航时长：紧张度 0 → 1 时从长到短（母船还得真的开到位，所以这是下限）。 */
  cruise: [42, 22] as const,
  /** 集结：母船停稳后把小船一艘艘吊下水、在船舷边排好。 */
  muster: 14,
  /** 撤退：母船重新起步离开的时长，之后进入下一次巡航。 */
  retreat: 15,
  /** 出击时同一路相邻两艘船出发的间隔。 */
  dispatchGap: 1.8,
  /** 集结时吊一艘船下水的间隔。 */
  lowerGap: 0.9,
  /** 出击后才到位的护卫舰：放下的船等几秒就走。 */
  lateLaunch: 1.2,
  /** 母船补一艘小船要几秒。 */
  restockEvery: 4,
  stockMax: 12,
  /** 幕末总攻前母船满载的上限。 */
  climaxStockMax: 24,
  /** 母船航速（与珊瑚群岛货轮同量级）、起步加速度、刹车减速度。 */
  cruiseSpeed: 2.6,
  /** 离集结点还远、按巡航速度赶不上时张满帆。 */
  fullSail: 3.4,
  accel: 0.22,
  brake: 0.3,
  /** 选目标时，母船每多开 1 秒折算成多少防守分（≈ 一座箭塔抵 200 秒航程）。 */
  travelWeight: 0.5,
  /** 护卫舰：编队里前后间距（环线弧长）、脱离编队时的航速。 */
  escortGap: 15,
  escortSpeed: 4.8,
  /** 吊下水的船在带队船朝岛一侧排队：离船中线多远。 */
  formationSide: 7,
  /** 母船离主攻走廊入口还有多远时放侦察船；侦察船沿走廊摸进多深（占走廊全长的比例）。 */
  scoutLead: 70,
  scoutDepth: 0.6,
  /** 侦察船速度倍数（相对弓手划艇）、被击沉的赏金。 */
  scoutSpeed: 1.5,
  scoutBounty: 10,
  /** 玩家提前迎战：剩余秒数 × 这个数给金币。 */
  hurryBonus: 0.5,
  /** 打退一次进攻的奖励 = base + perAct × 幕序号。 */
  assaultReward: [25, 10] as const,
  /** 开局紧张度。 */
  tension: 0.4,
}

/** 耐久倍率：随全局进攻次数缓慢增长。 */
export const hpMultiplier = (assaultsSoFar: number): number => 1 + 0.04 * assaultsSoFar

/** 金币的来源（`income` 事件与机器人统计用）。战斗 = bounty / assault / act / zeroLanding / hurry。 */
export type IncomeSource =
  'bounty' | 'assault' | 'act' | 'zeroLanding' | 'hurry' | 'passive' | 'pack' | 'salvage' | 'relief'
export const INCOME_SOURCES: readonly IncomeSource[] = [
  'bounty',
  'assault',
  'act',
  'zeroLanding',
  'hurry',
  'passive',
  'pack',
  'salvage',
  'relief',
]

/**
 * 经济系统数值（1.18.0 E1，设计见 docs/planning/1.18.0-崖岛海防-经济系统与打捞设计.md）。
 * 秒、单位/秒；全部确定性（散列，无随机数）。
 */
export const ECONOMY = {
  /**
   * 村民集资（兜底）：钱包低于最便宜工事的价格、且已经这么多秒没有任何进账时，
   * 每秒进账 `rate`，补到够造一座一级箭塔为止（只补到门槛，不会越补越多）；每一幕最多补 `perAct`（约两座箭塔），
   * 只够翻身，不够当收入来源。
   * 防止「被抢光 → 建不了 → 没有进账」的死局。
   */
  relief: { grace: 25, rate: 2, perAct: 130 },
  /** 整备期点「启航」后的巡航计时（母船还得真的开到位，所以这只是下限）。 */
  startCruise: 12,
  /** 零登陆加成：本次进攻没有一艘船登上岸 → base + perAct × 幕序号（计入战斗来源）。 */
  zeroLanding: [10, 6] as const,
  /** 被动收入累计到这么多才整数入账一次（钱包恒为整数，存档要求）。 */
  passiveBatch: 3,
  pack: {
    /** 非战斗阶段每隔多少秒刷一个包、同时最多几个、存活秒数。 */
    interval: 40,
    max: 6,
    life: 70,
    /** 价值 = base + (幕 - 1) × perAct + 散列(0..spread)，即 12–30 随幕增加。 */
    base: 12,
    perAct: 6,
    spread: 6,
    /** 玩家点包的判定半径、巡逻车自动收包的半径。 */
    pickRadius: 3,
    carRadius: 4,
    /** 包位的最小间距（地形推导）。 */
    spacing: 4.5,
  },
  car: {
    /** 同一座补给站的第 k 辆车晚多少秒出发。 */
    stagger: 8,
    /** 岛轮廓内缩多远得到巡逻路线。 */
    inset: 7,
  },
  loot: {
    /** 战利品箱漂多久消失；出箱概率（运输船 / 炮艇 / 其余）；价值 = 赏金 × [lo, hi]。 */
    life: 75,
    /** 玩家点箱子的判定半径（箱子是 2.4 长的集装箱，比补给包好点）。 */
    pickRadius: 3.4,
    chance: { transport: 1, gunboat: 0.6, other: 0.25 },
    share: [0.4, 0.6] as const,
  },
  wreck: {
    /** 沉船打捞点：价值区间、每次巡航刷新几个（2–3）、至少几个点。 */
    value: [50, 110] as const,
    perCruise: [2, 3] as const,
    minSites: 6,
    /** 打捞点离码头的水路长度上限（艇速 7 → 单程约 20 秒）：来回要赶在一个巡航窗口里。 */
    maxTrip: 140,
  },
  boat: {
    /** 到点收集停留秒数；离预计集结还剩这么久就返航。 */
    dwell: 2,
    recall: 8,
  },
}
