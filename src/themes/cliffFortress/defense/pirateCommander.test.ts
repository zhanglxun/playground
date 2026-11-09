import { describe, expect, it } from 'vitest'
import { ACTS, COMMANDER, ENEMIES, type ActId, type EnemyKind } from './defenseData'
import { seaMap } from './map/seaMap'
import {
  assaultBudget,
  composeSquad,
  escortsFor,
  formationSlot,
  freshCommander,
  freshMothership,
  rankGates,
  ringAhead,
  ringDelta,
  scoutRoute,
  stepCommander,
  type CommanderHost,
  type CommanderPhase,
  type CommanderState,
  type MothershipState,
} from './pirateCommander'
import type { Route } from './routes'

const map = seaMap()
const DT = 0.05

interface Launch {
  kind: EnemyKind
  route: Route
  wait: number
  prong: number
  role: 'assault' | 'scout'
}

/** 假宿主：放下的船都算活着，直到 `kill()`；侦察船一放出去就算回报（模拟里由船自己回去报信）。 */
function host(c: CommanderState, overrides: Partial<CommanderHost> = {}) {
  const phases: CommanderPhase[] = []
  const launched: Launch[] = []
  let alive = 0
  let released = 0
  const h: CommanderHost & {
    phases: typeof phases
    launched: typeof launched
    kill(): void
    released(): number
  } = {
    map,
    defenseScore: () => 0,
    enemiesAlive: () => alive,
    dispatch: (kind, route, opts) => {
      launched.push({ kind, route, ...opts })
      if (opts.role === 'scout') c.scout = 'back'
      else alive++
      return true
    },
    release: () => {
      released++
    },
    onPhase: (p) => phases.push(p),
    onAssaultCleared: () => false,
    phases,
    launched,
    kill: () => {
      alive = 0
    },
    released: () => released,
    ...overrides,
  }
  return h
}

function runUntil(
  c: CommanderState,
  m: MothershipState,
  h: CommanderHost,
  done: () => boolean,
  seconds = 600,
) {
  for (let i = 0; i < seconds / DT && !done(); i++) stepCommander(c, m, h, DT)
}

describe('海盗舰队的航行', () => {
  it('母船只朝前开、不掉头；航速不超过满帆速度，加减速有上限；一直开下去会绕完整圈', () => {
    const c = freshCommander()
    const m = freshMothership(map)
    const h = host(c)
    let lastS = m.s,
      lastV = m.v,
      travelled = 0
    for (let i = 0; i < 1500 / DT; i++) {
      stepCommander(c, m, h, DT)
      const forward = ringAhead(map, lastS, m.s)
      expect(forward, `step ${i}`).toBeLessThan(COMMANDER.fullSail * DT + 1e-6)
      expect(m.v).toBeGreaterThanOrEqual(0)
      expect(Math.abs(m.v - lastV)).toBeLessThanOrEqual(
        Math.max(COMMANDER.accel, COMMANDER.brake) * DT + 1e-6,
      )
      travelled += forward
      lastS = m.s
      lastV = m.v
      // 打退每一次进攻（这里只关心航行）。
      if (c.phase === 'assault' && !c.prongs.some((p) => p.queue.length)) h.kill()
    }
    expect(travelled).toBeGreaterThan(map.ring.length)
  })

  it('平时护卫舰在母船后面列队跟着', () => {
    const c = { ...freshCommander(), act: 3 as ActId }
    const m = freshMothership(map, 3)
    expect(m.escorts).toHaveLength(escortsFor(3))
    const h = host(c)
    // 第一次巡航刚开始：还没分兵前先跟着走一阵。
    c.prongs = [
      { gate: 'beach', corridor: 'beach-1', source: -1, queue: [], lowered: 0, lowerTimer: 0 },
    ]
    c.targetCorridor = 'beach-1'
    for (let i = 0; i < 40 / DT; i++) stepCommander(c, m, h, DT)
    m.escorts.forEach((e, k) =>
      expect(Math.abs(ringDelta(map, m.s, e.s) + COMMANDER.escortGap * (k + 1))).toBeLessThan(3),
    )
  })
})

