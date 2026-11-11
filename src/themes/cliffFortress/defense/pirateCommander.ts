import {
  ACT1_TACTIC_POOL,
  ACTS,
  BROADSIDE,
  COMMANDER,
  DECISIVE,
  ENEMIES,
  ESCORT,
  MOTHERSHIP,
  damageMultiplier,
  TACTICS,
  TACTIC_POOL,
  TACTIC_TUNING,
  type ActId,
  type DamageType,
  type EnemyKind,
  type TacticId,
  type XZ,
} from './defenseData'
import type { Corridor, GateId, SeaMap } from './map/seaMap'
import { buildRoute, routePose, type Route } from './routes'

/**
 * 海盗指挥官与海盗舰队（1.18.0 A1，试玩第一轮修订）：纯逻辑、确定性。
 *
 * **舰队** = 母船 + 护卫舰（第一幕 1 艘、第二幕 2 艘、第三幕 3 艘）。母船**只朝一个方向**绕群岛最外圈航行，
 * 起步慢慢加速、到点慢慢刹停，从不掉头；护卫舰平时在母船后面列队跟着。
 *
 * 每次进攻的节奏（玩家在海上都看得见）：
 *
 *   巡航（选目标，母船朝目标走廊的入口开）→ 侦察（快到时放一艘侦察船去摸登陆口的布防，回来报信）
 *   → 集结（母船刹停，小船一艘艘吊下水，在船舷边排好）→ 出击（排好的船一艘接一艘冲向登陆口）
 *   → 撤退（母船重新起步离开，补船）→ 巡航…
 *
 * - **多路进攻**：每次进攻几路由 `ACTS[act].prongs` 定。主攻由母船带；另外几路由护卫舰各自脱离编队，
 *   开到别的登陆口外面放船（现在只有两个登陆口，第三幕两路齐发 = 全面战争）。
 * - **侦察**：侦察船平安回去，这次进攻兵力 +10%；被击沉，兵力 -10% 并有赏金。
 * - **紧张度** 0–1：玩家守得稳就升（巡航变短、兵力变多），被登陆、被拆工事就降（给喘息）。
 * - **战术**（1.18.0 A2.5，第二幕起）：每次进攻开始巡航时选一种或两种（见 `pickTactics`）——
 *   掩护突击（炮艇先停在射程外压制，运输船等压制开始后再冲）、佯攻（护卫舰那一路先放小股船，母船主攻晚几秒）、
 *   火船（不开火、直冲最近的工事自爆）。第一幕永远是「蜂群」，行为与此前完全一致。
 * - **舷炮**：第二幕起母船集结时朝岸边靠近一些，周期性炮击射程内最近的工事（只掉耐久，不会打死、不碰防线）。
 * - **幕**：每幕若干次常规进攻，之后一次「幕末总攻」；打退总攻进入下一幕；第三幕总攻打退 = 通关。
 */

/**
 * 整备期（`prep`）：游戏开局与每次过幕之后。母船停在海上待命，没有倒计时，等玩家「启航」才进入该幕巡航；
 * 期间可以建造、升级、拆除、重建、修理，但被动收入、刷包、打捞全部暂停（防止无限刷钱）。
 */
/** `decisive`：第三幕总攻打退之后的决战（1.18.3 R4.4），母船船体归零才通关。 */
export type CommanderPhase = 'prep' | 'cruise' | 'muster' | 'assault' | 'retreat' | 'decisive'
export type ScoutState = 'none' | 'out' | 'back' | 'lost'
export type EscortMode = 'follow' | 'detach' | 'station' | 'rejoin'

export interface EscortState {
  /** 编号（被击沉后数组下标不变，炮弹按编号认船）。 */
  uid: number
  /** 耐久（1.18.3 R4.2：巨构护甲，可击沉）。 */
  hp: number
  maxHp: number
  /** 被击沉了：本幕不再带队，下一幕补回；`sink` 是下沉动画进度 0→1。 */
  sunk: boolean
  sink: number
  /** 舷炮的倒计时（第二幕起）。 */
  gunTimer: number
  /** 在环线上的弧长位置。 */
  s: number
  /** 此刻的速度（≥ 0），方向见 `dir`。 */
  v: number
  dir: 1 | -1
  mode: EscortMode
  /** 脱离编队时要开到的环线位置。 */
  targetS: number
}

export interface MothershipState {
  /** 环线弧长位置（只增不减，取模）。 */
  s: number
  /** 此刻的航速（≥ 0）：起步加速、到点刹车。 */
  v: number
  /** 甲板上待放的小船。 */
  stock: number
  stockMax: number
  restockTimer: number
  escorts: EscortState[]
  /** 舷炮：母船朝岸边靠近了多远（米，0 = 停在环线上）、靠近的方向（单位向量）、下一炮的倒计时。 */
  inshore: number
  inshoreDir: XZ
  broadsideTimer: number
  /** 这一炮的预备事件发过了没有（R4.5）。 */
  broadsideWarned: boolean
  /** 船体耐久（1.18.3 R4.1）：决战前保底 `MOTHERSHIP.floor`。 */
  hp: number
  maxHp: number
  /** 帆的完好度 0–1：火烧掉，越低开得越慢。 */
  sails: number
  /** 甲板攒下的爆破伤害（每攒够 `MOTHERSHIP.deckPerBoat` 炸掉一艘待放的小船）。 */
  deck: number
  /** 挨了反舰导弹骚扰后张满帆躲开的剩余秒数。 */
  evade: number
  /** 决战：开进某个登陆口的泊位（沿走廊 `corridor` 走到 `d` 米处）；null = 在环线上。 */
  berth: { corridor: string; d: number } | null
  /** 决战的进度。 */
  decisive: DecisiveState | null
  /** 下一艘护卫舰的编号。 */
  escortSeq: number
  /** 沿环线的航向：平时只朝前（+1）；决战里可以掉头走近路（-1）。 */
  dir: 1 | -1
}

/** 决战（1.18.3 R4.4）：轮流开进各登陆口的泊位，停一阵，退出来换下一个口。 */
export interface DecisiveState {
  /** 这一轮去的泊位（`decisiveBerths` 的下标；-1 = 还没挑）、上一个去过的泊位。 */
  index: number
  last?: number
  stage: 'sail' | 'in' | 'hold' | 'out'
  timer: number
  /** 已经放过几波登陆船（每波递增预算）；本次停泊的这一波放了没有。 */
  waves: number
  waved: boolean
  missileTimer: number
}

/** 决战泊位：哪个登陆口、沿哪条走廊、开进去多少米。 */
export interface Berth {
  gate: GateId
  corridor: string
  d: number
  toGate: number
}

/** 一路进攻：打哪个登陆口、走哪条走廊、谁带队（-1 = 母船，k = 第 k 艘护卫舰）。 */
export interface Prong {
  gate: GateId
  corridor: string
  source: number
  /** 还没吊下水的船。 */
  queue: EnemyKind[]
  lowered: number
  lowerTimer: number
  /** 佯攻：这一路是佯攻（小股、先出）。 */
  decoy?: boolean
  /** 佯攻：这一路比放行命令晚几秒出发（母船主攻那一路）。 */
  delay?: number
}

