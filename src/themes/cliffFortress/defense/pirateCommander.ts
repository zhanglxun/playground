import { ACTS, COMMANDER, ENEMIES, type ActId, type EnemyKind, type XZ } from './defenseData'
import type { Corridor, GateId, SeaMap } from './map/seaMap'
import { buildRoute, type Route } from './routes'

/**
 * 海盗指挥官与母船（1.18.0 A1）：纯逻辑、确定性。
 *
 * 母船沿海图环线绕岛航行，指挥官按状态机推进节奏：
 *
 *   巡航（选目标、驶过去、补船）→ 集结（停下、甲板满）→ 出击（一艘艘放下水）→ 撤退（驶离、补船）→ 巡航…
 *
 * - **紧张度** 0–1：玩家守得稳就升（巡航变短、兵力变多），被登陆、被拆工事就降（给喘息）。
 * - **选目标**：开放的登陆口里，火力覆盖最弱的那个（玩家看母船往哪开，就知道要守哪边）。
 * - **幕**：每幕若干次常规进攻，之后一次「幕末高潮」（兵力翻倍、分两路）；打退高潮进入下一幕；
 *   第三幕的高潮打退 = 通关（P3 会换成母船决战）。
 */

export type CommanderPhase = 'cruise' | 'muster' | 'assault' | 'retreat'

export interface MothershipState {
  /** 环线弧长位置。 */
  s: number
  /** 上一次移动的方向（撤退时沿用）。 */
  dir: 1 | -1
  /** 甲板上待放的小船。 */
  stock: number
  stockMax: number
  restockTimer: number
}

export interface SquadOrder {
  kind: EnemyKind
  corridor: string
}

export interface CommanderState {
  phase: CommanderPhase
  timer: number
  act: ActId
  /** 本幕第几次进攻（从 0 数）；等于本幕常规次数时就是幕末高潮。 */
  assault: number
  /** 全局累计进攻次数（耐久倍率用）。 */
  totalAssaults: number
  tension: number
  targetGate: GateId | null
  targetCorridor: string | null
  /** 高潮时第二路的走廊。 */
  secondCorridor: string | null
  queue: SquadOrder[]
  dispatchTimer: number
  /** 本次进攻里登陆成功、被拆工事的次数（结算紧张度）。 */
  landings: number
  towersLost: number
}

export function freshMothership(map: SeaMap): MothershipState {
  // 开局停在离两个第一幕登陆口都远的地方（环线上离它们最远的那一点附近）。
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
    dir: 1,
    stock: COMMANDER.stockMax,
    stockMax: COMMANDER.stockMax,
    restockTimer: 0,
  }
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
    secondCorridor: null,
    queue: [],
    dispatchTimer: 0,
    landings: 0,
    towersLost: 0,
  }
}

export const isClimax = (c: Pick<CommanderState, 'act' | 'assault'>): boolean =>
  c.assault >= ACTS[c.act].assaults

/** 环线上从 a 到 b 的有符号最短弧长。 */
export function ringDelta(map: SeaMap, a: number, b: number): number {
  const L = map.ring.length
  let d = (((b - a) % L) + L) % L
  if (d > L / 2) d -= L
  return d
}