describe('一次进攻的节奏', () => {
  it('巡航 → 侦察 → 集结（船一艘艘吊下水排队）→ 出击 → 撤退 → 巡航', () => {
    const c = freshCommander()
    const m = freshMothership(map)
    const h = host(c)
    runUntil(c, m, h, () => c.phase === 'muster')
    expect(h.phases).toEqual(['cruise', 'muster'])
    // 侦察船在集结之前放出去，航线终点回到主攻走廊入口（母船停在那里）。
    const scout = h.launched.find((l) => l.role === 'scout')!
    const corridor = map.corridors.find((k) => k.id === c.targetCorridor)!
    const end = scout.route.points.at(-1)!
    expect(
      Math.hypot(end[0] - corridor.points[0]![0], end[1] - corridor.points[0]![1]),
    ).toBeLessThan(0.5)
    // 集结：母船停在走廊入口；船陆续下水，排队等命令（wait = Infinity）。
    expect(Math.abs(ringDelta(map, m.s, corridor.ringS))).toBeLessThan(0.5)
    expect(m.v).toBe(0)
    runUntil(c, m, h, () => c.phase !== 'muster')
    const boats = h.launched.filter((l) => l.role === 'assault')
    expect(boats.length).toBeGreaterThan(1)
    for (const b of boats) {
      expect(b.wait).toBe(Infinity)
      const [x, z] = b.route.points[0]!
      expect(Math.hypot(x - corridor.points[0]![0], z - corridor.points[0]![1])).toBeLessThan(16)
      const gate = map.gates.find((g) => g.id === corridor.gate)!
      expect(b.route.points.at(-1)).toEqual([gate.x, gate.z])
    }
    expect(c.phase).toBe('assault')
    expect(h.released()).toBe(1)
    h.kill()
    stepCommander(c, m, h, DT)
    expect(c.phase).toBe('retreat')
    expect(c.assault).toBe(1)
    runUntil(c, m, h, () => c.phase !== 'retreat')
    expect(c.phase).toBe('cruise')
  })

  it('侦察船没回来（还在外面）就不集结', () => {
    const c = freshCommander()
    const m = freshMothership(map)
    const h = host(c, {
      dispatch: (_k, _r, opts) => {
        if (opts.role === 'scout') c.scout = 'out'
        return true
      },
    })
    runUntil(c, m, h, () => c.phase !== 'cruise', 400)
    expect(c.phase).toBe('cruise')
    expect(c.scout).toBe('out')
    c.scout = 'lost'
    runUntil(c, m, h, () => c.phase !== 'cruise', 5)
    expect(c.phase).toBe('muster')
  })

  it('排队位置在带队船朝岛的那一侧', () => {
    for (const corridor of map.corridors) {
      const entry = corridor.points[0]!
      const gate = map.gates.find((g) => g.id === corridor.gate)!
      const slot = formationSlot(map, corridor, 2)
      expect(Math.hypot(slot[0] - gate.x, slot[1] - gate.z)).toBeLessThan(
        Math.hypot(entry[0] - gate.x, entry[1] - gate.z),
      )
    }
  })

  it('侦察船的航线：沿走廊摸进去再原路回来', () => {
    const corridor = map.corridors[0]!
    const route = scoutRoute(map, corridor.ringS, corridor, 's')
    const start = route.points[0]!,
      end = route.points.at(-1)!
    expect(Math.hypot(start[0] - end[0], start[1] - end[1])).toBeLessThan(0.5)
    expect(route.length).toBeGreaterThan(corridor.length * COMMANDER.scoutDepth * 1.9)
  })
})