export interface CommanderState {
  phase: CommanderPhase
  timer: number
  act: ActId
  /** 本幕第几次进攻（从 0 数）；等于本幕常规次数时就是幕末总攻。 */
  assault: number
  /** 全局累计进攻次数（耐久倍率用）。 */
  totalAssaults: number
  tension: number
  /** 主攻登陆口与走廊（HUD、虚线高亮用）。 */
  targetGate: GateId | null
  targetCorridor: string | null
  /** 这次进攻的所有路（含主攻）。 */
  prongs: Prong[]
  scout: ScoutState
  /** 本次进攻里登陆成功、被拆工事的次数（结算紧张度）。 */
  landings: number
  towersLost: number
  /** 这次进攻的战术（第一幕恒为蜂群；第三幕可能是两种混用，第一个是主战术）。 */
  tactics: TacticId[]
  /** 本幕已经用过的主战术（保证第二幕三种战术各出现一次）、上一次进攻的主战术与它有没有得手。 */
  actTactics: TacticId[]
  lastTactic: TacticId | null
  lastHurt: boolean
  /** 1.18.3 R5：这次的主战术是冲着玩家的哪个缺口来的（按缺口加了分才选上它）；null = 常规轮换。 */
  reason?: TacticId | null
}

export const escortsFor = (act: ActId): number => Math.max(...ACTS[act].prongs) - 1

function newEscort(uid: number, act: ActId): Omit<EscortState, 's' | 'v' | 'dir' | 'mode' | 'targetS'> {
  return {
    uid,
    hp: ESCORT.hp[act],
    maxHp: ESCORT.hp[act],
    sunk: false,
    sink: 0,
    gunTimer: ESCORT.guns.interval,
  }
}

function freshEscorts(count: number, motherS: number, ringLength: number, act: ActId): EscortState[] {
  return Array.from({ length: count }, (_, k) => ({
    ...newEscort(k + 1, act),
    s: wrap(motherS - COMMANDER.escortGap * (k + 1), ringLength),
    v: 0,
    dir: 1 as const,
    mode: 'follow' as const,
    targetS: 0,
  }))
}

export function freshMothership(map: SeaMap, act: ActId = 1): MothershipState {
  // 开局停在离第一幕登陆口都远的地方（环线上离它们最远的那一点附近）。
  const gates = map.gates.filter((g) => g.act === 1)
  let bestS = 0,
    bestD = -Infinity
  for (let s = 0; s < map.ring.length; s += 6) {
    const p = map.ringPoint(s)
    const d = Math.min(...gates.map((g) => Math.hypot(g.x - p.x, g.z - p.z)))
    if (d > bestD) {
      bestD = d
      bestS = s
    }
  }
  return {
    s: bestS,
    v: 0,
    stock: COMMANDER.stockMax,
    stockMax: COMMANDER.stockMax,
    restockTimer: 0,
    escorts: freshEscorts(escortsFor(act), bestS, map.ring.length, act),
    inshore: 0,
    inshoreDir: [0, 0],
    broadsideTimer: BROADSIDE.firstDelay,
    broadsideWarned: false,
    hp: MOTHERSHIP.hull,
    maxHp: MOTHERSHIP.hull,
    sails: 1,
    deck: 0,
    evade: 0,
    berth: null,
    decisive: null,
    escortSeq: escortsFor(act) + 1,
    dir: 1,
  }
}

/** 换幕或读档时把护卫舰补到这一幕的数量，全部回到编队（读档时 `sunk` 艘按存档标成已击沉）。 */
export function resetEscorts(m: MothershipState, act: ActId, ringLength: number, sunk = 0): void {
  m.escorts = freshEscorts(escortsFor(act), m.s, ringLength, act)
  m.escortSeq = m.escorts.length + 1
  for (const e of m.escorts.slice(m.escorts.length - Math.min(sunk, m.escorts.length))) {
    e.sunk = true
    e.sink = 1
    e.hp = 0
  }
}

/** 还能带队的护卫舰（没被击沉的）。 */
export const liveEscorts = (m: MothershipState): EscortState[] => m.escorts.filter((e) => !e.sunk)

/** 帆破了开得慢：航速倍率。 */
export const sailFactor = (m: MothershipState): number =>
  1 - (1 - m.sails) * (1 - MOTHERSHIP.sailSlow)

/**
 * 母船挨打（1.18.3 R4.1）：船体按巨构倍率掉耐久（决战前保底 60%）；火焰另外烧帆，爆破另外炸甲板上的小船。
 * 返回炸掉了几艘小船、船沉没沉（只有决战里会沉）。
 */
export function damageMothership(
  m: MothershipState,
  amount: number,
  dtype: DamageType | undefined,
  decisive: boolean,
): { boats: number; sunk: boolean } {
  const hit = amount * (dtype ? damageMultiplier(dtype, 'colossus') : 1)
  m.hp = Math.max(decisive ? 0 : m.maxHp * MOTHERSHIP.floor, Math.min(m.hp, m.hp - hit))
  if (dtype === 'fire') m.sails = Math.max(0, m.sails - amount / MOTHERSHIP.sails)
  let boats = 0
  if (dtype === 'blast') {
    m.deck += amount
    while (m.deck >= MOTHERSHIP.deckPerBoat) {
      m.deck -= MOTHERSHIP.deckPerBoat
      if (m.stock > 0) {
        m.stock--
        boats++
      }
    }
  }
  return { boats, sunk: decisive && m.hp <= 0 }
}

/** 护卫舰挨打：巨构倍率，耐久归零就沉（返回是否这一下打沉的）。 */
export function damageEscort(e: EscortState, amount: number, dtype: DamageType | undefined): boolean {
  if (e.sunk) return false
  e.hp -= amount * (dtype ? damageMultiplier(dtype, 'colossus') : 1)
  if (e.hp > 0) return false
  e.hp = 0
  e.sunk = true
  e.sink = 0.001
  return true
}

/** 护卫舰此刻的世界位置（编队时在母船后面左右错开的那点偏移只是渲染效果，这里不算）。 */
export function escortPosition(map: SeaMap, e: EscortState): { x: number; z: number } {
  return map.ringPoint(e.s)
}

const berthCache = new WeakMap<SeaMap, Berth[]>()
/**
 * 决战泊位（1.18.3 R4.4）：每条走廊从环线入口往里走，一路离障碍 ≥ `DECISIVE.clearance` 能走到的最深处；
 * 能开进 `DECISIVE.minDepth` 米以上的走廊才算。母船块头大，窄水道进不去，所以停在这里——这里进了岸炮射程。
 * `toGate`：泊位离登陆口多远（挑泊位时越近越好）。
 */
export function decisiveBerths(map: SeaMap): Berth[] {
  let list = berthCache.get(map)
  if (list) return list
  list = []
  for (const corridor of map.corridors) {
    const gate = map.gates.find((g) => g.id === corridor.gate)
    if (!gate) continue
    const route = buildRoute(corridor.id, corridor.points)
    let depth = 0
    for (let d = 0; d <= route.length; d += 1) {
      const p = routePose(route, d)
      if (map.clearance(p.x, p.z) < DECISIVE.clearance) break
      depth = d
    }
    if (depth < DECISIVE.minDepth) continue
    const p = routePose(route, depth)
    list.push({
      gate: gate.id,
      corridor: corridor.id,
      d: depth,
      toGate: Math.hypot(p.x - gate.x, p.z - gate.z),
    })
  }
  berthCache.set(map, list)
  return list
}

/** 默认从巡航开始（测试与读档用）；新开局由 `DefenseSim` 传 `'prep'` 进整备期。 */
export function freshCommander(phase: 'prep' | 'cruise' = 'cruise'): CommanderState {
  return {
    phase,
    timer: phase === 'prep' ? 0 : COMMANDER.firstCruise,
    act: 1,
    assault: 0,
    totalAssaults: 0,
    tension: COMMANDER.tension,
    targetGate: null,
    targetCorridor: null,
    prongs: [],
    scout: 'none',
    landings: 0,
    towersLost: 0,
    tactics: ['swarm'],
    actTactics: [],
    lastTactic: null,
    lastHurt: false,
  }
}

export const isClimax = (c: Pick<CommanderState, 'act' | 'assault'>): boolean =>
  c.assault >= ACTS[c.act].assaults

/** 这次进攻分几路。 */
export const prongCount = (c: Pick<CommanderState, 'act' | 'assault'>): number => {
  const table = ACTS[c.act].prongs
  return table[Math.min(c.assault, table.length - 1)]!
}

