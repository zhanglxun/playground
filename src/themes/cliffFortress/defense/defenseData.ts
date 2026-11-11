/**
 * 崖岛海防：海盗母船战役的数据（1.18.0）。
 *
 * 三幕 = 三个时代（古代海防 → 火药海战 → 近现代海战）。工事与敌船按幕解锁；进攻的节奏由海盗指挥官决定
 * （见 `pirateCommander.ts`），航线来自地形推导的海图走廊（见 `map/seaMap.ts`）。数值集中在这里。
 * 设计：docs/planning/1.18.0-崖岛海防-海盗母船战役-顶层设计.md
 */

/** 航线 id：海图走廊的 id，或者母船临时拼出来的航线 id。 */
export type LaneId = string
/**
 * 海障的四种（1.18.3 R3）：暗桩 → 拦海铁索 → 水雷 → 感应水雷。
 * 它们不是炮（不开火），单独一张表 `OBSTACLES`，模型走 `OBSTACLE_MODELS`。
 */
export type ObstacleKind = 'stakes' | 'chain' | 'mine' | 'smartmine'
export type EnemyKind =
  | 'skiff'
  | 'longboat'
  | 'gunboat'
  | 'raider'
  | 'transport'
  | 'fireship'
  /** 1.18.3 R2：火焰风筝（低空）、投弹气球（高空）——从母船直线飞向工事；臼炮船——停在外海抛射，不登陆。 */
  | 'kite'
  | 'bomballoon'
  | 'bombketch'
  /**
   * 1.18.3 R3：撞角船（撞海障与码头）、破障艇（剪铁索、排水雷）、烟幕船（放烟遮蔽）。
   * 三种都只由战术带出场（见 `TACTICS`），不进常规编队，常规进攻的构成不变。
   */
  | 'ram'
  | 'sapper'
  | 'smokeboat'
  /** 登陆兵：船靠岸后放出来，沿陆路行军去攻占总部（不由指挥官直接派出）。 */
  | 'marine'
  /** 1.18.3 R5 登陆兵变种：盾兵（木盾）、工兵（专拆陆障）、重装兵（铁甲）。按幕混在登陆兵里放出来。 */
  | 'shieldman'
  | 'engineer'
  | 'heavy'
  /**
   * 1.18.3 R6 第三幕空中力量：武装直升机（低飞、专找防空工事扫射，也会咬我方飞机）、
   * 水上轰炸机（高快、专炸重炮）。第三幕的空袭用它们代替风筝与气球。
   */
  | 'gunheli'
  | 'seabomber'
  /**
   * 1.18.3 R6 第三幕的新船：装甲登陆艇（铁甲、放 6 名登陆兵，常规编队里出）、
   * 火箭艇（停在外海齐射火箭，第三幕「炮击压制」代替臼炮船）。
   */
  | 'lander'
  | 'rocketboat'
/** 六条升级链：射击 / 炮击 / 重击 / 防空 / 侦察（支援）/ 工事（拦截）。 */
export type ChainId =
  | 'shot'
  | 'artillery'
  | 'heavy'
  | 'air'
  | 'recon'
  | 'works'
  /** 1.18.3 R3：火攻链（火焰，克木盾与帆船）与海障链（建在海位上拦海）。 */
  | 'flame'
  | 'obstacle'
  /** 1.18.3 R5：守备队（机动部队，士兵站在行军路上拦登陆兵）与修理所（后勤，修工事、灭火、重建）。 */
  | 'garrison'
  | 'repair'
  /** 1.18.3 R6：航空队（机场派双翼机，直升机坪再加一架武装直升机）。 */
  | 'aviation'
  /** 1.18.3 R6：指挥链（号角台 → 指挥所 → 作战中心）：附近工事射速加快、集火标记、齐射。 */
  | 'command'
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
  | 'volley'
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
  /** 1.18.3 R3：火攻链四级（火焰，克木盾与帆船）。 */
  | 'firearrow'
  | 'naphtha'
  | 'hotshot'
  | 'incendiary'
  /** 1.18.3 R5：守备队三级、修理所三级。 */
  | 'militia'
  | 'musketeers'
  | 'mgsquad'
  | 'workshop'
  | 'engineers'
  | 'sappercamp'
  /** 1.18.3 R6：航空队两级。 */
  | 'airstrip'
  | 'helipad'
  /** 1.18.3 R6：指挥链三级。 */
  | 'horn'
  | 'commandpost'
  | 'opscenter'
  | 'shed'
  | 'warehouse'
  | 'logistics'
  | 'pier'
  | 'shipyard'
  | 'portoffice'
/**
 * 位类型：塔位（要塞六角楼顶的固定位，只能建炮）、地面位（全图可建格上任意一格，除码头外什么都能建）、
 * 码头位（出海口的固定位，只能建码头链）、海位（走廊上的固定浮台，只能建海障链）。
 */
export type SiteKind = 'tower' | 'ground' | 'dock' | 'sea'
/** 建造面板的分类标签。 */
/**
 * 六大类目（1.18.3 §4.1）：岸防火力 / 防空 / 工事障碍 / 侦察指挥 / 机动部队 / 后勤工程。
 * 机动部队在 R5 才有内容；没有内容或还没到幕数的类目不显示。
 */
export type BuildCategory = 'fire' | 'air' | 'works' | 'command' | 'mobile' | 'logistics'
export type WeaponKind = 'arrow' | 'bolt' | 'shell' | 'bullet'
export type ActId = 1 | 2 | 3

// ---------- 克制体系（1.18.3 §3）：作战域 × 伤害类型 × 护甲类型 ----------

/** 作战域：武器够不够得着（硬规则）。 */
export type Domain = 'surface' | 'ground' | 'air' | 'sub'
/** 伤害类型：穿刺（箭、弩、枪弹）/ 爆破（石弹、炮弹）/ 穿甲（重弩、长管炮、导弹）/ 火焰 / 破片（防空专用）。 */
export type DamageType = 'pierce' | 'blast' | 'ap' | 'fire' | 'flak'
/** 护甲类型：轻型 / 木盾 / 铁甲 / 飞行 / 巨构（母船、护卫舰）。 */
export type ArmorClass = 'light' | 'shield' | 'plate' | 'flyer' | 'colossus'
/** 工事材质：木构（一、二级）/ 石构（三级）/ 钢混（四级）。 */
export type Material = 'wood' | 'stone' | 'concrete'

export const DOMAIN_NAMES: Readonly<Record<Domain, string>> = {
  surface: '海面',
  ground: '陆地',
  air: '空中',
  sub: '水下',
}
export const DAMAGE_TYPES: Readonly<Record<DamageType, { name: string; icon: string }>> = {
  pierce: { name: '穿刺', icon: '🏹' },
  blast: { name: '爆破', icon: '💣' },
  ap: { name: '穿甲', icon: '🎯' },
  fire: { name: '火焰', icon: '🔥' },
  flak: { name: '破片', icon: '✴️' },
}
export const ARMOR_CLASSES: Readonly<Record<ArmorClass, { name: string; icon: string }>> = {
  light: { name: '轻型', icon: '🪶' },
  shield: { name: '木盾', icon: '🛡' },
  plate: { name: '铁甲', icon: '⚙️' },
  flyer: { name: '飞行', icon: '🎈' },
  colossus: { name: '巨构', icon: '🏴' },
}
export const MATERIALS: Readonly<Record<Material, { name: string; icon: string }>> = {
  wood: { name: '木构', icon: '🪵' },
  stone: { name: '石构', icon: '🧱' },
  concrete: { name: '钢混', icon: '🏗' },
}

/**
 * 我方打海盗：伤害 × 这张表（取代旧的「伤害 − 护甲」）。对口约 1.25–1.5，不对口约 0.25–0.5，永不为零。
 * 读法：穿刺克轻型 → 铁甲克穿刺 → 穿甲克铁甲；火焰克木盾与飞行；爆破克木盾、靠溅射吃扎堆。
 */
