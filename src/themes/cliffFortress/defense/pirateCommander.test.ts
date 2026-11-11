import { describe, expect, it } from 'vitest'
import {
  ACTS,
  BROADSIDE,
  COMMANDER,
  ENEMIES,
  TACTIC_TUNING,
  type ActId,
  type EnemyKind,
  type TacticId,
} from './defenseData'
import { seaMap } from './map/seaMap'
import {
  assaultBudget,
  composeSquad,
  composeTacticSquad,
  escortsFor,
  formationSlot,
  freshCommander,
  freshMothership,
  pickTactics,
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
  delay?: number
  hold?: { back: number; seconds: number }
  suppressLead?: number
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

  it('第三幕总攻两路齐发：两个登陆口各一路，护卫舰开到自己的走廊入口放船', () => {
    const c = { ...freshCommander(), act: 3 as ActId, assault: ACTS[3].assaults, timer: 0 }
    const m = freshMothership(map, 3)
    const h = host(c)
    runUntil(c, m, h, () => c.phase === 'assault', 900)
    expect(c.phase).toBe('assault')
    expect(c.prongs).toHaveLength(2)
    expect(new Set(c.prongs.map((p) => p.gate)).size).toBe(2)
    expect(m.stockMax).toBe(COMMANDER.climaxStockMax)
    // 护卫舰开到位以后，两路都放了船。
    runUntil(c, m, h, () => !c.prongs.some((p) => p.queue.length), 600)
    for (const p of c.prongs) {
      if (p.source < 0) continue
      const k = map.corridors.find((x) => x.id === p.corridor)!
      expect(Math.abs(ringDelta(map, m.escorts[p.source]!.s, k.ringS))).toBeLessThan(0.5)
    }
    expect(new Set(h.launched.filter((l) => l.role === 'assault').map((l) => l.prong)).size).toBe(2)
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

describe('指挥官的战术（第二幕起）', () => {
  const pickAll = (act: ActId, tension: number, hurt: boolean) => {
    const c = { ...freshCommander(), act, tension }
    const picks: TacticId[][] = []
    for (let i = 0; i < ACTS[act].assaults; i++) {
      c.assault = i
      const table = ACTS[act].prongs
      const tactics = pickTactics(c, table[Math.min(i, table.length - 1)]!)
      picks.push(tactics)
      c.actTactics.push(tactics[0]!)
      c.lastTactic = tactics[0]!
      c.lastHurt = hurt
    }
    return picks
  }

  it('第一幕永远是蜂群，编队与此前完全一致', () => {
    expect(pickTactics(freshCommander(), 1)).toEqual(['swarm'])
    const c = { ...freshCommander(), act: 2 as ActId }
    for (const budget of [10, 24, 40])
      expect(composeTacticSquad(c, budget, 99, ['swarm'])).toEqual(composeSquad(c, budget, 99))
  })

  it('第二幕的常规进攻里，三种战术各至少出现一次（不论紧张度与上一轮结果）', () => {
    for (const tension of [0, 0.3, 0.5, 0.7, 1])
      for (const hurt of [false, true]) {
        const primaries = pickAll(2, tension, hurt).map((t) => t[0])
        for (const t of ['suppress', 'feint', 'fireship'] as const)
          expect(primaries, `tension ${tension} hurt ${hurt}`).toContain(t)
        // 佯攻只会出现在多路进攻里。
        primaries.forEach((t, i) => {
          if (t === 'feint') expect(ACTS[2].prongs[i]).toBeGreaterThanOrEqual(2)
        })
      }
  })

  it('选战术是确定性的：同样的状态选出同样的战术；没得手就换，得手可以再来', () => {
    const base = {
      ...freshCommander(),
      act: 2 as ActId,
      assault: 3,
      // 1.18.3 R3：池子里七种都用过了，下面的比较才有意义（还有没用过的战术时优先用没见过的）。
      actTactics: [
        'suppress',
        'fireship',
        'feint',
        'airRaid',
        'bombard',
        'smoke',
        'breach',
      ] as TacticId[],
    }
    const a = pickTactics({ ...base, lastTactic: 'feint', lastHurt: false }, 1)
    expect(pickTactics({ ...base, lastTactic: 'feint', lastHurt: false }, 1)).toEqual(a)
    expect(pickTactics({ ...base, lastTactic: 'fireship', lastHurt: false }, 1)[0]).not.toBe(
      'fireship',
    )
    expect(pickTactics({ ...base, lastTactic: 'fireship', lastHurt: true }, 1)[0]).toBe('fireship')
  })

  it('第三幕常规进攻混用两种战术；总攻：第二幕佯攻 + 火船 + 空袭，第三幕五种齐上（烟幕、破桩不进总攻）；第一幕末带风筝；按缺口加分', () => {
    const c = { ...freshCommander(), act: 3 as ActId, assault: 2 }
    const mix = pickTactics(c, 3)
    expect(mix).toHaveLength(2)
    expect(new Set(mix).size).toBe(2)
    // 1.18.3 R3：烟幕突击与破桩只进常规轮换，总攻构成与 R2 相同（见 pickTactics 的注释）。
    expect(pickTactics({ ...c, assault: ACTS[3].assaults }, 4).sort()).toEqual([
      'airRaid',
      'bombard',
      'feint',
      'fireship',
      'suppress',
    ])
    expect(pickTactics({ ...c, act: 2, assault: ACTS[2].assaults }, 3).sort()).toEqual([
      'airRaid',
      'feint',
      'fireship',
    ])
    // 第一幕：蜂群与破桩轮换，幕末总攻带一批火焰风筝。
    expect(pickTactics({ ...c, act: 1, assault: 0 }, 1)).toEqual(['swarm'])
    expect(pickTactics({ ...c, act: 1, assault: ACTS[1].assaults }, 2)).toEqual([
      'swarm',
      'airRaid',
    ])
    // 按缺口加分：同样的状态，缺防空时空袭被选中。
    const fresh = { ...freshCommander(), act: 3 as ActId, assault: 0 }
    expect(pickTactics(fresh, 1, { airRaid: 3 })).toEqual(['airRaid'])
    expect(pickTactics(fresh, 1, { bombard: 3 })).toEqual(['bombard'])
  })

  it('火船不进常规编队，只在火船战术里出场并排在最前', () => {
    for (const act of [2, 3] as const) {
      const c = { ...freshCommander(), act, assault: 1 }
      expect(composeSquad(c, 60, 99)).not.toContain('fireship')
      const squad = composeTacticSquad(c, 40, 99, ['fireship'])
      expect(squad.slice(0, 2)).toEqual(['fireship', 'fireship'])
      expect(squad.reduce((s, k) => s + ENEMIES[k].threat, 0)).toBeLessThanOrEqual(40)
    }
    const suppress = composeTacticSquad({ ...freshCommander(), act: 2 as ActId }, 40, 99, [
      'suppress',
    ])
    expect(suppress[0]).toBe('gunboat')
    expect(suppress).toContain('transport')
  })

  /** 打到集结，返回指挥官放出来的进攻船（按出场顺序）。 */
  const muster = (over: Partial<CommanderState>) => {
    const c = { ...freshCommander(), act: 2 as ActId, timer: 0, ...over }
    const m = freshMothership(map, 2)
    const tactics: TacticId[][] = []
    const h = host(c, { onTactic: (t) => tactics.push([...t]) })
    runUntil(c, m, h, () => c.phase === 'assault', 900)
    runUntil(c, m, h, () => !c.prongs.some((p) => p.queue.length), 300)
    return { c, m, h, tactics }
  }

  it('掩护突击：炮艇带压制命令，运输船等压制开始后才冲；选中的战术进入状态并发出事件', () => {
    const { c, h, tactics } = muster({ assault: 0 })
    expect(c.tactics).toEqual(['suppress'])
    expect(tactics).toEqual([['suppress']])
    const boats = h.launched.filter((l) => l.role === 'assault')
    const guns = boats.filter((b) => b.kind === 'gunboat')
    const rest = boats.filter((b) => b.kind !== 'gunboat')
    expect(guns.length).toBeGreaterThan(0)
    expect(rest.some((b) => b.kind === 'transport')).toBe(true)
    for (const g of guns)
      expect(g.hold).toEqual({
        back: TACTIC_TUNING.suppress.standoff,
        seconds: TACTIC_TUNING.suppress.holdSeconds,
      })
    for (const r of rest) expect(r.suppressLead).toBe(TACTIC_TUNING.suppress.lead)
    // 炮艇排在队列前面（先吊下水、先出发）。
    expect(boats.indexOf(guns[0]!)).toBeLessThan(boats.indexOf(rest[0]!))
  })

  it('佯攻：护卫舰那一路先出小股小船、不延迟；母船主攻那一路晚几秒才放', () => {
    const { c, h } = muster({ assault: 2, actTactics: ['suppress', 'fireship'] })
    expect(c.tactics).toEqual(['feint'])
    expect(c.prongs).toHaveLength(2)
    expect(c.prongs[0]!.source).toBe(-1)
    expect(c.prongs[1]!.decoy).toBe(true)
    expect(c.prongs[0]!.decoy).toBe(false)
    const boats = h.launched.filter((l) => l.role === 'assault')
    const decoy = boats.filter((b) => b.prong === 1)
    const main = boats.filter((b) => b.prong === 0)
    expect(decoy.length).toBeGreaterThan(0)
    expect(decoy.length).toBeLessThanOrEqual(TACTIC_TUNING.feint.decoyBoats)
    expect(decoy.every((b) => b.kind === 'skiff' && !b.delay)).toBe(true)
    expect(main.length).toBeGreaterThan(decoy.length)
    expect(main.every((b) => b.delay === TACTIC_TUNING.feint.mainDelay)).toBe(true)
  })

  it('火船战术：火船打头出场，不带压制命令', () => {
    const { c, h } = muster({ assault: 1, actTactics: ['suppress'], lastTactic: 'suppress' })
    expect(c.tactics).toEqual(['fireship'])
    const boats = h.launched.filter((l) => l.role === 'assault')
    expect(boats[0]!.kind).toBe('fireship')
    expect(boats.filter((b) => b.kind === 'fireship').length).toBeGreaterThanOrEqual(2)
    for (const b of boats.filter((b) => b.kind === 'fireship')) {
      expect(b.hold).toBeUndefined()
      expect(b.suppressLead).toBeUndefined()
    }
  })
})

describe('母船舷炮', () => {
  const run = (act: ActId) => {
    const c = { ...freshCommander(), act, timer: 0 }
    const m = freshMothership(map, act)
    const shots: { from: readonly [number, number]; range: number; damage: number }[] = []
    const h = host(c, {
      fireBroadside: (from, range, damage) => {
        shots.push({ from, range, damage })
        return true
      },
    })
    runUntil(c, m, h, () => c.phase === 'assault', 900)
    const settled: number[] = []
    for (let i = 0; i < 40 / DT; i++) {
      stepCommander(c, m, h, DT)
      if (i % 20 === 0) settled.push(m.inshore)
    }
    return { c, m, shots, settled }
  }

  it('第一幕不开炮、也不靠岸', () => {
    const { shots, m } = run(1)
    expect(shots).toHaveLength(0)
    expect(m.inshore).toBe(0)
  })

  it('第二幕起集结时朝岸边靠近，停稳后按固定间隔开炮', () => {
    const { shots, m, c, settled } = run(2)
    expect(m.inshore).toBeCloseTo(BROADSIDE.advance, 1)
    // 平滑靠近：相邻采样不超过速度上限。
    for (let i = 1; i < settled.length; i++)
      expect(settled[i]! - settled[i - 1]!).toBeLessThanOrEqual(BROADSIDE.advanceSpeed + 1e-6)
    expect(shots.length).toBeGreaterThanOrEqual(2)
    expect(shots[0]!.damage).toBe(BROADSIDE.damage)
    expect(shots[0]!.range).toBe(BROADSIDE.range)
    // 开炮位置 = 环线位置朝岛偏出去的那一截。
    const ring = map.ringPoint(m.s)
    expect(Math.hypot(shots[0]!.from[0] - ring.x, shots[0]!.from[1] - ring.z)).toBeCloseTo(
      BROADSIDE.advance,
      1,
    )
    expect(c.phase).toBe('assault')
  })
})