const wrap = (s: number, L: number) => ((s % L) + L) % L

/** 环线上从 a 到 b 的有符号最短弧长。 */
export function ringDelta(map: SeaMap, a: number, b: number): number {
  const L = map.ring.length
  let d = wrap(b - a, L)
  if (d > L / 2) d -= L
  return d
}

/** 环线上从 a 顺航向（+s）走到 b 的距离，[0, L)。 */
export function ringAhead(map: SeaMap, a: number, b: number): number {
  return wrap(b - a, map.ring.length)
}

/** 本次进攻的兵力预算（威胁点数）：侦察回报 +10%，侦察船被击沉 -10%。 */
export function assaultBudget(c: CommanderState): number {
  const act = ACTS[c.act]
  const base = act.budget[0] + act.budget[1] * Math.min(c.assault, act.assaults)
  const intel = c.scout === 'back' ? 1.1 : c.scout === 'lost' ? 0.9 : 1
  const mult = (0.85 + 0.3 * c.tension) * (isClimax(c) ? act.climax : 1) * intel
  return Math.round(base * mult)
}

/** 按预算编队：大多是本幕最便宜的船，每第三艘挑买得起的最贵的。确定性。 */
export function composeSquad(c: CommanderState, budget: number, maxBoats: number): EnemyKind[] {
  // 火船不进常规编队：它只通过「火船」战术出场。
  const pool = ACTS[c.act].enemies
    .filter((k) => !ENEMIES[k].suicide)
    .sort((a, b) => ENEMIES[a].threat - ENEMIES[b].threat)
  const out: EnemyKind[] = []
  let left = budget
  for (let i = 0; out.length < maxBoats; i++) {
    const affordable = pool.filter((k) => ENEMIES[k].threat <= left)
    if (!affordable.length) break
    const kind =
      i % 3 === 2
        ? affordable[affordable.length - 1]!
        : affordable[(i + c.totalAssaults) % Math.min(2, affordable.length)]!
    out.push(kind)
    left -= ENEMIES[kind].threat
  }
  return out
}

// ---------- 战术（第二幕起） ----------

const canFeint = (act: ActId, index: number) => {
  const table = ACTS[act].prongs
  return table[Math.min(index, table.length - 1)]! >= 2
}

/**
 * 指挥官选战术：纯函数、确定性。
 * - 第一幕：蜂群。
 * - 第二幕：常规进攻在「掩护突击 / 火船 / 佯攻」里轮换——本幕没用过的优先；快没机会的（比如佯攻要多路、
 *   剩下的进攻次数里没有多路的了）强制选；其余按紧张度（高 → 火船、炮艇；低 → 佯攻）与上一轮结果
 *   （得手就再来一次，没得手就换）打分。保证本幕每种至少出现一次。幕末总攻：第二幕佯攻 + 火船，第三幕三种齐上。
 * - 第三幕：常规进攻主战术同上，再混入一种次战术。
 * `prongs`：这次进攻实际有几路（佯攻至少要两路）。
 */
export function pickTactics(
  c: Pick<CommanderState, 'act' | 'assault' | 'tension' | 'actTactics' | 'lastTactic' | 'lastHurt'>,
  prongs: number,
  /** 防守缺口给各战术的加分（1.18.3 §7.1：玩家缺防空就多来空袭，缺重炮就多来炮击）；不给 = 不针对。 */
  gap: Partial<Record<TacticId, number>> = {},
): TacticId[] {
  // 第一幕：蜂群与破桩轮换（撞角船开路 + 蜂群冲滩）；幕末另带一批风筝。
  if (c.act < 2) {
    const unused = ACT1_TACTIC_POOL.filter((t) => !c.actTactics.includes(t))
    const primary = unused.length ? unused[0]! : 'swarm'
    return isClimax(c) ? [primary, 'airRaid'] : [primary]
  }
  const open = TACTIC_POOL.filter((t) => TACTICS[t].unlockAct <= c.act)
  const can = (t: TacticId) => t !== 'feint' || prongs >= 2
  if (isClimax(c)) {
    // 总攻的构成与 1.18.3 R2 相同：第二幕佯攻 + 火船 + 空袭，第三幕五种齐上。
    // 烟幕突击与破桩只进常规轮换：它们带来的撞角船、烟幕船不攻总部却吸走炮火，
    // 放进总攻会把本来就是悬崖的幕末总攻再推一把（2026-11-11 机器人实测：认真布防第三幕总攻后总部 30 → 4）。
    const all = (['feint', 'suppress', 'fireship', 'airRaid', 'bombard'] as TacticId[]).filter(
      (t) => open.includes(t) && can(t),
    )
    return c.act >= 3 ? all : all.filter((t) => t !== 'suppress' && t !== 'bombard')
  }
  const used = c.actTactics
  const unused = open.filter((t) => !used.includes(t))
  const left = ACTS[c.act].assaults - c.assault
  const laterSlot = (t: TacticId) => {
    for (let i = c.assault + 1; i < ACTS[c.act].assaults; i++)
      if (t !== 'feint' || canFeint(c.act, i)) return true
    return false
  }
  const score = (t: TacticId) => {
    let sc = used.includes(t) ? 0 : 3
    if (c.lastTactic === t) sc += c.lastHurt ? 1 : -3
    if (c.tension >= 0.55) sc += t === 'fireship' ? 1 : t === 'suppress' ? 0.5 : 0
    else if (c.tension < 0.35) sc += t === 'feint' ? 1 : 0
    return sc + (gap[t] ?? 0)
  }
  const best = (list: TacticId[]) =>
    list.reduce((a, b) => (score(b) > score(a) + 1e-9 ? b : a), list[0]!)
  const forced = unused.filter((t) => can(t) && !laterSlot(t))
  let primary: TacticId
  if (forced.length) primary = forced[0]!
  else {
    const urgent = unused.filter(can)
    primary = best(unused.length >= left && urgent.length ? urgent : open.filter(can))
  }
  if (c.act < 3 || c.assault === 0) return [primary]
  const others = open.filter((t) => t !== primary && can(t))
  return others.length ? [primary, best(others)] : [primary]
}

/**
 * 按战术编队：火船打头、炮艇（掩护突击）紧随，再是运输船，最后用余下的预算按常规配比补足。
 * 战术只有蜂群 / 佯攻时与 `composeSquad` 完全一致。
 */
