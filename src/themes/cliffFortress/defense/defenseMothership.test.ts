import { describe, expect, it } from 'vitest'
import { ACTS, DECISIVE, ECONOMY, ESCORT, MOTHERSHIP, TIERS, type ActId } from './defenseData'
import { PADS } from './defensePads'
import { DefenseSim } from './defenseSim'
import { place, playCampaign } from './defenseTestKit'
import { cellsNear } from './defenseTestPads'
import {
  damageEscort,
  damageMothership,
  decisiveBerths,
  freshCommander,
  freshMothership,
  liveEscorts,
  mothershipPosition,
  sailFactor,
  stepCommander,
  type CommanderHost,
} from './pirateCommander'
import { seaMap } from './map/seaMap'

/**
 * 1.18.3 R4 · 母船实体化：母船三条伤损线、护卫舰可击沉、反舰导弹骚扰、第三幕决战、舷炮能打垮工事。
 */

const DT = 0.05
const run = (sim: DefenseSim, seconds: number, stop?: () => boolean) => {
  for (let t = 0; t < seconds; t += DT) {
    sim.step(DT)
    if (stop?.()) return
  }
}

/** 直接把局面放到「第三幕总攻刚打完」：下一步就进决战。 */
function atClimaxEnd(sim: DefenseSim): void {
  sim.debugJump(3, ACTS[3].assaults)
  const c = sim.state.commander
  c.phase = 'assault'
  c.prongs = []
  sim.state.enemies = []
}

describe('母船三条伤损线（R4.1）', () => {
  it('船体按巨构倍率掉，决战前保底 60%；火烧帆、帆破了开得慢；爆破炸甲板上的小船', () => {
    const m = freshMothership(seaMap(), 3)
    damageMothership(m, 1e6, 'ap', false)
    expect(m.hp).toBeCloseTo(MOTHERSHIP.hull * MOTHERSHIP.floor)
    expect(damageMothership(m, 1e6, 'ap', true).sunk).toBe(true)
    expect(m.hp).toBe(0)

    const f = freshMothership(seaMap(), 3)
    expect(sailFactor(f)).toBe(1)
    damageMothership(f, MOTHERSHIP.sails / 2, 'fire', false)
    expect(f.sails).toBeCloseTo(0.5)
    damageMothership(f, MOTHERSHIP.sails, 'fire', false)
    expect(f.sails).toBe(0)
    expect(sailFactor(f)).toBeCloseTo(MOTHERSHIP.sailSlow)

    const b = freshMothership(seaMap(), 3)
    const stock = b.stock
    const r = damageMothership(b, MOTHERSHIP.deckPerBoat * 2.5, 'blast', false)
    expect(r.boats).toBe(2)
    expect(b.stock).toBe(stock - 2)
    // 穿刺几乎打不动巨构（×0.1），也不烧帆、不炸甲板。
    const p = freshMothership(seaMap(), 3)
    damageMothership(p, 100, 'pierce', false)
    expect(p.hp).toBeCloseTo(MOTHERSHIP.hull - 10)
    expect(p.sails).toBe(1)
  })

  it('存档：母船伤损、被击沉的护卫舰、决战中都进检查点（可选字段）；旧存档没有这些照样读', () => {
    const sim = new DefenseSim(PADS)
    sim.debugJump(2, 1)
    const m = sim.state.mothership
    m.hp = MOTHERSHIP.hull * 0.7
    m.sails = 0.4
    damageEscort(m.escorts[0]!, 1e6, 'ap')
    const save = sim.save()
    expect(save.mothership).toEqual({ hp: MOTHERSHIP.hull * 0.7, sails: 0.4 })
    expect(save.escortsSunk).toBe(1)
    const back = new DefenseSim(PADS)
    expect(back.restore(JSON.parse(JSON.stringify(save)))).toBe(true)
    expect(back.state.mothership.hp).toBeCloseTo(MOTHERSHIP.hull * 0.7)
    expect(back.state.mothership.sails).toBeCloseTo(0.4)
    expect(liveEscorts(back.state.mothership)).toHaveLength(m.escorts.length - 1)
    const old: Record<string, unknown> = JSON.parse(JSON.stringify(save))
    delete old.mothership
    delete old.escortsSunk
    expect(back.restore(old)).toBe(true)
    expect(back.state.mothership.hp).toBe(MOTHERSHIP.hull)
    expect(liveEscorts(back.state.mothership)).toHaveLength(m.escorts.length)
  })
})