export const DAMAGE_MATRIX: Readonly<Record<DamageType, Readonly<Record<ArmorClass, number>>>> = {
  pierce: { light: 1.25, shield: 0.5, plate: 0.25, flyer: 1, colossus: 0.1 },
  blast: { light: 1, shield: 1.25, plate: 0.5, flyer: 0.5, colossus: 0.5 },
  ap: { light: 0.75, shield: 1, plate: 1.5, flyer: 0.25, colossus: 1.25 },
  fire: { light: 1, shield: 1.5, plate: 0.5, flyer: 1.25, colossus: 0.75 },
  flak: { light: 0.25, shield: 0.25, plate: 0.25, flyer: 1.5, colossus: 0.1 },
}
/** 海盗打我方工事：伤害 × 这张表。每一幕海盗的主力伤害克上一幕的材质（火克木、爆破克石、穿甲克钢混）。 */
export const STRUCTURE_MATRIX: Readonly<Record<DamageType, Readonly<Record<Material, number>>>> = {
  pierce: { wood: 0.5, stone: 0.25, concrete: 0.1 },
  fire: { wood: 1.5, stone: 0.5, concrete: 0.25 },
  blast: { wood: 1, stone: 1.25, concrete: 0.5 },
  ap: { wood: 1, stone: 1, concrete: 1.25 },
  flak: { wood: 0.25, stone: 0.25, concrete: 0.1 },
}
/** 一种伤害的克制说明（界面用，图标 + 名字）：「🏹 穿刺 · 克 🪶 轻型 · 弱 🛡 木盾 ⚙️ 铁甲」。只列现在会遇到的护甲。 */
export function counterText(
  type: DamageType,
  armors: readonly ArmorClass[] = ['light', 'shield', 'plate'],
): string {
  const tag = (a: ArmorClass) => `${ARMOR_CLASSES[a].icon} ${ARMOR_CLASSES[a].name}`
  const strong = armors.filter((a) => DAMAGE_MATRIX[type][a] > 1).map(tag)
  const weak = armors.filter((a) => DAMAGE_MATRIX[type][a] <= 0.5).map(tag)
  return [
    `${DAMAGE_TYPES[type].icon} ${DAMAGE_TYPES[type].name}`,
    strong.length ? `克 ${strong.join(' ')}` : '',
    weak.length ? `弱 ${weak.join(' ')}` : '',
  ]
    .filter(Boolean)
    .join(' · ')
}
/** 一种材质怕什么（界面用）：「🪵 木构 · 怕 🔥 火焰」。 */
export function materialText(material: Material): string {
  const fears = (Object.keys(STRUCTURE_MATRIX) as DamageType[])
    .filter((t) => STRUCTURE_MATRIX[t][material] > 1)
    .map((t) => `${DAMAGE_TYPES[t].icon} ${DAMAGE_TYPES[t].name}`)
  return `${MATERIALS[material].icon} ${MATERIALS[material].name}${fears.length ? ` · 怕 ${fears.join(' ')}` : ''}`
}
export const damageMultiplier = (type: DamageType, armor: ArmorClass): number =>
  DAMAGE_MATRIX[type][armor]
export const structureMultiplier = (type: DamageType, material: Material): number =>
  STRUCTURE_MATRIX[type][material]
export type Era = '古代' | '火药' | '近现代'
export const ERAS: Readonly<Record<ActId, Era>> = { 1: '古代', 2: '火药', 3: '近现代' }
export const ACT_NAMES: Readonly<Record<ActId, string>> = { 1: '第一幕', 2: '第二幕', 3: '第三幕' }
/** 界面上的幕名：「第一幕 · 古代」「第二幕 · 火药」「第三幕 · 近现代」。 */
export const ACT_TITLES: Readonly<Record<ActId, string>> = {
  1: '第一幕 · 古代',
  2: '第二幕 · 火药',
  3: '第三幕 · 近现代',
}
/** 句子里用的幕名（后面要接动词时用括号，免得读成「火药解锁」）：「第二幕（火药）」。 */
export const actPhrase = (act: ActId): string => `${ACT_NAMES[act]}（${ERAS[act]}）`
export const eraOf = (act: ActId): Era => ERAS[act]
export type XZ = readonly [x: number, z: number]