export function composeTacticSquad(
  c: CommanderState,
  budget: number,
  maxBoats: number,
  tactics: readonly TacticId[],
): EnemyKind[] {
  const out: EnemyKind[] = []
  let left = budget
  const enemies = ACTS[c.act].enemies
  const raiders = ACTS[c.act].raiders
  // 空中单位与特种单位（撞角船、破障艇、烟幕船）不占小船位。
  const room = () =>
    Math.max(0, maxBoats - out.filter((k) => !ENEMIES[k].noSlot && ENEMIES[k].domain !== 'air').length)
  const take = (kind: EnemyKind, want: number) => {
    const n = Math.max(0, Math.min(room(), Math.floor(left / ENEMIES[kind].threat), want))
    for (let i = 0; i < n; i++) out.push(kind)
    left -= n * ENEMIES[kind].threat
  }
  // 特种单位（空袭、炮击压制）用**额外**的预算，不从登陆兵力里扣：它们不攻总部，
  // 如果从主预算里扣，来袭的登陆兵反而变少、整局变容易（2026-11-11 机器人实测：只走重击链都能通关）。
  const extra = (kind: EnemyKind, points: number, min: number, max: number) => {
    const n = Math.max(min, Math.min(max, Math.floor(points / ENEMIES[kind].threat)))
    for (let i = 0; i < n; i++) out.push(kind)
    return n * ENEMIES[kind].threat
  }
  // 1.18.3 R3 的特种船（撞角船、破障艇、烟幕船）从**本次进攻的预算**里出（设计稿 §6：总预算不变、只改构成）。
  // 和空中单位不同：它们是给登陆船队开路、掩护的，不是另加的一波；用额外点数时它们只吸炮火、
  // 第三幕整体胜率明显下降（2026-11-11 机器人按 5 种开局金币实测：认真布防 3/5 → 1/5）。也不占甲板的小船位。
  const carve = (kind: EnemyKind, points: number, min: number, max: number) => {
    const want = Math.max(min, Math.min(max, Math.floor(points / ENEMIES[kind].threat)))
    const n = Math.min(want, Math.floor(left / ENEMIES[kind].threat))
    for (let i = 0; i < n; i++) out.push(kind)
    left -= n * ENEMIES[kind].threat
  }
  // 幕末总攻本身预算就翻倍、几种战术齐上：特种单位的额外点数打折，免得一次把防线炸穿。
  const pile = isClimax(c) && c.act >= 2 ? TACTIC_TUNING.climaxExtra : 1
  // 空袭：气球（第二幕起）占空中预算的大头，其余给风筝；空中单位排在队首，先于船队飞到。它们不占甲板的小船位。
  // 1.18.3 R6：第三幕换成水上轰炸机（重型那一份）+ 武装直升机（轻型那一份）。
  const light: EnemyKind | null = raiders.includes('gunheli') ? 'gunheli' : raiders.includes('kite') ? 'kite' : null
  const heavyAir: EnemyKind | null = raiders.includes('seabomber')
    ? 'seabomber'
    : raiders.includes('bomballoon')
      ? 'bomballoon'
      : null
  // 1.18.3 R6 立体强攻 = 空袭 + 炮击压制（各打折）+ 装甲登陆艇打头。
  const combined = tactics.includes('combined')
  const cpile = combined && !tactics.includes('airRaid') ? TACTIC_TUNING.combined.pile : 1
  if ((tactics.includes('airRaid') || combined) && light) {
    const t = TACTIC_TUNING.airRaid
    const air = budget * (c.act < 2 ? t.act1Share : t.share) * pile * cpile
    const spent = heavyAir
      ? extra(heavyAir, air * t.balloonShare, Math.max(1, t.minBalloons[c.act]), ENEMIES[heavyAir].cap ?? 6)
      : 0
    if (light === 'gunheli') extra(light, air - spent, t.minHelis, Math.min(t.maxHelis, ENEMIES.gunheli.cap ?? 4))
    else extra(light, air - spent, t.minKites, t.maxKites)
  }
  // 炮击压制：臼炮船停在外海抛射（占小船位）。
  const gunner: EnemyKind | null = raiders.includes('rocketboat')
    ? 'rocketboat'
    : raiders.includes('bombketch')
      ? 'bombketch'
      : null
  if ((tactics.includes('bombard') || combined) && gunner) {
    const t = TACTIC_TUNING.bombard
    const bpile = combined && !tactics.includes('bombard') ? TACTIC_TUNING.combined.pile : 1
    extra(gunner, budget * t.share * pile * bpile, t.minCount, t.maxCount)
  }
  if (combined && enemies.includes('lander')) {
    const t = TACTIC_TUNING.combined
    carve('lander', budget * t.landerShare, t.minLanders, t.maxLanders)
  }
  // 1.18.3 R6 斩首：一群直升机（专打指挥链、雷达站、机场，见 DefenseSim.airTarget）。
  if (tactics.includes('decapitation') && raiders.includes('gunheli')) {
    const t = TACTIC_TUNING.decapitation
    extra('gunheli', budget * t.share * pile, t.minHelis, ENEMIES.gunheli.cap ?? 4)
  }
  // 破桩：撞角船在前头撞开暗桩与铁索，破障艇剪铁索、排水雷。
  if (tactics.includes('breach')) {
    const t = TACTIC_TUNING.breach
    if (raiders.includes('ram')) carve('ram', budget * t.share, t.minCount, t.maxCount)
    if (raiders.includes('sapper'))
      carve('sapper', budget * t.sapperShare, t.sapperCount, t.sapperCount)
  }
  // 烟幕突击：烟幕船在走廊靠岸段放烟，烟里的船不能被索敌（除非侦察链看穿）。
  if (tactics.includes('smoke') && raiders.includes('smokeboat')) {
    const t = TACTIC_TUNING.smoke
    carve('smokeboat', budget * t.share, t.minCount, t.maxCount)
  }
  if (tactics.includes('fireship') && enemies.includes('fireship')) {
    const t = TACTIC_TUNING.fireship
    take('fireship', Math.max(t.minCount, Math.round((left * t.share) / ENEMIES.fireship.threat)))
  }
  if (tactics.includes('suppress') && enemies.includes('gunboat')) {
    const t = TACTIC_TUNING.suppress
    take('gunboat', Math.max(1, Math.floor((left * t.gunboatShare) / ENEMIES.gunboat.threat)))
    if (enemies.includes('transport')) take('transport', 3)
  }
  out.push(...composeSquad(c, left, room()))
  return out
}

/** 集结时把编队分到各路的队列里，并按战术给各路定出发延迟（佯攻）。 */
function fillQueues(c: CommanderState, stock: number): void {
  let budget = assaultBudget(c)
  let boats = stock
  let body = c.prongs
  for (const p of c.prongs) {
    p.decoy = false
    p.delay = 0
  }
  if (c.tactics.includes('feint') && c.prongs.length >= 2) {
    const t = TACTIC_TUNING.feint
    const cheapest = ACTS[c.act].enemies
      .filter((k) => !ENEMIES[k].suicide)
      .sort((a, b) => ENEMIES[a].threat - ENEMIES[b].threat)[0]!
    const decoys = c.prongs.slice(1)
    const each = Math.max(
      1,
      Math.min(
        t.decoyBoats,
        Math.floor((budget * t.decoyShare) / decoys.length / ENEMIES[cheapest].threat),
      ),
    )
    for (const p of decoys) {
      p.decoy = true
      for (let i = 0; i < each && boats > 0; i++, boats--) {
        p.queue.push(cheapest)
        budget -= ENEMIES[cheapest].threat
      }
    }
    c.prongs[0]!.delay = t.mainDelay
    body = [c.prongs[0]!]
  }
  const kinds = composeTacticSquad(c, Math.max(0, budget), boats, c.tactics)
  kinds.forEach((kind, i) => body[i % body.length]!.queue.push(kind))
}

/**
 * 选目标：开放登陆口按防守分从低到高排（同分按进攻次数轮换），取前 `count` 个。
 * 新一幕刚开放的登陆口，这一幕的第一次进攻不打它：给玩家一个回合去布防。
 */
export function rankGates(
  map: SeaMap,
  c: Pick<CommanderState, 'act' | 'assault' | 'totalAssaults'>,
  defenseScore: (corridor: Corridor) => number,
  /** 额外代价（比如母船开过去要多久），与防守分相加后排序。 */
  penalty: (gate: GateId) => number = () => 0,
): GateId[] {
  const fresh = (g: { act: number }) => c.act > 1 && g.act === c.act && c.assault === 0
  const open = map.gates.filter(
    (g) => g.act <= c.act && !fresh(g) && map.corridors.some((k) => k.gate === g.id),
  )
  return open
    .map((g, i) => ({
      id: g.id,
      score:
        Math.min(...map.corridors.filter((k) => k.gate === g.id).map(defenseScore)) + penalty(g.id),
      order: (i + c.totalAssaults) % open.length,
    }))
    .sort((a, b) => a.score - b.score || a.order - b.order)
    .map((g) => g.id)
}

/**
 * 母船去哪条走廊：只朝前开，挑「开到那里的时间」最接近剩余巡航时间的那条（宁晚勿早——早到了要下锚干等）。
 */
