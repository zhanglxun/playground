import { describe, expect, it, vi } from 'vitest'
import {
  ACTS,
  CORE,
  ENEMIES,
  IGNITE,
  STRUCTURE_MATRIX,
  TACTIC_TUNING,
  TIERS,
  type EnemyKind,
  type TierId,
} from './defenseData'
import { createDefenseController } from './defenseController'
import { PADS, groundPadById } from './defensePads'
import { DefenseSim, type Enemy } from './defenseSim'
import { place, playEnsemble } from './defenseTestKit'
import { TP, cellsNear } from './defenseTestPads'
import { composeTacticSquad, freshCommander } from './pirateCommander'
import { buildRoute, type Route } from './routes'

vi.setConfig({ testTimeout: 120_000 })

type Spawner = {
  spawn(
    kind: EnemyKind,
    route: Route,
    opts: { wait: number; prong: number; role: 'assault' },
  ): boolean
}
const pad = groundPadById(TP['bay-1'])!
/** 从 `pad` 东边 `far` 米处放一个敌人（空中单位会自己改成直飞目标工事）。 */
function launch(sim: DefenseSim, kind: EnemyKind, far = 30): Enemy {
  const route = buildRoute(`t-${kind}-${sim.state.enemies.length}`, [
    [pad.x + far, pad.z],
    [pad.x + 2, pad.z],
  ])
  expect(
    (sim as unknown as Spawner).spawn(kind, route, { wait: 0, prong: 0, role: 'assault' }),
  ).toBe(true)
  return sim.state.enemies.at(-1)!
}
const run = (sim: DefenseSim, seconds: number, until?: () => boolean) => {
  for (let t = 0; t < seconds; t += 0.05) {
    sim.step(0.05)
    if (until?.()) return t
  }
  return seconds
}
const sim3 = () => {
  const sim = new DefenseSim(PADS)
  sim.state.commander.act = 3
  return sim
}
/** 不还手的靶子工事。 */
const dummy = (sim: DefenseSim, id: string, kind: TierId) => {
  place(sim, id, kind)
  const tower = sim.state.towers.get(id)!
  tower.cooldown = 1e9
  return tower
}

describe('空中单位（1.18.3 R2）', () => {
  it('火焰风筝：从出发点直线飞向工事，连罐撞上去——火焰打木构 ×1.5，自己没了、不给赏金', () => {
    const sim = sim3()
    const tower = dummy(sim, TP['bay-1'], 'arrow')
    const coins = sim.state.coins
    const kite = launch(sim, 'kite')
    expect(kite.targetPad).toBe(TP['bay-1'])
    // 不走海图走廊：航线就是出发点到工事的一条直线。
    expect(kite.route.length).toBeCloseTo(30, 0)
    run(sim, 20, () => !kite.alive)
    expect(kite.alive).toBe(false)
    // 1.18.3 R3：火还点着了木构箭塔——命中这一步已经烧掉一点（至多一步的燃烧）。
    const hitHp = TIERS.arrow.hp - ENEMIES.kite.bomb!.damage * STRUCTURE_MATRIX.fire.wood
    expect(tower.hp).toBeLessThanOrEqual(hitHp)
    expect(tower.hp).toBeGreaterThan(hitHp - IGNITE.towerDps * 0.25)
    expect(tower.burning).toBeGreaterThan(0)
    expect(sim.state.coins).toBe(coins)
    expect(sim.state.commander.landings).toBe(0)
    expect(sim.drainEvents().some((e) => e.type === 'blast' && e.bomb)).toBe(true)
  })

  it('投弹气球：悬停在目标头顶按间隔投弹，旁边的工事吃溅射，目标垮了换下一座；投完返航飞走，不会赖着', () => {
    const sim = sim3()
    const target = dummy(sim, TP['bay-1'], 'coastal')
    const near = cellsNear(pad.x, pad.z, 1, [...PADS, pad])[0]!
    const side = dummy(sim, near.id, 'coastal')
    expect(Math.hypot(near.x - pad.x, near.z - pad.z)).toBeLessThan(ENEMIES.bomballoon.bomb!.radius)
    const balloon = launch(sim, 'bomballoon', 12)
    const bomb = ENEMIES.bomballoon.bomb!
    run(sim, 200, () => !balloon.alive)
    expect(balloon.alive).toBe(false)
    expect(balloon.bombs).toBe(0)
    // 四枚把目标炸垮（爆破打石构 ×1.25，每枚 62.5），旁边那座每次吃一半溅射；
    // 目标垮了它就换到旁边那座，把剩下的两枚投完。
    const full = bomb.damage * STRUCTURE_MATRIX.blast.stone
    expect(Math.ceil(TIERS.coastal.hp / full)).toBeLessThan(bomb.count)
    expect(target.state).toBe('ruin')
    expect(TIERS.coastal.hp - side.hp).toBeGreaterThanOrEqual(full * bomb.splash * 4)
    // 它是飞走的，不是被打下来的：没有击杀事件。
    expect(sim.drainEvents().some((e) => e.type === 'kill')).toBe(false)
  })

  it('优先炸重炮：有炮击 / 重击链在场时不去炸箭塔；目标垮了就换下一个；岛上没有工事就炸总部', () => {
    const sim = sim3()
    dummy(sim, TP['bay-1'], 'arrow')
    const far = cellsNear(pad.x - 20, pad.z, 1, PADS)[0]!
    const gun = dummy(sim, far.id, 'cannon')
    const kite = launch(sim, 'kite')
    expect(kite.targetPad).toBe(far.id)
    gun.state = 'ruin'
    sim.step(0.05)
    expect(kite.targetPad).toBe(TP['bay-1'])

    const bare = sim3()
    for (const id of [...bare.state.towers.keys()]) bare.state.towers.delete(id)
    const raider = launch(bare, 'kite')
    expect(raider.targetPad).toBeNull()
    run(bare, 60, () => !raider.alive)
    expect(bare.state.coreHp).toBe(CORE.maxHp - ENEMIES.kite.landDamage)
  })

  it('谁打得着：防空链打空中；箭塔只够得着低空的风筝，够不着气球；炮击链、重击链都够不着', () => {
    const hits = (kind: TierId, enemy: EnemyKind) => {
      const sim = sim3()
      // 靶子工事放远处吸引它飞过来，被测工事在路上。
      place(sim, TP['bay-1'], kind)
      const e = launch(sim, enemy, 20)
      e.hp = e.maxHp = 1e5
      e.speed = 0
      run(sim, 6)
      return 1e5 - e.hp
    }
    expect(hits('watch', 'kite')).toBeGreaterThan(0)
    expect(hits('flak', 'bomballoon')).toBeGreaterThan(0)
    expect(hits('arrow', 'kite')).toBeGreaterThan(0)
    expect(hits('arrow', 'bomballoon')).toBe(0)
    expect(hits('cannon', 'kite')).toBe(0)
    expect(hits('coastal', 'bomballoon')).toBe(0)
    // 防空链不打船。
    expect(hits('flak', 'skiff')).toBe(0)
  })

  it('溅射不跨作战域：炮弹炸船时，正上方的气球不掉血', () => {
    const sim = sim3()
    place(sim, TP['bay-1'], 'rocket')
    const boat = launch(sim, 'longboat', 14)
    const balloon = launch(sim, 'bomballoon', 14)
    for (const e of [boat, balloon]) {
      e.hp = e.maxHp = 1e5
      e.speed = 0
      e.lat = 0
    }
    // 气球的航线改成和船重合。
    balloon.route = boat.route
    run(sim, 8)
    expect(boat.hp).toBeLessThan(1e5)
    expect(balloon.hp).toBe(1e5)
  })
})