/** 本次进攻的兵力预算（威胁点数）。 */
export function assaultBudget(c: CommanderState): number {
  const act = ACTS[c.act]
  const base = act.budget[0] + act.budget[1] * Math.min(c.assault, act.assaults)
  const mult = (0.85 + 0.3 * c.tension) * (isClimax(c) ? act.climax : 1)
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

/** 选目标：开放登陆口里防守分最低的；同分时按进攻次数轮换。返回登陆口与离母船最近的那条走廊。 */
export function pickTarget(
  map: SeaMap,
  c: CommanderState,
  mothershipS: number,
  defenseScore: (corridor: Corridor) => number,
  exclude?: GateId,
): { gate: GateId; corridor: Corridor } | null {
  // 新一幕刚开放的登陆口，这一幕的第一次进攻不打它：给玩家一个回合去布防（HUD 会提示新登陆口）。
  const fresh = (g: { act: number }) => c.act > 1 && g.act === c.act && c.assault === 0
  const open = map.gates.filter((g) => g.act <= c.act && g.id !== exclude && !fresh(g))
  if (!open.length) return null
  const scored = open.map((g, i) => {
    const own = map.corridors.filter((k) => k.gate === g.id)
    const score = own.length ? Math.min(...own.map(defenseScore)) : Infinity
    return { g, own, score, order: (i + c.totalAssaults) % open.length }
  })
  scored.sort((a, b) => a.score - b.score || a.order - b.order)
  for (const { g, own } of scored) {
    if (!own.length) continue
    const corridor = [...own].sort(
      (a, b) =>
        Math.abs(ringDelta(map, mothershipS, a.ringS)) -
          Math.abs(ringDelta(map, mothershipS, b.ringS)) || a.id.localeCompare(b.id),
    )[0]!
    return { gate: g.id, corridor }
  }
  return null
}

/** 小船的航线：母船所在处 → 沿环线（短的那边）→ 走廊入口 → 走廊 → 登陆口。 */
export function dispatchRoute(
  map: SeaMap,
  mothershipS: number,
  corridor: Corridor,
  id: string,
): Route {
  const points: XZ[] = []
  const d = ringDelta(map, mothershipS, corridor.ringS)
  const n = Math.max(1, Math.ceil(Math.abs(d) / 6))
  for (let k = 0; k < n; k++) {
    const p = map.ringPoint(mothershipS + (d * k) / n)
    points.push([p.x, p.z])
  }
  points.push(...corridor.points)
  return buildRoute(id, points)
}

/** 指挥官要用到的外部能力（由模拟提供）。 */
export interface CommanderHost {
  map: SeaMap
  defenseScore(corridor: Corridor): number
  /** 还活着（含已登陆）的海盗船数。 */
  enemiesAlive(): number
  dispatch(kind: EnemyKind, route: Route): void
  onPhase(phase: CommanderPhase, c: CommanderState): void
  /** 一次进攻被打退。返回 true 表示整局结束（第三幕高潮打退 = 通关）。 */
  onAssaultCleared(c: CommanderState, climax: boolean): boolean
}

const cruiseSeconds = (tension: number) =>
  COMMANDER.cruise[0] + (COMMANDER.cruise[1] - COMMANDER.cruise[0]) * tension

/** 推进一个子步。 */
export function stepCommander(
  c: CommanderState,
  m: MothershipState,
  host: CommanderHost,
  dt: number,
): void {
  const map = host.map
  // 补船：除了出击中，一直在补。
  if (c.phase !== 'assault' && m.stock < m.stockMax) {
    m.restockTimer += dt
    while (m.restockTimer >= COMMANDER.restockEvery && m.stock < m.stockMax) {
      m.restockTimer -= COMMANDER.restockEvery
      m.stock++
    }
  }
  const moveToward = (target: number, speed: number) => {
    const d = ringDelta(map, m.s, target)
    if (Math.abs(d) < 1e-3) return true
    const stepLen = Math.min(Math.abs(d), speed * dt)
    m.dir = d > 0 ? 1 : -1
    m.s = (((m.s + m.dir * stepLen) % map.ring.length) + map.ring.length) % map.ring.length
    return Math.abs(d) - stepLen < 1e-3
  }
  const corridor = (id: string | null) => map.corridors.find((k) => k.id === id) ?? null

  switch (c.phase) {
    case 'cruise': {
      if (!c.targetCorridor) {
        const climax = isClimax(c)
        if (climax) m.stockMax = COMMANDER.climaxStockMax
        const pick = pickTarget(map, c, m.s, host.defenseScore)
        c.targetGate = pick?.gate ?? null
        c.targetCorridor = pick?.corridor.id ?? null
        c.secondCorridor = null
        if (climax && pick) {
          const second = pickTarget(map, c, m.s, host.defenseScore, pick.gate)
          c.secondCorridor = second?.corridor.id ?? null
        }
        host.onPhase('cruise', c)
      }
      c.timer -= dt
      const target = corridor(c.targetCorridor)
      const arrived = target ? moveToward(target.ringS, COMMANDER.cruiseSpeed) : true
      if (c.timer <= 0 && arrived) {
        c.phase = 'muster'
        c.timer = COMMANDER.muster
        host.onPhase('muster', c)
      }
      break
    }
    case 'muster': {
      c.timer -= dt
      if (c.timer <= 0) {
        const kinds = composeSquad(c, assaultBudget(c), m.stock)
        c.queue = kinds.map((kind, i) => ({
          kind,
          corridor: c.secondCorridor && i % 2 === 1 ? c.secondCorridor : (c.targetCorridor ?? ''),
        }))
        c.dispatchTimer = 0
        c.landings = 0
        c.towersLost = 0
        c.phase = 'assault'
        host.onPhase('assault', c)
      }
      break
    }
    case 'assault': {
      c.dispatchTimer -= dt
      while (c.queue.length && c.dispatchTimer <= 0) {
        const order = c.queue.shift()!
        const k = corridor(order.corridor)
        if (k && m.stock > 0) {
          m.stock--
          host.dispatch(order.kind, dispatchRoute(map, m.s, k, `${k.id}#${c.totalAssaults}`))
        }
        c.dispatchTimer += COMMANDER.dispatchGap
      }
      if (!c.queue.length && host.enemiesAlive() === 0) {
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
        } else c.assault++
        c.targetCorridor = null
        c.targetGate = null
        c.secondCorridor = null
        c.phase = 'retreat'
        c.timer = COMMANDER.retreat
        host.onPhase('retreat', c)
      }
      break
    }
    case 'retreat': {
      c.timer -= dt
      m.s =
        (((m.s + m.dir * COMMANDER.retreatSpeed * dt) % map.ring.length) + map.ring.length) %
        map.ring.length
      if (c.timer <= 0) {
        c.phase = 'cruise'
        c.timer = cruiseSeconds(c.tension)
      }
      break
    }
  }
}