export function mainCorridor(
  map: SeaMap,
  gate: GateId,
  shipS: number,
  seconds: number,
): Corridor | null {
  let best: Corridor | null = null,
    bestCost = Infinity
  for (const k of map.corridors) {
    if (k.gate !== gate) continue
    const travel = ringAhead(map, shipS, k.ringS) / COMMANDER.cruiseSpeed
    const cost = travel < seconds ? (seconds - travel) * 0.6 : travel - seconds
    if (cost < bestCost - 1e-9) {
      bestCost = cost
      best = k
    }
  }
  return best
}

/** 护卫舰去哪条走廊：离它最近的那条（两个方向都可以开）。 */
export function escortCorridor(map: SeaMap, gate: GateId, escortS: number): Corridor | null {
  let best: Corridor | null = null,
    bestD = Infinity
  for (const k of map.corridors) {
    if (k.gate !== gate) continue
    const d = Math.abs(ringDelta(map, escortS, k.ringS))
    if (d < bestD - 1e-9) {
      bestD = d
      best = k
    }
  }
  return best
}

/**
 * 吊下水的船在带队船舷边排队的位置：朝岛的那一侧，每排 5 艘、排距 3。
 * 带队船停在走廊入口（`corridor.points[0]`），「朝岛」= 走廊第二个点的方向。
 */
export function formationSlot(map: SeaMap, corridor: Corridor, index: number, extra = 0): XZ {
  const [ex, ez] = corridor.points[0]!
  const { tx, tz, nx, nz } = formationFrame(map, corridor)
  const row = Math.floor(index / 5),
    col = (index % 5) - 2
  const out = COMMANDER.formationSide + extra + row * 3
  return [ex + nx * out + tx * col * 4, ez + nz * out + tz * col * 4]
}

/** 走廊入口处的切向（沿环线）与法向（指向走廊下一个点的那一侧，即朝岛）。 */
function formationFrame(map: SeaMap, corridor: Corridor) {
  const [ex, ez] = corridor.points[0]!
  const a = map.ringPoint(corridor.ringS - 1),
    b = map.ringPoint(corridor.ringS + 1)
  const tl = Math.hypot(b.x - a.x, b.z - a.z) || 1
  const tx = (b.x - a.x) / tl,
    tz = (b.z - a.z) / tl
  const next = corridor.points[1] ?? corridor.points[0]!
  const side = Math.sign(-tz * (next[0] - ex) + tx * (next[1] - ez)) || 1
  return { tx, tz, nx: -tz * side, nz: tx * side }
}

/** 母船此刻的世界位置：环线位置 + 舷炮靠岸的偏移（渲染与舷炮都用它）。 */
export function mothershipPosition(map: SeaMap, m: MothershipState): { x: number; z: number } {
  if (m.berth) {
    const k = map.corridors.find((x) => x.id === m.berth!.corridor)
    if (k) {
      const p = routePose(buildRoute(k.id, k.points), m.berth.d)
      return { x: p.x, z: p.z }
    }
  }
  const p = map.ringPoint(m.s)
  return { x: p.x + m.inshoreDir[0] * m.inshore, z: p.z + m.inshoreDir[1] * m.inshore }
}

/** 吊下水的船的航线：船舷边的排队位置 → 走廊（跳过入口点，那是带队船自己）→ 登陆口。 */
export function boatRoute(
  map: SeaMap,
  corridor: Corridor,
  index: number,
  id: string,
  extra = 0,
): Route {
  return buildRoute(id, [formationSlot(map, corridor, index, extra), ...corridor.points.slice(1)])
}

/** 侦察船的航线：母船所在处 → 走廊入口 → 沿走廊摸到 `SCOUT_DEPTH` → 原路回到走廊入口（母船停在那儿）。 */
export function scoutRoute(map: SeaMap, shipS: number, corridor: Corridor, id: string): Route {
  const points: XZ[] = []
  const ahead = ringAhead(map, shipS, corridor.ringS)
  const n = Math.max(1, Math.ceil(ahead / 6))
  for (let k = 0; k < n; k++) {
    const p = map.ringPoint(shipS + (ahead * k) / n)
    points.push([p.x, p.z])
  }
  const out = buildRoute('scout-out', corridor.points)
  const depth = out.length * COMMANDER.scoutDepth
  const there: XZ[] = []
  for (let i = 0; i < out.points.length && out.cumulative[i]! < depth; i++)
    there.push(out.points[i]!)
  // 截到 depth 处。
  const i = there.length
  if (i < out.points.length) {
    const a = out.points[i - 1]!,
      b = out.points[i]!
    const t = (depth - out.cumulative[i - 1]!) / (out.cumulative[i]! - out.cumulative[i - 1]!)
    there.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
  }
  points.push(...there, ...[...there].reverse().slice(1))
  return buildRoute(id, points)
}

/** 指挥官要用到的外部能力（由模拟提供）。 */
export interface CommanderHost {
  map: SeaMap
  defenseScore(corridor: Corridor): number
  /** 还活着（含已登陆）的进攻船数（不含侦察船）。 */
  enemiesAlive(): number
  /**
   * 放一艘船下水。`wait`：在排队位置等几秒再出发（`Infinity` = 等出击命令）；`prong`：第几路。
   * 返回 false 表示没放成（实例池满了）。
   */
  dispatch(
    kind: EnemyKind,
    route: Route,
    opts: {
      wait: number
      prong: number
      role: 'assault' | 'scout'
      /** 放行命令后再晚几秒出发（佯攻的母船主攻那一路）。 */
      delay?: number
      /** 掩护突击的炮艇：开到离航线终点 `back` 米处停下压制 `seconds` 秒。 */
      hold?: { back: number; seconds: number }
      /** 掩护突击的运输船等：同一路的炮艇都到位压制之后，再等这么久才冲。 */
      suppressLead?: number
    },
  ): boolean
  /** 出击：排队等命令的船按各路的顺序一艘接一艘出发。 */
  release(): void
  onPhase(phase: CommanderPhase, c: CommanderState): void
  /** 主攻登陆口的防守缺口给各战术的加分（见 `pickTactics`）。 */
  tacticGap?(c: CommanderState): Partial<Record<TacticId, number>>
  /** 这次进攻的战术选好了。 */
  onTactic?(tactics: readonly TacticId[], c: CommanderState): void
  /** 母船从 `from` 朝射程内最近的工事开一炮；返回 false = 射程内没有工事。护卫舰的舷炮也走这里（`small`）。 */
  fireBroadside?(from: XZ, range: number, damage: number, small?: boolean): boolean
  /** 母船舷炮再过几秒就开火（预备动作，1.18.3 R4.5）。 */
  onBroadsideReady?(from: XZ): void
  /** 决战：母船的导弹打射程内最值钱的工事；返回 false = 射程内没有工事。 */
  fireMissile?(from: XZ, range: number, damage: number): boolean
  /** 一次进攻被打退。返回 true 表示整局结束（第三幕总攻打退 = 通关）。 */
  onAssaultCleared(c: CommanderState, climax: boolean): boolean
}

const cruiseSeconds = (tension: number) =>
  COMMANDER.cruise[0] + (COMMANDER.cruise[1] - COMMANDER.cruise[0]) * tension

/** 速度朝目标加减（加速度有上限），返回新速度。 */
const approach = (v: number, target: number, dt: number) =>
  v + Math.max(-COMMANDER.brake * dt, Math.min(COMMANDER.accel * dt, target - v))

/** 剩 d 的距离要刹停，最多还能开多快。 */
const brakeSpeed = (d: number) => Math.sqrt(2 * COMMANDER.brake * Math.max(0, d))

/**
 * 母船朝前开到 `target`（undefined = 一直开），返回是否已经停在那里。
 * `late`：按巡航速度赶不上集结时间了，张满帆（`fullSail`）。
 */