export interface EnemyDef {
  kind: EnemyKind
  name: string
  hp: number
  /** 作战域：在海面、陆地还是空中（决定哪些武器够得着）。 */
  domain: Domain
  /** 护甲类型（查 `DAMAGE_MATRIX`）；登陆兵按幕由 `MARINE_ACT` 覆盖。 */
  armorClass: ArmorClass
  /** 它自己的武器（或自爆）打工事时的伤害类型（查 `STRUCTURE_MATRIX`）。 */
  damageType: DamageType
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
  /** 武装渔船会边走边打工事。穿刺类（箭、枪弹）打木构只算一半（`STRUCTURE_MATRIX`），所以面板数值比实际高。 */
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
  /** 低空单位（风筝）：除了防空链，射击链也够得着。 */
  low?: boolean
  /** 空中单位的飞行高度（台面以上，渲染与弹道用）。 */
  altitude?: number
  /**
   * 空中单位的投弹：飞到目标工事头顶后每隔 `interval` 秒投一枚，共 `count` 枚，投完返航（不会赖着不走）；
   * `kamikaze` = 连人带罐撞上去，一次就没了。目标吃全额，半径内其余工事按 `splash` 比例。岛上没有工事时改炸总部。
   */
  bomb?: {
    damage: number
    interval: number
    count: number
    radius: number
    splash: number
    kamikaze?: boolean
  }
  /** 远程炮船：开到离航线终点 `back` 米处停下炮击 `seconds` 秒，然后掉头驶离；不靠岸、不放兵。 */
  standoff?: { back: number; seconds: number }
  /** 同时在场的上限（重型空中单位面数多，见 1.18.3 §14.3）。 */
  cap?: number
  /**
   * 1.18.3 R3：特种单位的行为。
   * - `breaker`：撞角船 / 破障艇——航线上够得着 `kinds` 里的海障就停下猛砸，砸开就撤（不登陆）；
   *   `kinds` 里的障碍对它不起作用（破障艇排雷不会被雷炸）。
   * - `smoke`：烟幕船——在走廊靠岸的一段放烟，烟里的船不能被索敌。
   * - `big`：大船（拦海铁索拦得住的：装甲运输船、武装渔船）。
   */
  breaker?: {
    /** 每秒对目标造成的伤害。 */
    damage: number
    /** 只拆这些海障（缺省 = 都拆）；这些海障对它也不起作用。 */
    kinds?: readonly ObstacleKind[]
    /** 也拆码头链的工事（撞角船冲码头）。 */
    docks?: boolean
  }
  smoke?: {
    /** 烟幕半径（米）：烟里的船不能被索敌。 */
    radius: number
    /** 烟散以后的余留时间（秒）。 */
    linger: number
  }
  big?: boolean
  /**
   * 特种单位：不占母船甲板的小船位（额外点数来的，也不登陆、不抢滩）。
   * 空袭的风筝气球、破桩的撞角船破障艇、烟幕突击的烟幕船都属于这一类——
   * 它们从主预算里扣就会让登陆兵力变少、整局反而变容易（2026-11-11 机器人实测）。
   */
  noSlot?: boolean
  /**
   * 1.18.3 R5：登陆兵的近战——被守备队士兵或陆障挡住时停下来打它们。`dps` 每秒伤害（按材质 / 护甲结算），
   * `works` 打陆障（工事链）时的额外倍数（工兵专拆陆障）。
   */
  melee?: { dps: number; dtype: DamageType; works?: number }
  /**
   * 1.18.3 R6 空中单位挑目标的偏好：`air` = 先找防空工事（直升机压制防空），
   * `heavy` = 先找重炮（炮击 / 重击链，缺省就是这个）。
   */
  hunts?: 'air' | 'heavy'
  /** 1.18.3 R6：空对空——`range` 米内有我方飞机就每 `interval` 秒打它 `damage`（穿刺）。 */
  airToAir?: { range: number; damage: number; interval: number }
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
    domain: 'surface',
    armorClass: 'light',
    damageType: 'pierce',
    threat: 2,
    unlockAct: 1,
    weapon: 'arrow',
    gun: { range: 22, damage: 8, interval: 2.4 },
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
    domain: 'surface',
    armorClass: 'shield',
    damageType: 'pierce',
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
    gun: { range: 23, damage: 14, interval: 2.1 },
  },
  raider: {
    kind: 'raider',
    name: '快艇突袭艇',
    hp: 105,
    domain: 'surface',
    armorClass: 'light',
    damageType: 'pierce',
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
    gun: { range: 18, damage: 6, interval: 0.45 },
  },
  transport: {
    kind: 'transport',
    name: '装甲运输船',
    hp: 360,
    domain: 'surface',
    armorClass: 'plate',
    damageType: 'blast',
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
    // 大船：装甲最厚，拦海铁索拦的就是它。
    big: true,
  },
  fireship: {
    kind: 'fireship',
    name: '火船',
    hp: 80,
    domain: 'surface',
    armorClass: 'light',
    damageType: 'fire',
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
    domain: 'surface',
    armorClass: 'shield',
    damageType: 'blast',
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
    // 大船：拦海铁索拦得住的就是它和装甲运输船。
    big: true,
  },
  kite: {
    kind: 'kite',
    name: '火攻飞艇',
    hp: 30,
    domain: 'air',
    armorClass: 'flyer',
    damageType: 'fire',
    threat: 2,
    unlockAct: 1,
    weapon: 'arrow',
    speed: 5,
    landDamage: 1,
    steal: 0,
    bounty: 5,
    low: true,
    altitude: 7,
    bomb: { damage: 40, interval: 1, count: 1, radius: 0, splash: 0, kamikaze: true },
    radius: 1.2,
    length: 2.4,
  },
  bomballoon: {
    kind: 'bomballoon',
    name: '投弹气球',
    // 2026-11-11 试玩反馈：200 血一座对空排铳 5 秒打掉，提到 250。
    hp: 250,
    domain: 'air',
    armorClass: 'flyer',
    damageType: 'blast',
    threat: 9,
    unlockAct: 2,
    weapon: 'shell',
    speed: 2.2,
    landDamage: 1,
    steal: 0,
    bounty: 24,
    altitude: 11,
    bomb: { damage: 50, interval: 3, count: 6, radius: 6, splash: 0.5 },
    cap: 6,
    radius: 2,
    length: 4,
  },
  // 1.18.3 R6：第三幕的空中力量（模型 AIR_MODELS.gunheli / seabomber，带独立旋翼 / 螺旋桨）。
  gunheli: {
    kind: 'gunheli',
    name: '武装直升机',
    hp: 420,
    domain: 'air',
    armorClass: 'flyer',
    damageType: 'blast',
    threat: 10,
    unlockAct: 3,
    weapon: 'bullet',
    speed: 6,
    landDamage: 2,
    steal: 0,
    bounty: 30,
    altitude: 9,
    // 悬停在目标上空连射火箭：每 1.2 秒一轮、共 10 轮，小范围溅射。
    bomb: { damage: 18, interval: 1.2, count: 10, radius: 3, splash: 0.5 },
    hunts: 'air',
    airToAir: { range: 14, damage: 12, interval: 0.8 },
    cap: 4,
    radius: 1.8,
    length: 4.5,
  },
  seabomber: {
    kind: 'seabomber',
    name: '水上轰炸机',
    hp: 260,
    domain: 'air',
    armorClass: 'flyer',
    damageType: 'blast',
    threat: 12,
    unlockAct: 3,
    weapon: 'shell',
    // 2026-11-11 机器人实测：航速 9 时 62 架只打下 1 架（飞进飞出不到 10 秒），降到 7。
    speed: 7,
    landDamage: 3,
    steal: 0,
    bounty: 32,
    altitude: 15,
    // 高速掠过、两枚重磅炸弹，半径 7 米溅射：一次投弹能掀翻一组挤在一起的重炮。
    bomb: { damage: 90, interval: 1.2, count: 3, radius: 7, splash: 0.5 },
    hunts: 'heavy',
    cap: 4,
    radius: 2,
    length: 5,
  },
  // 1.18.3 R6：第三幕的新船（模型 BOAT_MODELS.lander / rocketboat）。
  lander: {
    kind: 'lander',
    name: '装甲登陆艇',
    hp: 300,
    domain: 'surface',
    armorClass: 'plate',
    damageType: 'pierce',
    threat: 13,
    unlockAct: 3,
    weapon: 'bullet',
    // 比运输船快：冲滩艇。
    speed: 3.4,
    landDamage: 4,
    steal: 20,
    bounty: 40,
    marines: 6,
    // 船头机枪压制岸上的工事。
    gun: { range: 18, damage: 7, interval: 1 },
    radius: 2.2,
    length: 6,
  },
  rocketboat: {
    kind: 'rocketboat',
    name: '火箭艇',
    hp: 170,
    domain: 'surface',
    armorClass: 'light',
    damageType: 'blast',
    threat: 9,
    unlockAct: 3,
    weapon: 'shell',
    speed: 4.5,
    landDamage: 0,
    steal: 0,
    bounty: 24,
    // 停在外海齐射火箭：比臼炮船打得快、停得短；轻壳，射击链、战斗艇、双翼机都打得动。
    gun: { range: 44, damage: 18, interval: 2.2 },
    standoff: { back: 30, seconds: 22 },
    radius: 2,
    length: 5,
  },
  bombketch: {
    kind: 'bombketch',
    name: '臼炮船',
    hp: 150,
    domain: 'surface',
    armorClass: 'shield',
    damageType: 'blast',
    threat: 9,
    unlockAct: 2,
    weapon: 'shell',
    speed: 2.4,
    landDamage: 0,
    steal: 0,
    bounty: 22,
    // 射程比岸防火力的大多数级都远：停在射击链、炮击链够不着的地方打，只有重击链（和以后的舰队）能还手。
    gun: { range: 46, damage: 22, interval: 4 },
    standoff: { back: 32, seconds: 30 },
    radius: 2.2,
    length: 6,
  },
  marine: {
    kind: 'marine',
    name: '登陆兵',
    hp: 38,
    domain: 'ground',
    armorClass: 'light',
    damageType: 'pierce',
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
    melee: { dps: 4, dtype: 'pierce' },
  },
  // ---- 1.18.3 R5：登陆兵变种（耐久仍按 `MARINE_ACT[幕].hp` 放大；配比见 `MARINE_ACT[幕].mix`） ----
  shieldman: {
    kind: 'shieldman',
    name: '盾兵',
    hp: 44,
    domain: 'ground',
    armorClass: 'shield',
    damageType: 'pierce',
    threat: 0,
    unlockAct: 2,
    weapon: 'arrow',
    speed: 3.2,
    landDamage: 1,
    steal: 0,
    bounty: 4,
    ground: true,
    radius: 0.9,
    length: 1,
    melee: { dps: 3, dtype: 'pierce' },
  },
  engineer: {
    kind: 'engineer',
    name: '工兵',
    hp: 34,
    domain: 'ground',
    armorClass: 'light',
    damageType: 'blast',
    threat: 0,
    unlockAct: 2,
    weapon: 'arrow',
    speed: 3.6,
    landDamage: 1,
    steal: 0,
    bounty: 4,
    ground: true,
    radius: 0.9,
    length: 1,
    // 背炸药桶：拆木栅、石墙、碉堡格外快。
    melee: { dps: 4, dtype: 'blast', works: 4 },
  },
  heavy: {
    kind: 'heavy',
    name: '重装兵',
    hp: 58,
    domain: 'ground',
    armorClass: 'plate',
    damageType: 'pierce',
    threat: 0,
    unlockAct: 3,
    weapon: 'bullet',
    speed: 2.8,
    landDamage: 2,
    steal: 0,
    bounty: 6,
    ground: true,
    radius: 1,
    length: 1,
    melee: { dps: 7, dtype: 'pierce' },
  },
  ram: {
    kind: 'ram',
    name: '撞角船',
    hp: 120,
    domain: 'surface',
    armorClass: 'shield',
    damageType: 'blast',
    threat: 5,
    unlockAct: 1,
    weapon: 'shell',
    speed: 3.6,
    landDamage: 0,
    steal: 0,
    bounty: 12,
    // 撞角船不进滩头：它直冲海障，撞开一个缺口就撤（`breach` 战术）。
    radius: 1.6,
    length: 5.6,
    // 撞角船撞暗桩和铁索（撞不了水雷——碰上照样炸），也顺路撞码头链的工事。
    breaker: { damage: 45, kinds: ['stakes', 'chain'], docks: true },
    noSlot: true,
  },
  sapper: {
    kind: 'sapper',
    name: '破障艇',
    hp: 70,
    domain: 'surface',
    armorClass: 'light',
    damageType: 'pierce',
    threat: 4,
    unlockAct: 1,
    weapon: 'arrow',
    speed: 4.4,
    landDamage: 0,
    steal: 0,
    bounty: 10,
    // 破障艇专剪铁索、排水雷：轻型，射击链优先打它。
    radius: 1.2,
    length: 3.6,
    breaker: { damage: 30, kinds: ['chain', 'mine', 'smartmine'] },
    noSlot: true,
  },
  smokeboat: {
    kind: 'smokeboat',
    name: '烟幕船',
    hp: 85,
    domain: 'surface',
    armorClass: 'light',
    damageType: 'pierce',
    threat: 4,
    unlockAct: 1,
    weapon: 'arrow',
    speed: 3.2,
    landDamage: 0,
    steal: 0,
    bounty: 11,
    // 烟幕船在走廊靠岸的一段放烟：烟里的船不能被索敌（除非被侦察链揭示）。它自己不上岸。
    radius: 1.4,
    length: 4,
    smoke: { radius: 14, linger: 22 },
    noSlot: true,
  },
}

/**
 * 海障链（1.18.3 R3）：建在**海位**上的海上障碍。
 *
 * 海障不是炮：它不开火，靠阻挡与伤害起作用，所以不进 `TIER_LIST`（那是炮与工事的表），
 * 单独一张表。模型走 `OBSTACLE_MODELS`（海面的一段，水线在 y=0，横跨走廊）。
 */