describe('选目标与多路进攻', () => {
  it('火力最弱的开放登陆口排最前；第一幕不打第二幕才开放的口', () => {
    const c = freshCommander()
    const weak = (gid: string) => (k: { gate: string }) => (k.gate === gid ? 0 : 100)
    expect(rankGates(map, c, weak('shoal'))[0]).toBe('shoal')
    expect(rankGates(map, c, weak('beach'))[0]).toBe('beach')
    expect(rankGates(map, c, weak('fortGate'))).not.toContain('fortGate')
  })

  it('新一幕刚开放的登陆口，第一次进攻不打它', () => {
    const c = { ...freshCommander(), act: 2 as const, assault: 0 }
    const weakFort = (k: { gate: string }) => (k.gate === 'fortGate' ? 0 : 100)
    expect(rankGates(map, c, weakFort)).not.toContain('fortGate')
    expect(rankGates(map, { ...c, assault: 1 }, weakFort)[0]).toBe('fortGate')
  })

  it('编队只用本幕的船、不超预算；总攻预算明显更高', () => {
    for (const act of [1, 2, 3] as const) {
      const c = { ...freshCommander(), act }
      const budget = assaultBudget(c)
      const squad = composeSquad(c, budget, 99)
      expect(squad.length).toBeGreaterThan(0)
      for (const k of squad) expect(ACTS[act].enemies).toContain(k)
      expect(squad.reduce((s, k) => s + ENEMIES[k].threat, 0)).toBeLessThanOrEqual(budget)
      expect(assaultBudget({ ...c, assault: ACTS[act].assaults })).toBeGreaterThan(budget * 1.5)
    }
  })

  it('侦察回报兵力 +10%，侦察船被击沉 -10%', () => {
    const c = { ...freshCommander(), act: 2 as ActId, assault: 3 }
    const base = assaultBudget(c)
    expect(assaultBudget({ ...c, scout: 'back' })).toBeGreaterThan(base)
    expect(assaultBudget({ ...c, scout: 'lost' })).toBeLessThan(base)
  })

  it('第三幕总攻四路齐发：四个登陆口各一路，护卫舰各自开到自己的走廊入口放船', () => {
    const c = { ...freshCommander(), act: 3 as ActId, assault: ACTS[3].assaults, timer: 0 }
    const m = freshMothership(map, 3)
    const h = host(c)
    runUntil(c, m, h, () => c.phase === 'assault', 900)
    expect(c.phase).toBe('assault')
    expect(c.prongs).toHaveLength(4)
    expect(new Set(c.prongs.map((p) => p.gate)).size).toBe(4)
    expect(m.stockMax).toBe(COMMANDER.climaxStockMax)
    // 护卫舰开到位以后，四路都放了船。
    runUntil(c, m, h, () => !c.prongs.some((p) => p.queue.length), 600)
    for (const p of c.prongs) {
      if (p.source < 0) continue
      const k = map.corridors.find((x) => x.id === p.corridor)!
      expect(Math.abs(ringDelta(map, m.escorts[p.source]!.s, k.ringS))).toBeLessThan(0.5)
    }
    expect(new Set(h.launched.filter((l) => l.role === 'assault').map((l) => l.prong)).size).toBe(4)
    // 打完：护卫舰回编队。
    h.kill()
    stepCommander(c, m, h, DT)
    expect(m.escorts.every((e) => e.mode === 'rejoin' || e.mode === 'follow')).toBe(true)
  })

  it('紧张度：守得干净就升，被登陆就降', () => {
    const run = (landings: number) => {
      const c = freshCommander()
      const m = freshMothership(map)
      const h = host(c)
      runUntil(c, m, h, () => c.phase === 'assault')
      runUntil(c, m, h, () => !c.prongs.some((p) => p.queue.length), 60)
      c.landings = landings
      h.kill()
      stepCommander(c, m, h, DT)
      return c.tension
    }
    expect(run(0)).toBeGreaterThan(COMMANDER.tension)
    expect(run(2)).toBeLessThan(COMMANDER.tension)
  })
})