function sailMothership(
  map: SeaMap,
  m: MothershipState,
  target: number | undefined,
  dt: number,
  late = false,
) {
  const L = map.ring.length
  // 帆被烧破开得慢；挨了导弹骚扰张满帆躲开（1.18.3 R4.1 / R4.3）。
  const slow = sailFactor(m)
  if (m.evade > 0) late = true
  if (target === undefined) {
    m.v = approach(m.v, (late ? COMMANDER.fullSail : COMMANDER.cruiseSpeed) * slow, dt)
    m.s = wrap(m.s + m.v * dt, L)
    return false
  }
  const d = ringAhead(map, m.s, target)
  // 已经到了（或者刚好越过一点点）：停住。
  if (d < 0.05 || d > L - 0.5) {
    m.v = approach(m.v, 0, dt)
    return m.v === 0
  }
  // 刹车曲线到最后一点点时留个蠕行速度，免得无限逼近到不了。
  const top = (late ? COMMANDER.fullSail : COMMANDER.cruiseSpeed) * slow
  m.v = approach(m.v, Math.min(top, Math.max(0.25, brakeSpeed(d))), dt)
  m.s = wrap(m.s + Math.min(d, m.v * dt), L)
  return false
}

function sailEscorts(map: SeaMap, m: MothershipState, dt: number) {
  const L = map.ring.length
  m.escorts.forEach((e, k) => {
    if (e.sunk) {
      e.sink = Math.min(1, e.sink + dt / 4)
      return
    }
    if (e.mode === 'follow') {
      // 跟在母船后面：速度 = 母船速度 + 追位修正。
      const slot = wrap(m.s - COMMANDER.escortGap * (k + 1), L)
      const gap = ringDelta(map, e.s, slot)
      e.v = Math.max(0, m.v + Math.max(-1.2, Math.min(1.2, gap * 0.4)))
      e.dir = 1
      e.s = wrap(e.s + e.v * dt, L)
      return
    }
    if (e.mode === 'station') {
      e.v = approach(e.v, 0, dt)
      return
    }
    // detach / rejoin：沿近的那边开过去，到点刹停。
    const goal = e.mode === 'rejoin' ? wrap(m.s - COMMANDER.escortGap * (k + 1), L) : e.targetS
    const d = ringDelta(map, e.s, goal)
    if (Math.abs(d) < 0.3) {
      if (e.mode === 'rejoin') e.mode = 'follow'
      else {
        e.mode = 'station'
        e.v = 0
      }
      return
    }
    const dir = d > 0 ? 1 : -1
    if (dir !== e.dir) {
      // 掉头前先减速（小船转弯半径小，渲染里慢慢转过来）。
      e.v = approach(e.v, 0, dt)
      if (e.v > 0.05) {
        e.s = wrap(e.s + e.dir * e.v * dt, L)
        return
      }
      e.dir = dir
    }
    const top = e.mode === 'rejoin' ? COMMANDER.escortSpeed * 1.25 : COMMANDER.escortSpeed
    e.v = approach(e.v, Math.min(top, brakeSpeed(Math.abs(d)) + 0.3), dt)
    e.s = wrap(e.s + dir * Math.min(Math.abs(d), e.v * dt), L)
  })
}

/** 这一路的带队船停好了没有（母船：集结后就算；护卫舰：开到位）。 */
function sourceReady(c: CommanderState, m: MothershipState, prong: Prong): boolean {
  if (prong.source < 0) return c.phase === 'muster' || c.phase === 'assault'
  const e = m.escorts[prong.source]
  return !!e && !e.sunk && e.mode === 'station' && (c.phase === 'muster' || c.phase === 'assault')
}

/** 选好这次进攻：各路的登陆口、走廊、带队船；护卫舰脱离编队开过去。 */
function planAssault(c: CommanderState, m: MothershipState, host: CommanderHost) {
  const map = host.map
  // 防守分 + 母船开过去的时间折算：差不多弱的两个口，打顺路的那个（玩家看母船往哪开就知道守哪边）。
  const travel = (gate: GateId) => {
    const k = mainCorridor(map, gate, m.s, c.timer)
    return k ? ringAhead(map, m.s, k.ringS) / COMMANDER.cruiseSpeed : 0
  }
  const ranked = rankGates(
    map,
    c,
    host.defenseScore,
    (gate) => travel(gate) * COMMANDER.travelWeight,
  )
  // 被击沉的护卫舰本幕不再带队：少一路（1.18.3 R4.2）。
  const n = Math.min(prongCount(c), ranked.length, liveEscorts(m).length + 1)
  c.prongs = []
  const [first, ...rest] = ranked.slice(0, n)
  const main = first ? mainCorridor(map, first, m.s, c.timer) : null
  if (!first || !main) return
  c.prongs.push({
    gate: first,
    corridor: main.id,
    source: -1,
    queue: [],
    lowered: 0,
    lowerTimer: 0,
  })
  // 其余各路：按目标顺序，每路挑离它最近的那艘空闲护卫舰（贪心，确定性）。
  const free = new Set(m.escorts.flatMap((e, k) => (e.sunk ? [] : [k])))
  for (const gate of rest) {
    let pick = -1,
      pickCorridor: Corridor | null = null,
      pickD = Infinity
    for (const k of free) {
      const corridor = escortCorridor(map, gate, m.escorts[k]!.s)
      if (!corridor) continue
      const d = Math.abs(ringDelta(map, m.escorts[k]!.s, corridor.ringS))
      if (d < pickD - 1e-9) {
        pickD = d
        pick = k
        pickCorridor = corridor
      }
    }
    if (pick < 0 || !pickCorridor) continue
    free.delete(pick)
    c.prongs.push({
      gate,
      corridor: pickCorridor.id,
      source: pick,
      queue: [],
      lowered: 0,
      lowerTimer: 0,
    })
    const e = m.escorts[pick]!
    e.mode = 'detach'
    e.targetS = pickCorridor.ringS
  }
  c.targetGate = c.prongs[0]?.gate ?? null
  c.targetCorridor = c.prongs[0]?.corridor ?? null
  c.scout = 'none'
  const gap = host.tacticGap?.(c)
  c.tactics = pickTactics(c, c.prongs.length, gap)
  c.reason = (gap?.[c.tactics[0]!] ?? 0) > 0 ? c.tactics[0]! : null
  // 1.18.3 R3：第一幕也记战术（蜂群与破桩轮换），第二幕起照旧。
  if (!isClimax(c)) c.actTactics.push(c.tactics[0]!)
  host.onTactic?.(c.tactics, c)
}

/** 玩家提前迎战：母船改去最近的（朝前）那条主攻走廊。 */
export function rushMainCorridor(c: CommanderState, m: MothershipState, map: SeaMap): void {
  const main = c.prongs[0]
  if (!main || c.phase !== 'cruise') return
  const k = mainCorridor(map, main.gate, m.s, 0)
  if (!k) return
  main.corridor = k.id
  c.targetCorridor = k.id
}