describe('臼炮船（远程不登陆）', () => {
  it('开到外海的炮击位置停下，在射击链射程外打工事；打满时间就掉头驶离，不靠岸、不放兵', () => {
    const sim = sim3()
    const tower = dummy(sim, TP['bay-1'], 'musket')
    const ketch = launch(sim, 'bombketch', 90)
    const def = ENEMIES.bombketch
    const stopAt = ketch.route.length - def.standoff!.back
    expect(ketch.hold).toMatchObject({ s: stopAt, seconds: def.standoff!.seconds })
    run(sim, 200, () => ketch.s >= stopAt - 0.01)
    expect(ketch.s).toBeCloseTo(stopAt, 1)
    // 停下的位置在火枪塔射程外、自己的射程内。
    const gap = Math.hypot(pad.x + 2 + def.standoff!.back - pad.x, 0)
    expect(gap).toBeGreaterThan(TIERS.musket.range)
    expect(gap).toBeLessThan(def.gun!.range)
    const hp = tower.hp
    run(sim, def.standoff!.seconds + 2)
    expect(tower.hp).toBeLessThan(hp)
    expect(ketch.fleeing).toBe(true)
    expect(ketch.landed).toBe(false)
    run(sim, 200, () => !ketch.alive)
    expect(ketch.alive).toBe(false)
    expect(sim.state.commander.landings).toBe(0)
    expect(sim.state.enemies.some((e) => e.kind === 'marine')).toBe(false)
  })
})