export interface ObstacleDef {
  id: ObstacleKind
  /** 链上的级数（1–4），决定升级路径。 */
  tier: 1 | 2 | 3 | 4
  unlockAct: ActId
  name: string
  icon: string
  blurb: string
  /** 建造（一级）或从上一级升到这一级的价格。 */
  cost: number
  /** 耐久：被撞角船 / 破障艇砸到 0 就报废。 */
  hp: number
  /** 触发半径（米）。 */
  radius: number
  /** 减速比例（0–1）：范围内的船被拖慢。 */
  slow?: number
  /** 每秒伤害（范围内的船持续掉血）。 */
  dps?: number
  /** 拦大船（大船被拦住，会啃它）。 */
  blocksBig?: boolean
  /** 一次性爆炸：触发后障碍报废。`big` = 只对大船触发。 */
  blast?: { damage: number; splash: number; big?: boolean }
}
export const OBSTACLES: Readonly<Record<ObstacleKind, ObstacleDef>> = {
  stakes: {
    id: 'stakes',
    tier: 1,
    unlockAct: 1,
    name: '暗桩',
    icon: '🪵',
    blurb: '古代 · 海位上的斜木桩：经过的船减速并被轻伤（小艇最吃亏）',
    cost: 40,
    hp: 220,
    // 半径只比走廊（船的横向偏移 ±2.5）宽一点：几条走廊在靠岸段很近，圈太大会一个位拦三条线。
    radius: 7,
    slow: 0.45,
    // 轻伤：一艘弓手划艇穿过整段大约掉一半血（不能单靠暗桩守口）。
    dps: 3,
  },
  chain: {
    id: 'chain',
    tier: 2,
    unlockAct: 2,
    name: '拦海铁索',
    icon: '⛓️',
    blurb: '火药 · 横在海面上的铁索：大船过不去（要破障艇来剪），小船照样钻过去',
    cost: 85,
    hp: 320,
    radius: 5,
    blocksBig: true,
  },
  mine: {
    id: 'mine',
    tier: 3,
    unlockAct: 2,
    name: '水雷',
    icon: '💣',
    blurb: '火药 · 锚在海底的球雷：撞上一次就炸，高伤穿甲，之后报废',
    cost: 110,
    hp: 90,
    radius: 5,
    blast: { damage: 95, splash: 5 },
  },
  smartmine: {
    id: 'smartmine',
    tier: 4,
    unlockAct: 3,
    name: '感应水雷',
    icon: '💣',
    blurb: '近现代 · 只认大船的感应雷：小艇压过去没事，大船一碰就吃满伤害',
    cost: 175,
    hp: 110,
    radius: 6,
    blast: { damage: 150, splash: 7, big: true },
  },
}

/** 海障链的升级路径（暗桩 → 拦海铁索 → 水雷 → 感应水雷）。 */
export const OBSTACLE_CHAIN: readonly ObstacleKind[] = ['stakes', 'chain', 'mine', 'smartmine']
/** 走到这一级海障的累计投入（退款、修理、重建都按它算，与工事同一套比例）。 */
export const obstacleInvestment = (id: ObstacleKind): number =>
  OBSTACLE_CHAIN.slice(0, OBSTACLE_CHAIN.indexOf(id) + 1).reduce((n, k) => n + OBSTACLES[k].cost, 0)
/**
 * 海障的退款与重建比例（与工事一致）。水雷是一次性的：重新布雷只按这一级自己的价钱算
 * （不然每次进攻后补一颗雷要付暗桩 + 铁索 + 水雷的六成，比它炸掉的船还贵）。
 */
export const OBSTACLE_RATES = { refund: 0.7, rebuild: 0.6, repair: 0.3 } as const
/** 一条链"一级"的名字、价钱与解锁幕（海障链的一级在 `OBSTACLES` 里，不在 `tiers` 里）。 */
export const chainFirst = (chain: ChainId): { name: string; cost: number; unlockAct: ActId } =>
  chain === 'obstacle' ? OBSTACLES.stakes : CHAINS[chain].tiers[0]!
export const chainFirstName = (chain: ChainId): string => chainFirst(chain).name
/** 这一级海障的下一级（链顶为 null）。 */
export const nextObstacle = (id: ObstacleKind): ObstacleDef | null => {
  const i = OBSTACLE_CHAIN.indexOf(id)
  const next = OBSTACLE_CHAIN[i + 1]
  return next ? OBSTACLES[next] : null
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
  /** 也能打低空单位（风筝）：射击链。 */
  lowAir: boolean
  /** 伤害类型（由链决定，链内不变：升级只变强，不改它克谁）；不开火的为 null。 */
  damageType: DamageType | null
  /** 够得着的作战域。 */
  targets: readonly Domain[]
  /** 索敌优先打的护甲类型（靠前的优先）；其次才是「走得最远的」。 */
  prefer: readonly ArmorClass[]
  /** 工事材质（海盗打它时查 `STRUCTURE_MATRIX`）。 */
  material: Material
  /** 侦察链：半径内的攻击型工事射程提高 `range`（比例），多个取最大。 */
  aura?: { radius: number; range: number }
  /**
   * 侦察链（1.18.3 R3 §3.3 遮蔽）：烟幕中心离这座工事不超过 `reveal` 米就被看穿（烟里的船可以索敌）。
   * 比射程光环远：烟放在走廊靠岸的一段，侦察站在岸上，光环那点距离够不着海面（实测光环判定看穿率 0%）。
   */
  reveal?: number
  /** 工事链：半径内敌船航速降低 `slow`，登陆后洗劫间隔延长 `guard`（比例）；船会优先打它们。 */
  block?: { radius: number; slow: number; guard: number }
  /**
   * 反舰导弹骚扰母船（1.18.0 Q4 / 1.18.3 R4.3）：母船在 `range` 米内就每 `interval` 秒远程打它一发，
   * 削掉甲板上最多 `boats` 艘待放的小船，船体掉 `damage`（穿甲，按巨构倍率；决战前船体保底 60%）。
   */
  harass?: { range: number; interval: number; damage: number; boats: number }
  /**
   * 火攻链：命中后点燃目标（每秒掉血、持续 `seconds` 秒）。对木构工事还会让它停火。
   */
  ignite?: { dps: number; seconds: number }
  /**
   * 1.18.3 R5 守备队：营地派出 `soldiers` 名士兵，站到 `post` 米内最近的行军路上拦登陆兵
   * （没有路在范围内就守在营地边）；每人 `hp` 耐久，射程 `range` 内每 `interval` 秒打一次 `damage`（`dtype`）。
   */
  garrison?: {
    soldiers: number
    hp: number
    damage: number
    interval: number
    range: number
    dtype: DamageType
    post: number
  }
  /**
   * 1.18.3 R5 修理所：半径内的工事每秒回 `hps` 耐久（战斗中也回）、着火立刻扑灭；
   * `rebuild` = 打退一次进攻后，半径内的废墟按重建价的这个比例自动重建（钱不够就不建）；`fleet` = 也修战斗艇。
   */
  repair?: { radius: number; hps: number; rebuild?: number; fleet?: boolean }
  /**
   * 1.18.3 R6 航空队：这座机场 / 直升机坪派出的飞机（每种一架；直升机坪保留机场的双翼机）。
   * 数值在 `AIR_WING`。
   */
  airwing?: readonly WingKind[]
  /**
   * 1.18.3 R6 指挥链：`radius` 米内的开火工事射击间隔缩短 `haste`（比例，多座取最大）；
   * `mark` = 集火标记——指挥所给半径内冲得最靠前的敌人打标记，够得着的工事都改打它，伤害 +`mark`；
   * `salvo` = 齐射——进攻中每 `every` 秒一次，半径内工事同时开火，这一发伤害 +`bonus`。
   */
  command?: { radius: number; haste: number; mark?: number; salvo?: { every: number; bonus: number } }
  /** 补给站链：被动产出（金币/秒）、派出的巡逻车数与车速、补给包收益加成。 */
  supply?: { passive: number; cars: number; carSpeed: number; packBonus: number }
  /** 码头链：巡逻艇数、艇速、一次载货件数。 */
  harbor?: { boats: number; speed: number; capacity: number }
  /** 拆除退款比例。 */
  refundRate: number
  /** 被摧毁后重建的价格比例。 */
  rebuildRate: number
}

/** 每条链的战斗身份：伤害类型、够得着的域、优先打谁。链内各级共用（1.18.3 §3.2「链内类型不变」）。 */
export const CHAIN_COMBAT: Readonly<
  Record<
    ChainId,
    {
      damageType: DamageType | null
      targets: readonly Domain[]
      prefer: readonly ArmorClass[]
      /** 也够得着低空单位（风筝）。 */
      lowAir?: boolean
    }
  >
> = {
  shot: { damageType: 'pierce', targets: ['surface', 'ground'], prefer: ['light'], lowAir: true },
  artillery: { damageType: 'blast', targets: ['surface', 'ground'], prefer: ['shield'] },
  // 重击链不打陆地：兵上岸之后是射击链、炮击链（以及以后的守备队）的活。
  heavy: { damageType: 'ap', targets: ['surface'], prefer: ['plate', 'colossus'] },
  air: { damageType: 'flak', targets: ['air'], prefer: [] },
  recon: { damageType: null, targets: [], prefer: [] },
  // 碉堡、堡垒的射孔机枪。
  works: { damageType: 'pierce', targets: ['surface', 'ground'], prefer: ['light'] },
  // 1.18.3 R3 火攻链：火焰克木盾与帆船，对铁甲差；持续伤害。
  flame: { damageType: 'fire', targets: ['surface', 'ground'], prefer: ['shield'] },
  // 海障链：不开火，作用在海面上的海上障碍（由 `OBSTACLES` 描述）。
  obstacle: { damageType: null, targets: [], prefer: [] },
  supply: { damageType: null, targets: [], prefer: [] },
  harbor: { damageType: null, targets: [], prefer: [] },
  // 1.18.3 R5：守备队的营地与修理所本身不开火（士兵的武器在 `garrison` 字段里）。
  garrison: { damageType: null, targets: [], prefer: [] },
  repair: { damageType: null, targets: [], prefer: [] },
  // 1.18.3 R6：机场与直升机坪本身不开火（飞机的武器在 `AIR_WING`）。
  aviation: { damageType: null, targets: [], prefer: [] },
  command: { damageType: null, targets: [], prefer: [] },
}
/** 材质按级走：一、二级木构，三级石构，四级钢混；个别级按它的样子另定。 */
const MATERIAL_BY_TIER: Readonly<Record<1 | 2 | 3 | 4, Material>> = {
  1: 'wood',
  2: 'wood',
  3: 'stone',
  4: 'concrete',
}
const MATERIAL_OVERRIDE: Partial<Record<TierId, Material>> = { stonewall: 'stone' }