/** 推进一个子步。 */
export function stepCommander(
  c: CommanderState,
  m: MothershipState,
  host: CommanderHost,
  dt: number,
): void {
  const map = host.map
  const corridor = (id: string | null) => map.corridors.find((k) => k.id === id) ?? null
  // 补船：除了出击中，一直在补。
  if (c.phase !== 'assault' && m.stock < m.stockMax) {
    const every = c.phase === 'decisive' ? DECISIVE.restockEvery : COMMANDER.restockEvery
    m.restockTimer += dt
    while (m.restockTimer >= every && m.stock < m.stockMax) {
      m.restockTimer -= every
      m.stock++
    }
  }
  m.evade = Math.max(0, m.evade - dt)
  sailEscorts(map, m, dt)
  stepEscortGuns(c, m, host, dt)

  // 集结、出击时，各路带队船停好了就一艘艘往下放船。
  const lowerBoats = () => {
    c.prongs.forEach((prong, index) => {
      // 带队的护卫舰半路被击沉：这一路还没吊下水的船跟着沉了。
      if (prong.source >= 0 && m.escorts[prong.source]?.sunk) prong.queue.length = 0
      if (!prong.queue.length || !sourceReady(c, m, prong)) return
      prong.lowerTimer -= dt
      if (prong.lowerTimer > 0) return
      const k = corridor(prong.corridor)
      const kind = prong.queue.shift()!
      // 空中单位与特种单位不是小船：不占母船甲板库存，库存放完了也照样出发。
      const flyer = ENEMIES[kind].domain === 'air' || ENEMIES[kind].noSlot === true
      if (!k || (m.stock <= 0 && !flyer)) {
        prong.queue.length = 0
        return
      }
      const suppress = c.tactics.includes('suppress')
      const delay = prong.delay ?? 0
      const gun = suppress && kind === 'gunboat'
      // 等炮艇压制开始再冲的只有登陆的船；空中单位、远程炮船各走各的（它们自己也有停驻点，
      // 让它们等「同路有停驻点的船到位」会互相等死）。
      const follow =
        suppress &&
        kind !== 'gunboat' &&
        kind !== 'fireship' &&
        ENEMIES[kind].domain === 'surface' &&
        !ENEMIES[kind].noSlot &&
        !ENEMIES[kind].standoff
      const ok = host.dispatch(
        kind,
        boatRoute(
          map,
          k,
          prong.lowered,
          `${k.id}#${c.totalAssaults}.${prong.lowered}`,
          prong.source < 0 && c.act >= BROADSIDE.fromAct ? BROADSIDE.advance : 0,
        ),
        {
          // 集结时放下的船排队等出击；出击后才到位的（护卫舰晚到）放下就走。
          wait: c.phase === 'muster' ? Infinity : COMMANDER.lateLaunch + delay,
          prong: index,
          role: 'assault',
          delay,
          hold: gun
            ? { back: TACTIC_TUNING.suppress.standoff, seconds: TACTIC_TUNING.suppress.holdSeconds }
            : undefined,
          suppressLead: follow ? TACTIC_TUNING.suppress.lead : undefined,
        },
      )
      if (ok && !flyer) m.stock--
      prong.lowered++
      prong.lowerTimer = c.phase === 'muster' ? COMMANDER.lowerGap : COMMANDER.dispatchGap
    })
  }

  switch (c.phase) {
    case 'cruise': {
      if (!c.prongs.length) {
        if (isClimax(c)) m.stockMax = COMMANDER.climaxStockMax
        planAssault(c, m, host)
        host.onPhase('cruise', c)
      }
      c.timer -= dt
      const main = corridor(c.targetCorridor)
      const late = !!main && ringAhead(map, m.s, main.ringS) / COMMANDER.cruiseSpeed > c.timer + 20
      const arrived = main ? sailMothership(map, m, main.ringS, dt, late) : true
      // 侦察：母船离主攻走廊入口不远了（或者已经到了），放一艘侦察船去摸布防。
      if (main && c.scout === 'none') {
        const ahead = ringAhead(map, m.s, main.ringS)
        if (arrived || ahead < COMMANDER.scoutLead) {
          c.scout = 'out'
          const ok = host.dispatch(
            'skiff',
            scoutRoute(map, m.s, main, `scout#${c.totalAssaults}`),
            { wait: 0, prong: -1, role: 'scout' },
          )
          if (!ok) c.scout = 'back'
        }
      }
      const scouted = c.scout === 'back' || c.scout === 'lost' || !main
      if (c.timer <= 0 && arrived && scouted) {
        c.phase = 'muster'
        c.timer = COMMANDER.muster
        if (c.prongs.length) fillQueues(c, m.stock)
        m.broadsideTimer = BROADSIDE.firstDelay
        c.landings = 0
        c.towersLost = 0
        host.onPhase('muster', c)
      }
      break
    }
    case 'muster': {
      c.timer -= dt
      lowerBoats()
      if (c.timer <= 0) {
        c.phase = 'assault'
        host.release()
        host.onPhase('assault', c)
      }
      break
    }
    case 'assault': {
      lowerBoats()
      const pending = c.prongs.some((p) => p.queue.length)
      if (!pending && host.enemiesAlive() === 0) {
        const climax = isClimax(c)
        // 紧张度：被登陆/被拆就降，守得干净就升。
        if (c.landings > 0 || c.towersLost > 0)
          c.tension = Math.max(0, c.tension - 0.12 * c.landings - 0.08 * c.towersLost)
        else c.tension = Math.min(1, c.tension + 0.12)
        c.totalAssaults++
        c.lastTactic = c.tactics[0] ?? null
        c.lastHurt = c.landings > 0 || c.towersLost > 0
        const over = host.onAssaultCleared(c, climax)
        if (over) return
        if (climax && c.act === 3) {
          // 第三幕总攻打退：决战（1.18.3 R4.4）。母船不走了，轮流开进各登陆口的泊位，船体归零才通关。
          for (const e of m.escorts) if (e.mode !== 'follow') e.mode = 'rejoin'
          c.prongs = []
          c.targetCorridor = null
          c.targetGate = null
          c.tactics = ['swarm']
          c.scout = 'none'
          c.phase = 'decisive'
          c.timer = 0
          m.stockMax = COMMANDER.climaxStockMax
          m.decisive = { index: -1, stage: 'sail', timer: 0, waves: 0, waved: false, missileTimer: 0 }
          host.onPhase('decisive', c)
          return
        }
        if (climax) {
          c.act = Math.min(3, c.act + 1) as ActId
          c.assault = 0
          c.actTactics = []
          m.stockMax = COMMANDER.stockMax
          // 新的一幕：被击沉的护卫舰补回来，再多一艘，都从母船后面跟上来（1.18.3 R4.2）。
          m.escorts = m.escorts.filter((e) => !e.sunk)
          for (const e of m.escorts) e.hp = e.maxHp = ESCORT.hp[c.act]
          while (m.escorts.length < escortsFor(c.act))
            m.escorts.push({
              ...newEscort(m.escortSeq++, c.act),
              s: wrap(m.s - COMMANDER.escortGap * (m.escorts.length + 1), map.ring.length),
              v: 0,
              dir: 1,
              mode: 'rejoin',
              targetS: 0,
            })
        } else c.assault++
        for (const e of m.escorts) if (e.mode !== 'follow') e.mode = 'rejoin'
        c.prongs = []
        c.targetCorridor = null
        c.targetGate = null
        c.tactics = ['swarm']
        c.scout = 'none'
        // 过幕：进整备期等玩家启航；幕内的进攻之后是撤退补给。
        c.phase = climax ? 'prep' : 'retreat'
        c.timer = climax ? 0 : COMMANDER.retreat
        host.onPhase(c.phase, c)
      }
      break
    }
    case 'prep':
      // 母船待命：慢慢刹停，不倒计时。
      break
    case 'decisive':
      stepDecisive(c, m, host, dt)
      break
    case 'retreat': {
      c.timer -= dt
      sailMothership(map, m, undefined, dt)
      if (c.timer <= 0) {
        c.phase = 'cruise'
        c.timer = cruiseSeconds(c.tension)
      }
      break
    }
  }
  if (c.phase === 'prep' || c.phase === 'muster' || c.phase === 'assault')
    m.v = approach(m.v, 0, dt)
  stepBroadside(c, m, host, dt)
}

/**
 * 决战（1.18.3 R4.4）：开到下一个泊位所在走廊的入口 → 沿走廊开进去 → 停 `DECISIVE.hold` 秒
 * （舷炮照常、导弹点名、放一波登陆船）→ 退回环线 → 换下一个登陆口。
 */