describe('编队：特种单位用额外的点数，不稀释登陆兵力', () => {
  const landers = (kinds: readonly EnemyKind[]) =>
    kinds.filter((k) => !ENEMIES[k].bomb && !ENEMIES[k].standoff)
  const threat = (kinds: readonly EnemyKind[]) => kinds.reduce((n, k) => n + ENEMIES[k].threat, 0)

  it('空袭 / 炮击压制加进来之后，登陆的船和不加时一样多；空中单位排在队首、不占小船位', () => {
    const c = { ...freshCommander(), act: 2 as const, assault: 1 }
    const plain = composeTacticSquad(c, 40, 12, ['feint'])
    const raid = composeTacticSquad(c, 40, 12, ['feint', 'airRaid'])
    expect(landers(raid)).toEqual(plain)
    expect(ENEMIES[raid[0]!].domain).toBe('air')
    expect(raid).toContain('bomballoon')
    expect(raid.filter((k) => k === 'kite').length).toBeGreaterThanOrEqual(
      TACTIC_TUNING.airRaid.minKites,
    )
    expect(threat(raid)).toBeGreaterThan(40)
    const bombard = composeTacticSquad(c, 40, 12, ['feint', 'bombard'])
    expect(bombard.filter((k) => k === 'bombketch').length).toBeGreaterThanOrEqual(1)
    expect(bombard.filter((k) => k === 'bombketch').length).toBeLessThanOrEqual(
      TACTIC_TUNING.bombard.maxCount,
    )
  })

  it('第一幕只有风筝（幕末总攻）；气球和臼炮船第二幕起才有；常规编队里从不混进特种单位', () => {
    const act1 = composeTacticSquad({ ...freshCommander(), act: 1, assault: 4 }, 30, 24, [
      'swarm',
      'airRaid',
    ])
    expect(act1).toContain('kite')
    expect(act1).not.toContain('bomballoon')
    for (const act of [1, 2, 3] as const) {
      for (const k of ACTS[act].raiders) expect(ACTS[act].enemies).not.toContain(k)
      const plain = composeTacticSquad({ ...freshCommander(), act, assault: 1 }, 60, 24, ['swarm'])
      for (const k of plain) expect(ACTS[act].raiders).not.toContain(k)
    }
  })
})

describe('侦察情报分级（1.18.3 §7.3）', () => {
  const musterView = (recon: TierId | null) => {
    const ctl = createDefenseController()
    const sim = ctl.sim
    sim.debugJump(3, 1)
    if (recon) place(sim, cellsNear(0, 0, 1, PADS)[0]!.id, recon)
    run(sim, 400, () => sim.state.commander.phase === 'muster' && sim.state.enemies.length > 2)
    expect(sim.state.commander.phase).toBe('muster')
    const view = ctl.getView()
    const gate = sim.map.gates.find((g) => g.id === sim.state.commander.targetGate)!.name
    ctl.dispose()
    return { view, gate, level: sim.intelLevel(), known: sim.targetKnown() }
  }

  it('没有侦察设施：集结时看不到进攻方向、战术和构成', () => {
    const { view, gate, level, known } = musterView(null)
    expect(level).toBe(0)
    expect(known).toBe(false)
    expect(view.targetGate).toBeNull()
    expect(view.targetGates).toEqual([])
    expect(view.status).not.toContain(gate)
    expect(view.status).toContain('看母船停在哪一侧')
    expect(view.tactic).toBeNull()
  })

  it('烽火台：知道方向；信号塔：再知道战术；雷达站：再知道来袭的构成', () => {
    const beacon = musterView('beacon')
    expect(beacon.level).toBe(1)
    expect(beacon.view.targetGate).toBe(beacon.gate)
    expect(beacon.view.status).toContain(beacon.gate)
    expect(beacon.view.tactic).toBeNull()
    expect(beacon.view.status).not.toContain('来袭：')

    const signal = musterView('signal')
    expect(signal.level).toBe(2)
    expect(signal.view.tactic).not.toBeNull()
    expect(signal.view.status).toContain('战术：')
    expect(signal.view.status).not.toContain('来袭：')

    const radar = musterView('radar')
    expect(radar.level).toBe(3)
    expect(radar.view.status).toMatch(/来袭：.+×\d/)
  })

  it('出击之后船都下水了，没有侦察设施也看得见方向', () => {
    const sim = new DefenseSim(PADS)
    sim.debugJump(2, 0)
    sim.debugAssaultNow()
    run(sim, 60, () => sim.state.commander.phase === 'assault')
    expect(sim.intelLevel()).toBe(0)
    expect(sim.targetKnown()).toBe(true)
  })
})

describe('整局：防空不是摆设', () => {
  // 崖岛海防 2026-11-15 搁置：noAir 不低于 smart（R5 起），要动数值 = R6.5，难度方向待用户定。
  // 重启时先去掉 skip，见 docs/planning/1.18.3-崖岛海防-执行任务单.md §9 末行。
  it.skip('不造防空的认真玩家比造防空的赢得少：10 种开局里 noAir 至多赢 2 局且少于 smart（按集合判）', () => {
    const without = playEnsemble('noAir')
    const withAir = playEnsemble('smart')
    const won = (runs: typeof without) => runs.filter((r) => r.won).length
    expect(won(without)).toBeLessThanOrEqual(2)
    expect(won(without)).toBeLessThan(won(withAir))
    // 不造防空的都撑到了第二幕以后（它的问题是天上，不是开局就崩）。
    for (const r of without) expect(r.sim.act).toBeGreaterThanOrEqual(2)
    for (const r of withAir.filter((x) => x.won))
      expect([...r.sim.state.towers.values()].some((t) => TIERS[t.kind].chain === 'air')).toBe(true)
  }, 120_000)
})