type TierSpec = Omit<
  TierDef,
  'refundRate' | 'rebuildRate' | 'damageType' | 'targets' | 'prefer' | 'material' | 'lowAir'
>
const tiers = (list: readonly TierSpec[]): readonly TierDef[] =>
  list.map((t) => {
    const combat = CHAIN_COMBAT[t.chain]
    return {
      ...t,
      damageType: t.weapon ? combat.damageType : null,
      targets: t.weapon ? combat.targets : [],
      prefer: t.weapon ? combat.prefer : [],
      lowAir: t.weapon !== null && combat.lowAir === true,
      material: MATERIAL_OVERRIDE[t.id] ?? MATERIAL_BY_TIER[t.tier],
      refundRate: 0.7,
      rebuildRate: 0.6,
    }
  })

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
    blurb: '古代 · 穿刺快射，克轻型划艇与登陆兵；打不动木盾和铁甲',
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
    blurb: '古代 · 连发弩箭，射速翻倍；仍是穿刺',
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
    blurb: '火药 · 穿刺重击，一枪一个轻型目标',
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
    blurb: '近现代 · 穿刺连射，扫快艇与登陆兵；铁甲交给重击链',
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
    blurb: '古代 · 爆破溅射，克木盾船、滩头和扎堆的登陆兵',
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
    blurb: '古代 · 青铜炮，爆破更快更准',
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
    blurb: '火药 · 爆破抛射，会预判航向，范围溅射',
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
    blurb: '近现代 · 齐射火箭，大范围爆破覆盖',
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
    blurb: '古代 · 穿甲重弩，优先打铁甲与大船；只打海面，够不着登陆兵',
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
    blurb: '古代 · 高抛重弹砸穿甲板，穿甲、射程远；只打海面',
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
    blurb: '火药 · 长管重炮，穿甲，一炮重创装甲船；只打海面',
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
    blurb: '近现代 · 穿甲导弹，超远射程，专克铁甲与巨构；只打海面。母船进入 120 米内就远程骚扰它（削甲板小船）',
    cost: 280,
    weapon: 'shell',
    range: 40,
    damage: 180,
    interval: 4.0,
    shellSpeed: 60,
    splash: 1.5,
    hp: 250,
    harass: { range: 120, interval: 18, damage: 60, boats: 2 },
  },
  // ---- 防空链：破片，只打空中。第一幕末有火焰风筝，第二幕起有投弹气球（1.18.3 R2） ----
  {
    id: 'watch',
    chain: 'air',
    tier: 1,
    unlockAct: 1,
    name: '瞭望弩台',
    icon: '🔭',
    blurb: '古代 · 塔顶一把朝天的对空弩（破片），只打空中；飞艇来了靠它',
    cost: 60,
    weapon: 'bolt',
    range: 28,
    damage: 14,
    interval: 1.1,
    shellSpeed: 44,
    splash: 0,
    hp: 110,
    airOnly: true,
  },
  {
    id: 'volley',
    chain: 'air',
    tier: 2,
    unlockAct: 2,
    name: '对空排铳',
    icon: '🔫',
    blurb: '火药 · 多管排铳齐射（破片），只打空中；打得动投弹气球',
    cost: 90,
    weapon: 'bullet',
    range: 31,
    damage: 16,
    interval: 0.6,
    shellSpeed: 70,
    splash: 1.5,
    hp: 160,
    airOnly: true,
  },
  {
    id: 'flak',
    chain: 'air',
    tier: 3,
    unlockAct: 3,
    name: '高射炮',
    icon: '🔫',
    blurb: '近现代 · 破片，只打空中，范围杀伤',
    cost: 130,
    weapon: 'shell',
    range: 34,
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
    blurb: '近现代 · 破片导弹，只打空中，自动锁定',
    cost: 190,
    weapon: 'shell',
    range: 42,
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
    blurb: '古代 · 附近工事射程 +8%；看得穿 55 米内的烟幕',
    cost: 70,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 110,
    aura: { radius: 22, range: 0.08 },
    reveal: 55,
  },
  {
    id: 'lamp',
    chain: 'recon',
    tier: 2,
    unlockAct: 1,
    name: '灯塔',
    icon: '🏮',
    blurb: '古代 · 附近工事射程 +14%；看得穿 60 米内的烟幕',
    cost: 100,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 140,
    aura: { radius: 24, range: 0.14 },
    reveal: 60,
  },
  {
    id: 'signal',
    chain: 'recon',
    tier: 3,
    unlockAct: 2,
    name: '信号塔',
    icon: '📡',
    blurb: '火药 · 附近工事射程 +20%；看得穿 66 米内的烟幕',
    cost: 150,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 170,
    aura: { radius: 26, range: 0.2 },
    reveal: 66,
  },
  {
    id: 'radar',
    chain: 'recon',
    tier: 4,
    unlockAct: 3,
    name: '雷达站',
    icon: '📡',
    blurb: '近现代 · 附近工事射程 +28%，覆盖更广；看得穿 80 米内的烟幕',
    cost: 210,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 200,
    aura: { radius: 30, range: 0.28 },
    reveal: 80,
  },
  // ---- 航空队（1.18.3 R6，近现代）：机场派双翼机巡逻截击，直升机坪再加一架武装直升机打船 ----
  {
    id: 'airstrip',
    chain: 'aviation',
    tier: 1,
    unlockAct: 3,
    name: '野战机场',
    icon: '🛩',
    blurb: '近现代 · 派一架双翼机在附近巡逻，截击直升机与轰炸机（也扫射小船）；被击落 30 秒后补机。有雷达站时巡逻半径 +40%',
    cost: 190,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 260,
    airwing: ['biplane'],
  },
  {
    id: 'helipad',
    chain: 'aviation',
    tier: 2,
    unlockAct: 3,
    name: '直升机坪',
    icon: '🚁',
    blurb: '近现代 · 双翼机之外再派一架武装直升机，用穿甲火箭打铁甲船和上岸的重装兵',
    cost: 220,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 340,
    airwing: ['biplane', 'heli'],
  },
  // ---- 指挥链（1.18.3 R6）：不开火，让附近的工事打得更快、更齐 ----
  {
    id: 'horn',
    chain: 'command',
    tier: 1,
    unlockAct: 1,
    name: '号角台',
    icon: '📯',
    blurb: '古代 · 号令附近 18 米内的工事：射击间隔 -12%',
    cost: 80,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 160,
    command: { radius: 18, haste: 0.12 },
  },
  {
    id: 'commandpost',
    chain: 'command',
    tier: 2,
    unlockAct: 2,
    name: '指挥所',
    icon: '📯',
    blurb: '火药 · 22 米内射击间隔 -16%；集火标记：给冲得最靠前的敌人打标记，附近工事一齐打它，伤害 +25%',
    cost: 140,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 260,
    command: { radius: 22, haste: 0.16, mark: 0.25 },
  },
  {
    id: 'opscenter',
    chain: 'command',
    tier: 3,
    unlockAct: 3,
    name: '作战中心',
    icon: '📯',
    blurb: '近现代 · 26 米内射击间隔 -20%，集火 +30%；齐射：进攻中每 30 秒附近工事同时开火，这一发伤害 +50%',
    cost: 210,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 360,
    command: { radius: 26, haste: 0.2, mark: 0.3, salvo: { every: 30, bonus: 0.5 } },
  },
  // ---- 工事链（拦截）：拖慢靠岸的船、拖慢登陆后的洗劫，还吸引敌船火力 ----
  {
    id: 'palisade',
    chain: 'works',
    tier: 1,
    unlockAct: 1,
    name: '木栅',
    icon: '🧱',
    blurb: '古代 · 木构：拖慢近岸敌船 25%，洗劫间隔 +30%；怕火',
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
    blurb: '古代 · 石构：拖慢 35%，洗劫间隔 +50%，更耐打',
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
  // ---- 火攻链（1.18.3 R3）：火焰，克木盾与帆船；对铁甲差；命中后点燃（持续掉血） ----
  {
    id: 'firearrow',
    chain: 'flame',
    tier: 1,
    unlockAct: 1,
    name: '火矢台',
    icon: '🔥',
    blurb: '古代 · 火箭匣喷火矢：克木盾与帆船，点燃后持续掉血；对铁甲很差',
    cost: 75,
    weapon: 'arrow',
    range: 23,
    damage: 11,
    interval: 0.8,
    shellSpeed: 38,
    splash: 0,
    hp: 120,
    ignite: { dps: 6, seconds: 4 },
  },
  {
    id: 'naphtha',
    chain: 'flame',
    tier: 2,
    unlockAct: 1,
    name: '猛火油柜',
    icon: '🔥',
    blurb: '古代 · 青铜油柜喷火油：小范围溅射，点燃更久',
    cost: 105,
    weapon: 'shell',
    range: 25,
    damage: 24,
    interval: 1.6,
    shellSpeed: 24,
    splash: 1.8,
    hp: 150,
    ignite: { dps: 9, seconds: 5 },
  },
  {
    id: 'hotshot',
    chain: 'flame',
    tier: 3,
    unlockAct: 2,
    name: '红热弹炉炮',
    icon: '🔥',
    blurb: '火药 · 炉口烧红的短管炮：溅射与点燃都强',
    cost: 165,
    weapon: 'shell',
    range: 27,
    damage: 36,
    interval: 1.5,
    shellSpeed: 30,
    splash: 2.4,
    hp: 200,
    ignite: { dps: 14, seconds: 5 },
  },
  {
    id: 'incendiary',
    chain: 'flame',
    tier: 4,
    unlockAct: 3,
    name: '燃烧火箭',
    icon: '🔥',
    blurb: '近现代 · 多管火箭齐射：整片点燃，铁甲也扛不住',
    cost: 235,
    weapon: 'shell',
    range: 29,
    damage: 52,
    interval: 1.2,
    shellSpeed: 36,
    splash: 3,
    hp: 240,
    ignite: { dps: 20, seconds: 6 },
  },
  // ---- 守备队（1.18.3 R5，机动部队）：营地不开火，士兵站在行军路上拦登陆兵 ----
  {
    id: 'militia',
    chain: 'garrison',
    tier: 1,
    unlockAct: 1,
    name: '民兵营',
    icon: '🛡',
    blurb: '古代 · 三名长矛民兵站到附近的行军路上，挡住登陆兵并近身刺杀（穿刺）',
    cost: 70,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 180,
    garrison: { soldiers: 3, hp: 120, damage: 9, interval: 1, range: 4, dtype: 'pierce', post: 22 },
  },
  {
    id: 'musketeers',
    chain: 'garrison',
    tier: 2,
    unlockAct: 2,
    name: '火枪队营',
    icon: '🛡',
    blurb: '火药 · 三名火枪兵：挡路之外还能在 9 米内开枪；爆破对木盾（盾兵）更狠',
    cost: 120,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 260,
    garrison: { soldiers: 3, hp: 200, damage: 16, interval: 1.2, range: 10, dtype: 'blast', post: 24 },
  },
  {
    id: 'mgsquad',
    chain: 'garrison',
    tier: 3,
    unlockAct: 3,
    name: '机枪班',
    icon: '🛡',
    blurb: '近现代 · 三人机枪班：12 米内连射，穿甲弹打得动重装兵',
    cost: 190,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 360,
    garrison: { soldiers: 3, hp: 300, damage: 12, interval: 0.4, range: 12, dtype: 'ap', post: 26 },
  },
  // ---- 修理所（1.18.3 R5，后勤）：修工事、灭火；二级起自动重建废墟，三级也修战斗艇 ----
  {
    id: 'workshop',
    chain: 'repair',
    tier: 1,
    unlockAct: 1,
    name: '工匠棚',
    icon: '🔧',
    blurb: '后勤 · 18 米内的工事每秒回 2 点耐久（战斗中也回），着火立刻扑灭',
    cost: 80,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 160,
    repair: { radius: 18, hps: 2 },
  },
  {
    id: 'engineers',
    chain: 'repair',
    tier: 2,
    unlockAct: 2,
    name: '工程队',
    icon: '🔧',
    blurb: '后勤 · 22 米内每秒回 3 点；打退一次进攻后，范围内的废墟半价自动重建',
    cost: 120,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 220,
    repair: { radius: 22, hps: 3, rebuild: 0.5 },
  },
  {
    id: 'sappercamp',
    chain: 'repair',
    tier: 3,
    unlockAct: 3,
    name: '工兵营',
    icon: '🔧',
    blurb: '后勤 · 28 米内每秒回 5 点、废墟半价自动重建，还修停在码头边的战斗艇',
    cost: 170,
    weapon: null,
    range: 0,
    damage: 0,
    interval: 1,
    shellSpeed: 0,
    splash: 0,
    hp: 300,
    repair: { radius: 28, hps: 5, rebuild: 0.5, fleet: true },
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
    category: 'fire',
    sites: ['tower', 'ground'],
    tiers: chainTiers('shot'),
  },
  artillery: {
    id: 'artillery',
    name: '炮击链',
    icon: '💣',
    category: 'fire',
    sites: ['tower', 'ground'],
    tiers: chainTiers('artillery'),
  },
  heavy: {
    id: 'heavy',
    name: '重击链',
    icon: '⚒️',
    category: 'fire',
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
    category: 'command',
    sites: ['ground'],
    tiers: chainTiers('recon'),
  },
  // 1.18.3 R3 火攻链：火焰，克木盾与帆船；海障链：建在海位上的海上障碍。
  flame: {
    id: 'flame',
    name: '火攻链',
    icon: '🔥',
    category: 'fire',
    sites: ['tower', 'ground'],
    tiers: chainTiers('flame'),
  },
  obstacle: {
    id: 'obstacle',
    name: '海障链',
    icon: '⛓️',
    category: 'works',
    sites: ['sea'],
    tiers: [],
  },
  works: {
    id: 'works',
    name: '工事链',
    icon: '🧱',
    category: 'works',
    sites: ['ground'],
    tiers: chainTiers('works'),
  },
  // 1.18.3 R5：守备队（机动部队）、修理所（后勤工程）。
  garrison: {
    id: 'garrison',
    name: '守备队',
    icon: '🛡',
    category: 'mobile',
    sites: ['ground'],
    tiers: chainTiers('garrison'),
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
  command: {
    id: 'command',
    name: '指挥链',
    icon: '📯',
    category: 'command',
    sites: ['ground'],
    tiers: chainTiers('command'),
  },
  aviation: {
    id: 'aviation',
    name: '航空队',
    icon: '🛩',
    category: 'air',
    sites: ['ground'],
    tiers: chainTiers('aviation'),
  },
  repair: {
    id: 'repair',
    name: '修理所',
    icon: '🔧',
    category: 'logistics',
    sites: ['ground'],
    tiers: chainTiers('repair'),
  },
}
export const CHAIN_LIST: readonly ChainDef[] = Object.values(CHAINS)
export const isChainId = (id: unknown): id is ChainId =>
  typeof id === 'string' && Object.hasOwn(CHAINS, id)

/** `fromAct`：从第几幕起显示这个标签（第一幕末就有火焰风筝，所以防空从第一幕起就在）。 */
export const CATEGORIES: readonly {
  id: BuildCategory
  label: string
  icon: string
  fromAct: ActId
}[] = [
  { id: 'fire', label: '岸防火力', icon: '⚔️', fromAct: 1 },
  { id: 'air', label: '防空', icon: '🛩', fromAct: 1 },
  { id: 'works', label: '工事障碍', icon: '🧱', fromAct: 1 },
  { id: 'command', label: '侦察指挥', icon: '📡', fromAct: 1 },
  // 1.18.3 R5：守备队第一幕就有（民兵营），机动部队标签从第一幕起显示。
  { id: 'mobile', label: '机动部队', icon: '🚤', fromAct: 1 },
  { id: 'logistics', label: '后勤工程', icon: '📦', fromAct: 1 },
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
  zone: 'bay' | 'coast' | 'fort' | 'inland' | 'dock' | 'sea'
  /** 位类型：决定能建哪些链（塔位 / 高地位 / 拦截位 / 海位）。 */
  site: SiteKind
  label: string
  x: number
  z: number
  /** 炮位台面比地面高出多少（要塞角楼顶）。默认 0。 */
  lift?: number
  /** 炮位整体缩放（角楼顶比较小）。默认 1。 */
  scale?: number
  /** 朝向（弧度）：海位上的障碍段要横跨走廊，渲染时用。 */
  yaw?: number
}

export const CORE = { maxHp: 30 }
/**
 * 数值版本（战报用，1.18.3 战报 v1）：改了任何影响平衡的数值或规则就改这一串，
 * 战报带着它，分析时不同版本的数据分开看（照钓鱼的 `FISHING_LOG_REVISION`）。
 */
export const DEFENSE_BALANCE_REVISION = '1.18.3-r6.1'
export const START_COINS = 300

/** 点燃（1.18.3 §3.3）：火焰伤害留下燃烧，持续掉血。 */
/**
 * 我方火攻链点燃敌船的每秒伤害与秒数由各级自己的 `ignite` 字段给；这里是海盗的火点燃我方工事：
 * 火船、风筝这类火焰伤害打中**木构**工事，它停火 `towerSeconds` 秒并每秒掉 `towerDps` 耐久（烧不到 1 以下）；石构以上不吃。
 */
export const IGNITE = {
  towerSeconds: 3,
  towerDps: 6,
}

/** 海障与破障（1.18.3 §3.6 克制环 4）。 */
export const OBSTACLE = {
  /** 拦海铁索拦住大船时，大船每秒啃它的伤害（链子终究会被啃断，不会把进攻永久卡死）。 */
  chainGnaw: 18,
  /** 破障单位（撞角船 / 破障艇）停下开打的距离（米）：只砸自己航线上够得着的。 */
  reach: 8,
}

/**
 * 烟幕船在走廊的哪一段放烟（0 = 环线入口，1 = 登陆口）。
 * 放在靠岸的一段：烟要盖住工事的开火范围才有用，放太靠外等于没放。
 */
export const SMOKE_DROP = 0.78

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
export type GroundKind = 'marine' | 'shieldman' | 'engineer' | 'heavy'
export const MARINE_ACT: Readonly<
  Record<
    ActId,
    { hp: number; armorClass: ArmorClass; extra: number; mix: Readonly<Record<GroundKind, number>> }
  >
> = {
  // 1.18.3 R1：普通登陆兵一律轻型（射击链的本职），强度靠耐久倍率。
  // 1.18.3 R5：第二幕起混入盾兵（木盾，射击链打不动）和工兵（专拆陆障），第三幕再加重装兵（铁甲）——
  // `mix` 是每艘船放下的兵里各兵种的比例（按顺序轮着放，确定性）。
  1: { hp: 1, armorClass: 'light', extra: 1, mix: { marine: 1, shieldman: 0, engineer: 0, heavy: 0 } },
  2: {
    // 1.18.3 R5：混入变种后整体耐久倍率下调（2.4 → 2.0），变种更难打，总量不变得更多。
    hp: 2.0,
    armorClass: 'light',
    extra: 2,
    mix: { marine: 0.5, shieldman: 0.3, engineer: 0.2, heavy: 0 },
  },
  3: {
    // 1.18.3 R5：同上（5 → 4）。
    hp: 4,
    armorClass: 'light',
    extra: 3,
    mix: { marine: 0.5, shieldman: 0.2, engineer: 0.15, heavy: 0.15 },
  },
}

/**
 * 1.18.3 R5 · 海防舰队：码头链每一级附带一艘战斗艇（军港与打捞码头共用一个码头位）。
 * 由码头推导、不单独存档、全自动：集结和出击时开到主攻走廊外段迎敌，平时停在码头边；被击沉后回港重整。
 */
export type FleetKind = 'guardboat' | 'gunsloop' | 'torpedoboat'
export interface FleetDef {
  kind: FleetKind
  name: string
  hp: number
  speed: number
  range: number
  damage: number
  interval: number
  damageType: DamageType
  splash: number
  prefer: readonly ArmorClass[]
}
export const FLEET: Readonly<Record<FleetKind, FleetDef>> = {
  guardboat: {
    kind: 'guardboat',
    name: '哨船',
    hp: 180,
    speed: 6,
    range: 22,
    damage: 9,
    interval: 0.9,
    damageType: 'pierce',
    splash: 0,
    prefer: ['light'],
  },
  gunsloop: {
    kind: 'gunsloop',
    name: '炮舰',
    hp: 320,
    speed: 5.5,
    range: 26,
    damage: 30,
    interval: 2.2,
    damageType: 'blast',
    splash: 2,
    prefer: ['shield'],
  },
  torpedoboat: {
    kind: 'torpedoboat',
    name: '鱼雷艇',
    hp: 380,
    speed: 7,
    range: 30,
    damage: 110,
    interval: 4,
    damageType: 'ap',
    splash: 0,
    prefer: ['plate', 'colossus'],
  },
}
/** 码头链每一级对应的战斗艇。 */
export const HARBOR_FLEET: Readonly<Partial<Record<TierId, FleetKind>>> = {
  pier: 'guardboat',
  shipyard: 'gunsloop',
  portoffice: 'torpedoboat',
}
/**
 * 1.18.3 R6 航空队的飞机。`targets` 够得着的作战域，`prefer` 先打的护甲；`patrol` 离机场多远以内的敌人会去截
 * （有雷达站时 ×`AIR_WING_TUNING.radarPatrol`）；`altitude` 巡航高度（台面以上）。
 */
export type WingKind = 'biplane' | 'heli'
export interface WingDef {
  kind: WingKind
  name: string
  hp: number
  speed: number
  range: number
  damage: number
  interval: number
  damageType: DamageType
  splash: number
  targets: readonly Domain[]
  prefer: readonly ArmorClass[]
  /** 同样够得着时先打这几种（双翼机专截轰炸机：直升机悬停好打，不先截的话轰炸机永远没人管）。 */
  preferKinds?: readonly EnemyKind[]
  patrol: number
  altitude: number
}
export const AIR_WING: Readonly<Record<WingKind, WingDef>> = {
  biplane: {
    kind: 'biplane',
    name: '双翼机',
    hp: 240,
    speed: 14,
    range: 16,
    damage: 20,
    interval: 0.4,
    // 机枪（穿刺）：打飞行器 ×1、打小船 ×1.25；防空链的高射炮打飞机更狠（×1.5），飞机胜在会追。
    damageType: 'pierce',
    splash: 0,
    targets: ['air', 'surface'],
    prefer: ['flyer', 'light'],
    preferKinds: ['seabomber'],
    patrol: 40,
    altitude: 12,
  },
  heli: {
    kind: 'heli',
    name: '武装直升机',
    hp: 380,
    speed: 8,
    range: 20,
    damage: 80,
    interval: 2.4,
    damageType: 'ap',
    splash: 1.5,
    targets: ['surface', 'ground'],
    prefer: ['plate', 'colossus'],
    patrol: 44,
    altitude: 8,
  },
}
export const AIR_WING_TUNING = {
  /** 被击落后多久补机。 */
  respawn: 30,
  /** 岛上有雷达站：巡逻半径乘这个（雷达引导截击）。 */
  radarPatrol: 1.4,
  /** 没活干时绕机场盘旋的半径（直升机落回机坪）。 */
  loiter: 7,
}

/** 舰队与守备队的节奏：被击沉 / 阵亡后多久回来；战斗艇在主攻走廊的哪一段迎敌（0 = 环线入口，1 = 登陆口）。 */
export const MOBILE = {
  boatRespawn: 35,
  soldierRespawn: 14,
  fleetPost: 0.55,
  /** 登陆兵被士兵或陆障挡住的距离（米）。 */
  blockReach: 1.8,
  /** 陆障挡路：工事链的工事离登陆兵脚下不到这么远就得先打穿它。 */
  worksReach: 3.6,
}

/** 三幕的脚本：每幕几次常规进攻、兵力预算（基数 + 每次递增）、幕末高潮的倍数、这一幕会出的船。 */
export interface ActDef {
  act: ActId
  assaults: number
  budget: readonly [base: number, perAssault: number]
  climax: number
  enemies: readonly EnemyKind[]
  /** 只通过战术出场的特种单位（空袭的风筝 / 气球、炮击压制的臼炮船、破桩的撞角船与破障艇、烟幕突击的烟幕船）：不进常规编队。 */
  raiders: readonly EnemyKind[]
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
    // 第一幕只在幕末总攻里放风筝：第一次看见「天上也来」。撞角船第一幕就有（破桩战术）。
    raiders: ['kite', 'ram'],
    prongs: [1, 1, 1, 1, 2],
    reward: 180,
  },
  2: {
    act: 2,
    assaults: 5,
    budget: [24, 5],
    climax: 2,
    enemies: ['skiff', 'longboat', 'gunboat', 'transport', 'fireship'],
    raiders: ['kite', 'bomballoon', 'bombketch', 'ram', 'sapper', 'smokeboat'],
    prongs: [1, 1, 2, 1, 2, 2],
    reward: 160,
  },
  3: {
    act: 3,
    assaults: 5,
    budget: [44, 7],
    climax: 2.2,
    // 1.18.3 R6：装甲登陆艇进常规编队（铁甲 + 6 名登陆兵）。
    enemies: ['longboat', 'gunboat', 'transport', 'raider', 'fireship', 'lander'],
    // 1.18.3 R6：第三幕的空袭换成武装直升机与水上轰炸机，炮击压制换成火箭艇
    // （2026-11-11 试玩反馈：第三幕还是风筝气球，不像近现代）。
    raiders: ['gunheli', 'seabomber', 'rocketboat', 'ram', 'sapper', 'smokeboat'],
    // 第三幕：只有两个登陆口（海湾沙滩 + 要塞岸），常规进攻与总攻都是两路齐发。
    prongs: [2, 2, 2, 2, 2, 2],
    reward: 0,
  },
}

