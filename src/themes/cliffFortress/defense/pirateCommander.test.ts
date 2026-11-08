import { describe, expect, it } from 'vitest'
import { ACTS, COMMANDER, ENEMIES } from './defenseData'
import { seaMap } from './map/seaMap'
import {
  assaultBudget,
  composeSquad,
  dispatchRoute,
  freshCommander,
  freshMothership,
  pickTarget,
  ringDelta,
  stepCommander,
  type CommanderHost,
  type CommanderPhase,
} from './pirateCommander'
import type { Route } from './routes'

const map = seaMap()

function host(overrides: Partial<CommanderHost> = {}) {
  const phases: CommanderPhase[] = []
  const launched: { kind: string; route: Route }[] = []
  let alive = 0
  const h: CommanderHost & { phases: typeof phases; launched: typeof launched; kill(): void } = {
    map,
    defenseScore: () => 0,
    enemiesAlive: () => alive,
    dispatch: (kind, route) => {
      alive++
      launched.push({ kind, route })
    },
    onPhase: (p) => phases.push(p),
    onAssaultCleared: () => false,
    phases,
    launched,
    kill: () => {
      alive = 0
    },
    ...overrides,
  }
  return h
}

describe('海盗指挥官', () => {
  it('巡航 → 集结 → 出击 → 撤退 → 巡航，按顺序走；出击时一艘艘放船', () => {
    const c = freshCommander(),
      m = freshMothership(map)
    const h = host()
    for (let i = 0; i < 20 * 200 && c.phase !== 'assault'; i++) stepCommander(c, m, h, 0.05)
    expect(h.phases).toEqual(['cruise', 'muster', 'assault'])
    const before = m.stock
    stepCommander(c, m, h, 0.05)
    expect(h.launched).toHaveLength(1)
    for (let i = 0; i < 20 * 60 && c.queue.length; i++) stepCommander(c, m, h, 0.05)
    expect(h.launched.length).toBeGreaterThan(1)
    expect(m.stock).toBe(before - h.launched.length)
    h.kill()
    stepCommander(c, m, h, 0.05)
    expect(c.phase).toBe('retreat')
    expect(c.assault).toBe(1)
    for (let i = 0; i < 20 * 40 && c.phase === 'retreat'; i++) stepCommander(c, m, h, 0.05)
    expect(c.phase).toBe('cruise')
  })

  it('集结前母船开到目标走廊的入口；放出的船从母船出发、终点是登陆口', () => {
    const c = freshCommander(),
      m = freshMothership(map)
    const h = host()
    for (let i = 0; i < 20 * 200 && c.phase !== 'muster'; i++) stepCommander(c, m, h, 0.05)
    const corridor = map.corridors.find((k) => k.id === c.targetCorridor)!
    expect(Math.abs(ringDelta(map, m.s, corridor.ringS))).toBeLessThan(0.5)
    const route = dispatchRoute(map, m.s, corridor, 'x')
    const gate = map.gates.find((g) => g.id === corridor.gate)!
    expect(route.points.at(-1)).toEqual([gate.x, gate.z])
  })

  it('选目标：火力最弱的开放登陆口；第一幕不打第二幕才开放的口', () => {
    const c = freshCommander()
    const score = (gid: string) => (k: { gate: string }) => (k.gate === gid ? 0 : 100)
    expect(pickTarget(map, c, 0, score('bridge'))!.gate).toBe('bridge')
    expect(pickTarget(map, c, 0, score('beach'))!.gate).toBe('beach')
    // 要塞城门第二幕才开放：第一幕就算它最弱也不打。
    expect(pickTarget(map, c, 0, score('fortGate'))!.gate).not.toBe('fortGate')
  })

  it('新一幕刚开放的登陆口，第一次进攻不打它', () => {
    const c = { ...freshCommander(), act: 2 as const, assault: 0 }
    const weakFort = (k: { gate: string }) => (k.gate === 'fortGate' ? 0 : 100)
    expect(pickTarget(map, c, 0, weakFort)!.gate).not.toBe('fortGate')
    expect(pickTarget(map, { ...c, assault: 1 }, 0, weakFort)!.gate).toBe('fortGate')
  })

  it('编队只用本幕的船、不超预算；高潮预算翻倍、分两路', () => {
    for (const act of [1, 2, 3] as const) {
      const c = { ...freshCommander(), act }
      const budget = assaultBudget(c)
      const squad = composeSquad(c, budget, 99)
      expect(squad.length).toBeGreaterThan(0)
      for (const k of squad) expect(ACTS[act].enemies).toContain(k)
      expect(squad.reduce((s, k) => s + ENEMIES[k].threat, 0)).toBeLessThanOrEqual(budget)
      const climax = { ...c, assault: ACTS[act].assaults }
      expect(assaultBudget(climax)).toBeGreaterThan(budget * 1.5)
    }
    // 高潮：母船满载、两路走廊。
    const c = { ...freshCommander(), assault: ACTS[1].assaults, timer: 0 }
    const m = freshMothership(map)
    const h = host()
    for (let i = 0; i < 20 * 300 && c.phase !== 'assault'; i++) stepCommander(c, m, h, 0.05)
    expect(m.stockMax).toBe(COMMANDER.climaxStockMax)
    expect(c.secondCorridor).not.toBeNull()
    expect(new Set(c.queue.map((q) => q.corridor)).size).toBe(2)
  })

  it('紧张度：守得干净就升，被登陆就降', () => {
    const run = (landings: number) => {
      const c = freshCommander(),
        m = freshMothership(map)
      const h = host()
      for (let i = 0; i < 20 * 300 && c.phase !== 'assault'; i++) stepCommander(c, m, h, 0.05)
      for (let i = 0; i < 20 * 60 && c.queue.length; i++) stepCommander(c, m, h, 0.05)
      c.landings = landings
      h.kill()
      stepCommander(c, m, h, 0.05)
      return c.tension
    }
    expect(run(0)).toBeGreaterThan(COMMANDER.tension)
    expect(run(2)).toBeLessThan(COMMANDER.tension)
  })
})