describe('护卫舰（R4.2）', () => {
  it('巨构护甲、可击沉；被击沉后本幕少一路，下一幕补回', () => {
    const map = seaMap()
    const m = freshMothership(map, 2)
    const e = m.escorts[0]!
    expect(e.hp).toBe(ESCORT.hp[2])
    expect(damageEscort(e, 100, 'pierce')).toBe(false)
    expect(e.hp).toBeCloseTo(ESCORT.hp[2] - 10)
    expect(damageEscort(e, 1e6, 'ap')).toBe(true)
    expect(liveEscorts(m)).toHaveLength(m.escorts.length - 1)

    // 第二幕第三次进攻本来分两路：护卫舰全被击沉就只剩母船一路。
    const c = { ...freshCommander(), act: 2 as ActId, assault: 2 }
    expect(ACTS[2].prongs[2]).toBe(2)
    for (const x of m.escorts) damageEscort(x, 1e6, 'ap')
    const host: CommanderHost = {
      map,
      defenseScore: () => 0,
      enemiesAlive: () => 0,
      dispatch: () => true,
      release: () => {},
      onPhase: () => {},
      onAssaultCleared: () => false,
    }
    c.timer = 0
    stepCommander(c, m, host, DT)
    expect(c.prongs).toHaveLength(1)
    expect(c.prongs[0]!.source).toBe(-1)

    // 过幕：被击沉的补回来，再多一艘。
    const sim = new DefenseSim(PADS)
    sim.debugJump(2, ACTS[2].assaults)
    for (const x of sim.state.mothership.escorts) damageEscort(x, 1e6, 'ap')
    sim.state.commander.phase = 'assault'
    sim.state.commander.prongs = []
    sim.state.enemies = []
    sim.step(DT)
    expect(sim.state.commander.act).toBe(3)
    expect(liveEscorts(sim.state.mothership).length).toBe(ACTS[3].prongs.reduce((a, b) => Math.max(a, b)) - 1)
  })

  it('重击链打得到停在环线上的护卫舰，打沉有赏金和沉船事件', () => {
    const sim = new DefenseSim(PADS)
    sim.debugJump(2, 0)
    const e = sim.state.mothership.escorts[0]!
    // 沿环线找一处离岸上可建格最近的地方，把护卫舰停过去（环线大多离岸很远，岸炮够不着）。
    let best = { s: 0, d: Infinity, id: '' }
    for (let s = 0; s < sim.map.ring.length; s += 4) {
      const p = sim.map.ringPoint(s)
      const [cell] = cellsNear(p.x, p.z, 1, PADS)
      const d = cell ? Math.hypot(cell.x - p.x, cell.z - p.z) : Infinity
      if (d < best.d) best = { s, d, id: cell!.id }
    }
    expect(best.d).toBeLessThan(TIERS.coastal.range + ESCORT.radius)
    e.s = best.s
    place(sim, best.id, 'coastal')
    e.mode = 'station'
    e.hp = 30
    const coins = sim.state.coins
    run(sim, 8, () => e.sunk)
    expect(e.sunk).toBe(true)
    expect(sim.state.coins).toBeGreaterThan(coins)
    expect(sim.drainEvents().some((x) => x.type === 'shipSunk' && !x.mother)).toBe(true)
  })
})

describe('反舰导弹骚扰（R4.3）', () => {
  it('母船进了 120 米就挨导弹：削甲板小船、掉少量船体（决战前保底 60%），母船张满帆躲开', () => {
    const sim = new DefenseSim(PADS)
    sim.debugJump(3, 0)
    const m = sim.state.mothership
    const at = mothershipPosition(sim.map, m)
    const [cell] = cellsNear(at.x, at.z, 1, PADS)
    const d = Math.hypot(cell!.x - at.x, cell!.z - at.z)
    expect(d).toBeLessThan(TIERS.asm.harass!.range)
    place(sim, cell!.id, 'asm')
    m.hp = MOTHERSHIP.hull * MOTHERSHIP.floor + 5
    run(sim, TIERS.asm.harass!.interval, () => m.evade > 0)
    expect(m.evade).toBeGreaterThan(0)
    const hit = sim.drainEvents().find((x) => x.type === 'harass')
    expect(hit).toMatchObject({ type: 'harass', boats: TIERS.asm.harass!.boats })
    expect(m.hp).toBeCloseTo(MOTHERSHIP.hull * MOTHERSHIP.floor)
  })
})

