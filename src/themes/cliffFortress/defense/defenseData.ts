/**
 * 崖岛海防：海盗母船战役的数据（1.18.0）。
 *
 * 三幕 = 三个时代（古代海防 → 火药海战 → 近现代海战）。工事与敌船按幕解锁；进攻的节奏由海盗指挥官决定
 * （见 `pirateCommander.ts`），航线来自地形推导的海图走廊（见 `map/seaMap.ts`）。数值集中在这里。
 * 设计：docs/planning/1.18.0-崖岛海防-海盗母船战役-顶层设计.md
 */

/** 航线 id：海图走廊的 id，或者母船临时拼出来的航线 id。 */
export type LaneId = string
export type EnemyKind = 'skiff' | 'longboat' | 'gunboat' | 'raider' | 'transport'
export type TowerKind = 'arrow' | 'ballista' | 'cannon' | 'machinegun'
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
    unlockAct: 1,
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
    unlockAct: 1,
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
    unlockAct: 3,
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
    unlockAct: 2,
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
    unlockAct: 2,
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
  /** 从第几幕起能造。 */
  unlockAct: ActId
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
  unlockAct: 2,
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
  unlockAct: 1,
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
  unlockAct: 1,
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
  unlockAct: 3,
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
  // 第二幕开放灯塔码头登陆口：灯塔南北各一个炮位（离登陆口约 14）。
  { id: 'cape-1', zone: 'coast', label: '灯塔南', x: -17, z: 42 },
  { id: 'cape-2', zone: 'coast', label: '灯塔北', x: -14, z: 57 },
]

export const CORE = { maxHp: 30 }
export const START_COINS = 300

/** 登陆成功的海盗留在原地洗劫：每隔 `interval` 秒扣防线耐久并抢金币，直到被击沉。 */
export const LANDING = { interval: 3, firstDelay: 4 }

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
    enemies: ['skiff', 'longboat', 'gunboat', 'transport'],
    prongs: [1, 1, 2, 1, 2, 3],
    reward: 160,
  },
  3: {
    act: 3,
    assaults: 5,
    budget: [44, 7],
    climax: 2.2,
    enemies: ['longboat', 'gunboat', 'transport', 'raider'],
    // 第三幕：常规进攻就两路起步，总攻四个登陆口一起打（全面战争）。
    prongs: [2, 2, 3, 2, 3, 4],
    reward: 0,
  },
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
