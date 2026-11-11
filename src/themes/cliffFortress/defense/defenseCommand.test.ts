import { describe, expect, it, vi } from 'vitest'

import { ACTS, CHAINS, ENEMIES, TIERS, type EnemyKind } from './defenseData'
import { PADS } from './defensePads'
import { DefenseSim, type Enemy } from './defenseSim'
import { place } from './defenseTestKit'
import { cellsNear } from './defenseTestPads'
import { composeTacticSquad, freshCommander } from './pirateCommander'
import { buildRoute, type Route } from './routes'

/** 1.18.3 R6b：指挥链（号角台 → 指挥所 → 作战中心）；第三幕的装甲登陆艇与火箭艇。 */

vi.setConfig({ testTimeout: 60_000 })

type Spawner = {
  spawn(kind: EnemyKind, route: Route, opts: { wait: number; prong: number; role: 'assault' }): boolean
}
function launch(sim: DefenseSim, kind: EnemyKind, from: readonly [number, number], to: readonly [number, number]): Enemy {
  const route = buildRoute(`t-${kind}-${sim.state.enemies.length}`, [from, to])
  expect((sim as unknown as Spawner).spawn(kind, route, { wait: 0, prong: 0, role: 'assault' })).toBe(true)
  return sim.state.enemies.at(-1)!
}
const setup = (act: 1 | 2 | 3) => {
  const sim = new DefenseSim(PADS)
  sim.state.commander.act = act
  return { sim, cells: cellsNear(20, 30, 8) }
}
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)

describe('指挥链', () => {
  it('三级：号角台第一幕、指挥所第二幕、作战中心第三幕；放在「侦察指挥」标签', () => {
    expect(CHAINS.command.tiers.map((t) => [t.id, t.unlockAct])).toEqual([
      ['horn', 1],
      ['commandpost', 2],
      ['opscenter', 3],
    ])
    expect(CHAINS.command.category).toBe('command')
    for (const t of CHAINS.command.tiers) expect(t.weapon).toBeNull()
  })

  it('号角台：半径内的工事射击间隔缩短，半径外不变', () => {
    const { sim, cells } = setup(1)
    const [hornPad, ...rest] = cells
    place(sim, hornPad!.id, 'horn')
    const near = rest.find((p) => dist(p, hornPad!) <= TIERS.horn.command!.radius)!
    const far = cellsNear(hornPad!.x + 60, hornPad!.z, 1)[0]!
    place(sim, near.id, 'arrow')
    place(sim, far.id, 'arrow')
    const inside = sim.statsOf(sim.state.towers.get(near.id)!)
    const outside = sim.statsOf(sim.state.towers.get(far.id)!)
    expect(inside.interval).toBeCloseTo(TIERS.arrow.interval * (1 - TIERS.horn.command!.haste))
    expect(outside.interval).toBe(TIERS.arrow.interval)
  })

  it('指挥所的集火标记：附近工事改打冲得最靠前的敌人，伤害加成', () => {
    const { sim, cells } = setup(2)
    const [post, gun] = cells
    place(sim, post!.id, 'commandpost')
    place(sim, gun!.id, 'musket')
    // 两条船：一条刚出发（离工事更近），一条快到终点（冲得更靠前）。
    const lagging = launch(sim, 'longboat', [gun!.x + 6, gun!.z], [gun!.x + 6, gun!.z + 200])
    const leading = launch(sim, 'longboat', [gun!.x - 150, gun!.z - 8], [gun!.x + 10, gun!.z - 8])
    leading.s = leading.route.length * 0.95
    lagging.hp = leading.hp = 1e6
    sim.step(0.05)
    const shell = sim.state.shells.find((x) => x.tier === 'musket')
    expect(shell?.targetEnemy).toBe(leading.id)
    expect(shell!.damage).toBeCloseTo(TIERS.musket.damage * (1 + TIERS.commandpost.command!.mark!))
  })

  it('作战中心的齐射：进攻中每 30 秒一次，附近工事同时开火、这一发加伤害；不在进攻时不计时', () => {
    const { sim, cells } = setup(3)
    const [ops, a, b] = cells
    place(sim, ops!.id, 'opscenter')
    place(sim, a!.id, 'machinegun')
    place(sim, b!.id, 'machinegun')
    const target = launch(sim, 'lander', [a!.x + 20, a!.z], [a!.x + 21, a!.z])
    target.hp = 1e7
    target.speed = 0
    const salvos = () => sim.drainEvents().filter((e) => e.type === 'salvo')
    sim.state.commander.phase = 'prep'
    for (let t = 0; t < 40; t += 0.05) sim.step(0.05)
    expect(salvos()).toHaveLength(0)
    sim.state.commander.phase = 'assault'
    let fired = 0
    for (let t = 0; t < 31; t += 0.05) {
      sim.step(0.05)
      fired += salvos().length
    }
    expect(fired).toBe(1)
  })
})

describe('第三幕的新船', () => {
  it('装甲登陆艇进第三幕常规编队：铁甲、放 6 名登陆兵', () => {
    expect(ACTS[3].enemies).toContain('lander')
    expect(ENEMIES.lander.armorClass).toBe('plate')
    expect(ENEMIES.lander.marines).toBe(6)
    expect(ACTS[2].enemies).not.toContain('lander')
  })

  it('第三幕的炮击压制用火箭艇代替臼炮船；第二幕不变', () => {
    const c = { ...freshCommander(), act: 3 as const, assault: 1 }
    const squad = composeTacticSquad(c, 60, 14, ['feint', 'bombard'])
    expect(squad).toContain('rocketboat')
    expect(squad).not.toContain('bombketch')
    const act2 = composeTacticSquad({ ...c, act: 2 }, 40, 12, ['feint', 'bombard'])
    expect(act2).toContain('bombketch')
    expect(ENEMIES.rocketboat.standoff).toBeTruthy()
  })
})