describe('第三幕决战（R4.4）', () => {
  it('第三幕总攻打退不直接通关，而是进决战；决战存一次档，读回来还在决战', () => {
    const sim = new DefenseSim(PADS)
    atClimaxEnd(sim)
    sim.step(DT)
    expect(sim.state.phase).toBe('play')
    expect(sim.state.commander.phase).toBe('decisive')
    const save = sim.save()
    expect(save.decisive).toBe(true)
    const back = new DefenseSim(PADS)
    expect(back.restore(JSON.parse(JSON.stringify(save)))).toBe(true)
    expect(back.state.commander.phase).toBe('decisive')
    expect(back.state.mothership.decisive).not.toBeNull()
  })

  it('泊位都在水够深的地方；母船开进泊位停下，放一波登陆船，再退出来换另一个登陆口', () => {
    const map = seaMap()
    const berths = decisiveBerths(map)
    expect(new Set(berths.map((b) => b.gate)).size).toBe(map.gates.length)
    for (const b of berths) expect(b.d).toBeGreaterThanOrEqual(DECISIVE.minDepth)

    const sim = new DefenseSim(PADS)
    sim.debugInvincible = true
    atClimaxEnd(sim)
    const m = sim.state.mothership
    const gates: string[] = []
    let launched = 0
    for (let t = 0; t < 400 && gates.length < 2; t += DT) {
      sim.step(DT)
      for (const e of sim.drainEvents()) if (e.type === 'launch' && e.role === 'assault') launched++
      const d = m.decisive!
      if (d.stage === 'hold' && gates.at(-1) !== berths[d.index]!.gate) gates.push(berths[d.index]!.gate)
    }
    expect(gates).toHaveLength(2)
    expect(gates[0]).not.toBe(gates[1])
    expect(launched).toBeGreaterThan(0)
    expect(m.decisive!.waves).toBeGreaterThanOrEqual(1)
  })

  it('决战里船体打到零才通关；决战之外打不沉', () => {
    const sim = new DefenseSim(PADS)
    atClimaxEnd(sim)
    sim.step(DT)
    const hit = (sim as unknown as { hitMothership(d: number, t: string): void }).hitMothership.bind(sim)
    hit(MOTHERSHIP.hull * 0.5, 'ap')
    expect(sim.state.phase).toBe('play')
    hit(1e6, 'ap')
    expect(sim.state.phase).toBe('victory')
    expect(sim.state.mothership.hp).toBe(0)

    const early = new DefenseSim(PADS)
    early.debugJump(3, 0)
    ;(early as unknown as { hitMothership(d: number, t: string): void }).hitMothership(1e6, 'ap')
    expect(early.state.phase).toBe('play')
    expect(early.state.mothership.hp).toBeCloseTo(MOTHERSHIP.hull * MOTHERSHIP.floor)
  })

  it('一定有结局：各种打法整局都在 90 分钟内分出胜负', () => {
    for (const strategy of ['smart', 'gunsOnly', 'noAir', 'oneChain', 'heavyOnly'] as const) {
      const { sim } = playCampaign(strategy, 5400)
      expect(sim.state.phase, strategy).not.toBe('play')
    }
  }, 120_000)
})

describe('舷炮与回血（R4.5）', () => {
  it('进攻打退后受损工事只回 10%', () => {
    const sim = new DefenseSim(PADS)
    sim.debugJump(1, 0)
    place(sim, PADS[0]!.id, 'arrow')
    const t = sim.state.towers.get(PADS[0]!.id)!
    t.hp = 10
    sim.state.commander.phase = 'assault'
    sim.state.commander.prongs = []
    sim.state.enemies = []
    sim.step(DT)
    expect(t.hp).toBeCloseTo(10 + TIERS.arrow.hp * ECONOMY.assaultHeal)
  })
})