/** 战术：蜂群 = 第一幕的默认打法（行为与 1.18.0 之前一致），其余几种第二幕起由指挥官挑选。 */
export type TacticId =
  | 'swarm'
  | 'suppress'
  | 'feint'
  | 'fireship'
  | 'airRaid'
  | 'bombard'
  /** 1.18.3 R3：破桩（撞角船开路 + 蜂群）、烟幕突击（烟幕船放烟掩护登陆）。 */
  | 'breach'
  | 'smoke'
  /**
   * 1.18.3 R6 第三幕：立体强攻（直升机、轰炸机、火箭艇、装甲登陆艇同时上）、
   * 斩首（直升机群专打指挥链、雷达站、机场——玩家的「大脑」）。
   */
  | 'combined'
  | 'decapitation'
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
  airRaid: {
    id: 'airRaid',
    name: '空袭',
    unlockAct: 2,
    blurb: '火攻飞艇和投弹气球从母船直飞工事头顶，优先炸重炮：防空链打下来，箭塔只够得着低空飞艇',
  },
  bombard: {
    id: 'bombard',
    name: '炮击压制',
    unlockAct: 2,
    blurb: '臼炮船停在外海抛射，不靠岸：重击链远程点掉，否则只能挨打到它打完驶离',
  },
  breach: {
    id: 'breach',
    name: '破桩',
    unlockAct: 1,
    blurb: '撞角船在前头撞开暗桩与铁索，蜂群跟在后面冲滩：射击链优先打掉撞角船',
  },
  smoke: {
    id: 'smoke',
    name: '烟幕突击',
    unlockAct: 2,
    blurb: '烟幕船在走廊靠岸处放烟，烟里的船不能被索敌：侦察链揭示烟幕，或先打掉烟幕船',
  },
  combined: {
    id: 'combined',
    name: '立体强攻',
    unlockAct: 3,
    blurb: '直升机、轰炸机、火箭艇和装甲登陆艇一齐上：防空、重击、射击三条链缺一条就被撕开',
  },
  decapitation: {
    id: 'decapitation',
    name: '斩首',
    unlockAct: 3,
    blurb: '直升机群绕开炮台，专打指挥链、雷达站和机场：把防空和战斗机布在「大脑」旁边',
  },
}
/**
 * 第二幕起指挥官在这几种之间轮换（蜂群只在第一幕；第一幕幕末总攻另带一批风筝）。
 * 1.18.3 R3：破桩（撞角船开路）是第一幕解锁的战术，但后面几幕还会用——海障链一直在，
 * 没有船来撞它，那条链就白建了；烟幕突击第二幕起。
 */
