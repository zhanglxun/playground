import { ACTS, COMMANDER, ENEMIES, type ActId, type EnemyKind, type XZ } from './defenseData'
import type { Corridor, GateId, SeaMap } from './map/seaMap'
import { buildRoute, type Route } from './routes'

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
 *   开到别的登陆口外面放船（第三幕总攻四路齐发 = 全面战争）。
 * - **侦察**：侦察船平安回去，这次进攻兵力 +10%；被击沉，兵力 -10% 并有赏金。
 * - **紧张度** 0–1：玩家守得稳就升（巡航变短、兵力变多），被登陆、被拆工事就降（给喘息）。
 * - **幕**：每幕若干次常规进攻，之后一次「幕末总攻」；打退总攻进入下一幕；第三幕总攻打退 = 通关。
 */

export type CommanderPhase = 'cruise' | 'muster' | 'assault' | 'retreat'
export type ScoutState = 'none' | 'out' | 'back' | 'lost'
export type EscortMode = 'follow' | 'detach' | 'station' | 'rejoin'

export interface EscortState {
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
}

export const escortsFor = (act: ActId): number => Math.max(...ACTS[act].prongs) - 1

function freshEscorts(count: number, motherS: number, ringLength: number): EscortState[] {
  return Array.from({ length: count }, (_, k) => ({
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
    escorts: freshEscorts(escortsFor(act), bestS, map.ring.length),
  }
}

/** 换幕或读档时把护卫舰补到这一幕的数量，全部回到编队。 */
export function resetEscorts(m: MothershipState, act: ActId, ringLength: number): void {
  m.escorts = freshEscorts(escortsFor(act), m.s, ringLength)
}

export function freshCommander(): CommanderState {
  return {
    phase: 'cruise',
    timer: COMMANDER.firstCruise,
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
  const pool = [...ACTS[c.act].enemies].sort((a, b) => ENEMIES[a].threat - ENEMIES[b].threat)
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
export function formationSlot(map: SeaMap, corridor: Corridor, index: number): XZ {
  const [ex, ez] = corridor.points[0]!
  const a = map.ringPoint(corridor.ringS - 1),
    b = map.ringPoint(corridor.ringS + 1)
  const tl = Math.hypot(b.x - a.x, b.z - a.z) || 1
  const tx = (b.x - a.x) / tl,
    tz = (b.z - a.z) / tl
  const next = corridor.points[1] ?? corridor.points[0]!
  // 法向取指向走廊下一个点的那一侧。
  const side = Math.sign(-tz * (next[0] - ex) + tx * (next[1] - ez)) || 1
  const nx = -tz * side,
    nz = tx * side
  const row = Math.floor(index / 5),
    col = (index % 5) - 2
  const out = COMMANDER.formationSide + row * 3
  return [ex + nx * out + tx * col * 4, ez + nz * out + tz * col * 4]
}

/** 吊下水的船的航线：船舷边的排队位置 → 走廊（跳过入口点，那是带队船自己）→ 登陆口。 */
export function boatRoute(map: SeaMap, corridor: Corridor, index: number, id: string): Route {
  return buildRoute(id, [formationSlot(map, corridor, index), ...corridor.points.slice(1)])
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
    opts: { wait: number; prong: number; role: 'assault' | 'scout' },
  ): boolean
  /** 出击：排队等命令的船按各路的顺序一艘接一艘出发。 */
  release(): void
  onPhase(phase: CommanderPhase, c: CommanderState): void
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
  if (target === undefined) {
    m.v = approach(m.v, COMMANDER.cruiseSpeed, dt)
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
  const top = late ? COMMANDER.fullSail : COMMANDER.cruiseSpeed
  m.v = approach(m.v, Math.min(top, Math.max(0.25, brakeSpeed(d))), dt)
  m.s = wrap(m.s + Math.min(d, m.v * dt), L)
  return false
}

function sailEscorts(map: SeaMap, m: MothershipState, dt: number) {
  const L = map.ring.length
  m.escorts.forEach((e, k) => {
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
  return !!e && e.mode === 'station' && (c.phase === 'muster' || c.phase === 'assault')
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
  const n = Math.min(prongCount(c), ranked.length, m.escorts.length + 1)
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
  const free = new Set(m.escorts.map((_, k) => k))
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
    m.restockTimer += dt
    while (m.restockTimer >= COMMANDER.restockEvery && m.stock < m.stockMax) {
      m.restockTimer -= COMMANDER.restockEvery
      m.stock++
    }
  }
  sailEscorts(map, m, dt)

  // 集结、出击时，各路带队船停好了就一艘艘往下放船。
  const lowerBoats = () => {
    c.prongs.forEach((prong, index) => {
      if (!prong.queue.length || !sourceReady(c, m, prong)) return
      prong.lowerTimer -= dt
      if (prong.lowerTimer > 0) return
      const k = corridor(prong.corridor)
      const kind = prong.queue.shift()!
      if (!k || m.stock <= 0) {
        prong.queue.length = 0
        return
      }
      const ok = host.dispatch(
        kind,
        boatRoute(map, k, prong.lowered, `${k.id}#${c.totalAssaults}.${prong.lowered}`),
        {
          // 集结时放下的船排队等出击；出击后才到位的（护卫舰晚到）放下就走。
          wait: c.phase === 'muster' ? Infinity : COMMANDER.lateLaunch,
          prong: index,
          role: 'assault',
        },
      )
      if (ok) m.stock--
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
        const kinds = composeSquad(c, assaultBudget(c), m.stock)
        kinds.forEach((kind, i) => c.prongs[i % c.prongs.length]?.queue.push(kind))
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
        const over = host.onAssaultCleared(c, climax)
        if (over) return
        if (climax) {
          c.act = Math.min(3, c.act + 1) as ActId
          c.assault = 0
          m.stockMax = COMMANDER.stockMax
          // 新的一幕多一艘护卫舰：从母船后面跟上来。
          while (m.escorts.length < escortsFor(c.act))
            m.escorts.push({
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
        c.scout = 'none'
        c.phase = 'retreat'
        c.timer = COMMANDER.retreat
        host.onPhase('retreat', c)
      }
      break
    }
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
  if (c.phase === 'muster' || c.phase === 'assault') m.v = approach(m.v, 0, dt)
}