function stepDecisive(c: CommanderState, m: MothershipState, host: CommanderHost, dt: number) {
  const map = host.map
  const d = m.decisive
  const berths = decisiveBerths(map)
  if (!d || !berths.length) return
  // 挑泊位：顺航向的距离 + 3 × 泊位离登陆口的距离，越小越好；不连着去同一个登陆口（两个口轮流压）。
  // 母船只朝一个方向开，只按登陆口挑的话常常要绕大半圈（实测 215 秒才开到第一个泊位）。
  if (d.index < 0 || d.index >= berths.length) {
    const lastGate = d.last !== undefined ? berths[d.last]?.gate : undefined
    const others = berths.some((b) => b.gate !== lastGate)
    let pick = 0
    let best = Infinity
    berths.forEach((b, i) => {
      if (others && b.gate === lastGate) return
      const k = map.corridors.find((x) => x.id === b.corridor)
      const score = (k ? Math.abs(ringDelta(map, m.s, k.ringS)) : Infinity) + 3 * b.toGate
      if (score < best) {
        best = score
        pick = i
      }
    })
    d.index = pick
  }
  const berth = berths[d.index]!
  const corridor = map.corridors.find((k) => k.id === berth.corridor)
  if (!corridor) return
  const speed = DECISIVE.speed * sailFactor(m)
  switch (d.stage) {
    case 'sail':
      m.inshore = Math.max(0, m.inshore - BROADSIDE.advanceSpeed * dt)
      if (sailShortWay(map, m, corridor.ringS, dt) && m.inshore <= 0) {
        m.dir = 1
        d.stage = 'in'
        m.berth = { corridor: corridor.id, d: 0 }
      }
      break
    case 'in':
      m.v = 0
      m.berth = { corridor: corridor.id, d: Math.min(berth.d, (m.berth?.d ?? 0) + speed * dt) }
      if (m.berth.d >= berth.d - 1e-6) {
        d.stage = 'hold'
        d.timer = DECISIVE.hold
        d.waved = false
        d.missileTimer = DECISIVE.missile.interval / 2
        m.broadsideTimer = BROADSIDE.firstDelay
        m.broadsideWarned = false
      }
      break
    case 'hold': {
      m.v = 0
      d.timer -= dt
      const at = mothershipPosition(map, m)
      // 放一波登陆船：沿泊位所在的走廊冲登陆口；一波比一波多。
      if (!d.waved && d.timer <= DECISIVE.hold - DECISIVE.waveDelay) {
        d.waved = true
        const budget = DECISIVE.wave[0] + DECISIVE.wave[1] * d.waves
        d.waves++
        const squad = composeSquad({ ...c, assault: ACTS[3].assaults }, budget, m.stock)
        squad.forEach((kind, i) => {
          if (m.stock <= 0) return
          const ok = host.dispatch(
            kind,
            boatRoute(map, corridor, i, `${corridor.id}#决战${d.waves}.${i}`),
            { wait: COMMANDER.lateLaunch + i * COMMANDER.dispatchGap, prong: 0, role: 'assault' },
          )
          if (ok) m.stock--
        })
      }
      // 导弹：第三幕母船的导弹架，点射程内最值钱的工事。
      d.missileTimer -= dt
      if (d.missileTimer <= 0)
        d.missileTimer = host.fireMissile?.([at.x, at.z], DECISIVE.missile.range, DECISIVE.missile.damage)
          ? DECISIVE.missile.interval
          : 3
      if (d.timer <= 0) d.stage = 'out'
      break
    }
    case 'out':
      m.v = 0
      m.berth = { corridor: corridor.id, d: Math.max(0, (m.berth?.d ?? 0) - speed * dt) }
      if (m.berth.d <= 0) {
        m.berth = null
        d.stage = 'sail'
        d.last = d.index
        d.index = -1
      }
      break
  }
}

/**
 * 决战里母船走近路：沿环线朝近的那一边开（必要时掉头），张满帆（帆破了照样慢），到点刹停。
 * 平时母船只朝前开（1.18.0 试玩反馈），只有决战放开——绕大半圈才到泊位，决战会拖到四分钟以上。
 */
function sailShortWay(map: SeaMap, m: MothershipState, target: number, dt: number): boolean {
  const L = map.ring.length
  const delta = ringDelta(map, m.s, target)
  if (Math.abs(delta) < 0.3) {
    m.v = approach(m.v, 0, dt)
    return m.v < 0.05
  }
  const dir = delta > 0 ? 1 : -1
  if (dir !== m.dir) {
    // 掉头：先刹停，再换方向（渲染里船头跟着航向慢慢转过来）。
    m.v = approach(m.v, 0, dt)
    if (m.v > 0.05) {
      m.s = wrap(m.s + m.dir * m.v * dt, L)
      return false
    }
    m.dir = dir
  }
  const top = COMMANDER.fullSail * sailFactor(m)
  m.v = approach(m.v, Math.min(top, Math.max(0.25, brakeSpeed(Math.abs(delta)))), dt)
  m.s = wrap(m.s + dir * Math.min(Math.abs(delta), m.v * dt), L)
  return false
}

/** 护卫舰的舷炮（1.18.3 R4.2，第二幕起）：停在走廊入口带队时，打射程内最近的工事。 */
function stepEscortGuns(c: CommanderState, m: MothershipState, host: CommanderHost, dt: number) {
  if (c.act < ESCORT.guns.fromAct) return
  for (const e of m.escorts) {
    if (e.sunk || e.mode !== 'station') continue
    e.gunTimer -= dt
    if (e.gunTimer > 0) continue
    const at = escortPosition(host.map, e)
    e.gunTimer = host.fireBroadside?.([at.x, at.z], ESCORT.guns.range, ESCORT.guns.damage, true)
      ? ESCORT.guns.interval
      : 3
  }
}

/** 舷炮：第二幕起，集结/出击时母船朝岸边靠近，停稳后周期性炮击射程内最近的工事；其余时候退回环线。 */
function stepBroadside(c: CommanderState, m: MothershipState, host: CommanderHost, dt: number) {
  // 决战里停在泊位上的时候照样开舷炮（泊位已经贴近登陆口，不用再往岸边靠）。
  const berthed = c.phase === 'decisive' && m.decisive?.stage === 'hold'
  const k = host.map.corridors.find((x) => x.id === c.targetCorridor)
  const on =
    !berthed &&
    c.act >= BROADSIDE.fromAct &&
    (c.phase === 'muster' || c.phase === 'assault') &&
    !!k &&
    m.v < 0.05
  if (on) {
    const { nx, nz } = formationFrame(host.map, k)
    m.inshoreDir = [nx, nz]
  }
  if (c.phase !== 'decisive') {
    const goal = on ? BROADSIDE.advance : 0
    const step = BROADSIDE.advanceSpeed * dt
    m.inshore += Math.max(-step, Math.min(step, goal - m.inshore))
  }
  if (!berthed && (!on || m.inshore < BROADSIDE.advance - 0.5)) return
  m.broadsideTimer -= dt
  const at = mothershipPosition(host.map, m)
  // 预备动作（R4.5）：开炮前 `warn` 秒先发事件，炮口冒烟、音效，玩家看得见要挨炮。
  if (!m.broadsideWarned && m.broadsideTimer <= BROADSIDE.warn) {
    m.broadsideWarned = true
    host.onBroadsideReady?.([at.x, at.z])
  }
  if (m.broadsideTimer > 0) return
  m.broadsideWarned = false
  // 射程内没有工事就过几秒再看（玩家可能刚建）。
  m.broadsideTimer = host.fireBroadside?.([at.x, at.z], BROADSIDE.range, BROADSIDE.damage)
    ? BROADSIDE.interval
    : 3
}