export const TACTIC_POOL: readonly TacticId[] = [
  'suppress',
  'fireship',
  'feint',
  'airRaid',
  'bombard',
  'smoke',
  'breach',
  // 1.18.3 R6：第三幕才解锁。
  'combined',
  'decapitation',
]
/** 第一幕的战术池：蜂群与破桩（撞角船开路 + 蜂群冲滩）。 */
export const ACT1_TACTIC_POOL: readonly TacticId[] = ['swarm', 'breach']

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
  airRaid: {
    /** 在进攻预算之外，额外给空中单位这么多比例的点数；其中气球占多少（第二幕起），风筝至少 / 至多几只。 */
    share: 0.3,
    balloonShare: 0.75,
    /**
     * 气球成群来：每次空袭至少几只（按幕）。2026-11-11 试玩反馈：只来一只，一座对空排铳几秒就打掉，看不出空袭的威胁。
     */
    minBalloons: { 1: 0, 2: 2, 3: 2 } as Readonly<Record<ActId, number>>,
    minKites: 3,
    maxKites: 8,
    /** 第三幕：武装直升机至少 / 至多几架（轰炸机按 `minBalloons` 算「重型」那一份）。 */
    minHelis: 2,
    maxHelis: 4,
    /** 第一幕幕末总攻：只有风筝，占预算的比例。 */
    act1Share: 0.2,
  },
  bombard: {
    /** 在进攻预算之外，额外给臼炮船这么多比例的点数，以及至少几艘。 */
    share: 0.25,
    minCount: 1,
    maxCount: 3,
  },
  breach: {
    /**
     * 破桩：撞角船在前头撞开暗桩与铁索，常规船队跟在后面冲滩。
     * 撞角船与破障艇从本次进攻的预算里出（`share` 是占比），不占甲板小船位；它们砸完海障就撤，不登陆。
     */
    share: 0.15,
    minCount: 1,
    maxCount: 2,
    /** 破障艇（剪铁索、排水雷）跟着来的比例；第一幕不放（铁索第二幕才有）。 */
    sapperShare: 0.1,
    sapperCount: 1,
  },
  smoke: {
    /**
     * 烟幕突击：烟幕船在走廊靠岸处放烟，烟里的船不能被索敌，登陆兵照样上岸。
     * 烟幕船也从本次进攻的预算里出（不登陆、不抢金币），换来给船队的掩护。
     */
    share: 0.12,
    minCount: 1,
    maxCount: 1,
  },
  /**
   * 1.18.3 R6 立体强攻：空袭与炮击压制的额外点数都给，但各打 `pile` 折；
   * 装甲登陆艇从本次预算里出 `landerShare`（至少 / 至多几艘）。
   */
  combined: { pile: 0.7, landerShare: 0.3, minLanders: 2, maxLanders: 4 },
  /** 1.18.3 R6 斩首：额外点数里给直升机的比例，至少几架（上限是直升机的在场上限）。 */
  decapitation: { share: 0.35, minHelis: 3 },
  /** 幕末总攻里特种单位额外点数的折扣。 */
  climaxExtra: 0.3,
  /** 指挥官按防守缺口选战术（1.18.3 §7.1）：对空每秒伤害低于这个数算「没防空」，对铁甲低于这个数算「没重炮」。 */
  gap: { air: 12, plate: 20, weight: { 1: 0, 2: 1.5, 3: 3 } as Readonly<Record<ActId, number>> },
} as const

/**
 * 母船实体化（1.18.3 R4 §7.2）：三条伤损线——
 * - 船体 `hull`：所有伤害都扣（按巨构倍率），决战前保底 `floor`，决战里归零就沉、通关；
 * - 帆 `sails`：火焰伤害另外烧帆，帆越破母船开得越慢（帆全毁时航速 × `sailSlow`）；
 * - 甲板：爆破伤害另外炸甲板，每攒够 `deckPerBoat` 炸掉一艘待放的小船。
 * 三种伤害各有用处，决战不会变成只堆反舰导弹。
 */
export const MOTHERSHIP = {
  hull: 3600,
  floor: 0.6,
  sails: 500,
  sailSlow: 0.55,
  deckPerBoat: 160,
  /** 命中判定半径（母船长约 36 米）。 */
  radius: 10,
}

/** 护卫舰（1.18.3 R4.2）：巨构护甲、可击沉；第二幕起有舷炮（能打垮工事）。击沉后本幕少一路，下一幕补回。 */
export const ESCORT = {
  hp: { 1: 420, 2: 700, 3: 1000 } as Readonly<Record<ActId, number>>,
  radius: 4,
  guns: { fromAct: 2 as ActId, range: 34, damage: 8, interval: 7 },
}

/** 打沉一艘护卫舰的赏金。 */
export const ESCORT_BOUNTY = 60

/**
 * 第三幕决战（1.18.3 R4.4）：总攻打退后母船不走，轮流开进各登陆口的决战泊位
 * （登陆口那几条走廊里水够深、离登陆口最近的点），停 `hold` 秒：舷炮压制、导弹点名、放一波登陆船，再退出去换下一个口。
 * 船体归零才通关。每一波登陆船比上一波多 `wave[1]` 点，守不住的防线迟早被压垮——一定有结局。
 */
export const DECISIVE = {
  /** 泊位要求的离障碍距离（米）：母船块头大，窄水道进不去；开得进 `minDepth` 米以上的走廊才算泊位。 */
  clearance: 12,
  minDepth: 20,
  /** 在泊位停多久（秒）、进出泊位的航速。 */
  hold: 45,
  speed: 2.2,
  /** 停稳后多久放这一波、每一波的预算（基数, 每波递增）。 */
  waveDelay: 6,
  wave: [12, 6] as const,
  /** 导弹（第三幕母船的导弹架）：射程、间隔、伤害（穿甲）。 */
  missile: { range: 90, interval: 11, damage: 70 },
  /** 决战里母船补船更快。 */
  restockEvery: 2.5,
}

/**
 * 母船舷炮（第二幕加装后）：集结/出击时往岸边靠近一些，周期性炮击射程内最近的工事。
 * 1.18.3 R4.5：能打垮工事；每一炮之前 `warn` 秒发预备事件（炮口冒烟、音效），玩家看得见要挨炮。
 */
export const BROADSIDE = {
  fromAct: 2 as ActId,
  /** 集结时朝岛方向靠近走廊入口多少米（吊下水的小船排位同步外移）、靠近的速度。 */
  advance: 12,
  advanceSpeed: 1.5,
  range: 46,
  /**
   * 爆破伤害：按材质结算，石构 ×1.25。一次进攻 7–10 炮，够拆掉一座没人修的一级工事（设计稿 §7.4 的量级）。
   * 2026-11-11 扫参：28 时认真布防按 10 种开局 0/10 通关，12 时 2/10，8 时 5/10（R3 是 7/10）。
   */
  damage: 8,
  interval: 9,
  /** 开炮前多少秒发预备事件（`broadsideReady`）。 */
  warn: 2.5,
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
  /** 每次进攻打退后，受损的工事回复这么多比例的耐久（1.18.3 R4.5：25% → 10%，以后由修理所补）。 */
  assaultHeal: 0.1,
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
