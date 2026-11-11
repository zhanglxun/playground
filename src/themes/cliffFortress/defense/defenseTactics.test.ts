import { cellAtDistance, cellsNear } from './defenseTestPads'
import { describe, expect, it } from 'vitest'

import {
  BROADSIDE,
  COMMANDER,
  CORE,
  ECONOMY,
  ENEMIES,
  IGNITE,
  TACTIC_TUNING,
  TIERS,
  structureMultiplier,
} from './defenseData'
import { createDefenseController } from './defenseController'
import { PADS } from './defensePads'
import { DefenseSim, type DefenseEvent, type Enemy } from './defenseSim'
import { place } from './defenseTestKit'
import { buildRoute } from './routes'

const DT = 0.05

/** 手摆一艘敌船（不走指挥官）：沿给定的两点航线，原地不动或按速度走。 */
function putBoat(sim: DefenseSim, kind: Enemy['kind'], at: readonly [number, number], speed = 0) {
  const route = buildRoute('test', [
    [at[0], at[1]],
    [at[0] + 1, at[1] + 1],
  ])
  const boat: Enemy = {
    id: 900 + sim.state.enemies.length,
    kind,
    route,
    s: 0,
    hp: 9999,
    maxHp: 9999,
    speed,
    lat: 0,
    phase: 0,
    landed: false,
    landTimer: 99,
    flash: 0,
    alive: true,
    sink: 0,
    gunCooldown: 0,
    role: 'assault',
    prong: 0,
    wait: 0,
  }
  sim.state.enemies.push(boat)
  return boat
}

/** 一直推进到条件成立（或超时），顺便收集事件。 */
function until(sim: DefenseSim, done: () => boolean, seconds = 600): DefenseEvent[] {
  const events: DefenseEvent[] = []
  for (let i = 0; i < seconds / DT && !done(); i++) {
    sim.step(DT)
    events.push(...sim.drainEvents())
  }
  return events
}

describe('火船', () => {
  const arrow = TIERS.arrow
  /** 找一对相距不到爆炸半径的炮位，再找一个远处的。 */
  const pads = (() => {
    const radius = ENEMIES.fireship.suicide!.radius
    const a = cellsNear(-12, 22, 1)[0]!
    const b = cellAtDistance(a, 4, radius * 0.6, [])
    const far = cellAtDistance(a, radius + 8, radius + 30, [a, b])
    return { a, b, far }
  })()

  it('不开火；抵达最近的工事时自爆：它吃全额伤害，半径内其余工事按比例受伤，半径外不受影响；火船自毁、没有赏金', () => {
    const sim = new DefenseSim(PADS)
    place(sim, pads.a.id, 'arrow')
    place(sim, pads.b.id, 'arrow')
    place(sim, pads.far.id, 'arrow')
    const def = ENEMIES.fireship.suicide!
    const boat = putBoat(sim, 'fireship', [pads.a.x + 2, pads.a.z + 2])
    const coins = sim.state.coins
    const events = until(sim, () => !boat.alive, 2)
    expect(boat.alive).toBe(false)
    // 火焰打木构工事 ×1.5（1.18.3 §3.4）。
    const burn = structureMultiplier('fire', arrow.material)
    expect(burn).toBe(1.5)
    // 1.18.3 R3：火还点着了木构箭塔——自爆这一步已经烧掉一点（至多一步的燃烧）。
    const near = (hp: number, hit: number) => {
      expect(hp).toBeLessThanOrEqual(hit + 1e-9)
      expect(hp).toBeGreaterThan(hit - IGNITE.towerDps * 0.25)
    }
    near(sim.state.towers.get(pads.a.id)!.hp, arrow.hp - def.damage * burn)
    near(sim.state.towers.get(pads.b.id)!.hp, arrow.hp - def.damage * def.splash * burn)
    expect(sim.state.towers.get(pads.a.id)!.burning).toBeGreaterThan(0)
    expect(sim.state.towers.get(pads.far.id)!.hp).toBe(arrow.hp)
    const blast = events.find((e) => e.type === 'blast')
    expect(blast).toMatchObject({ type: 'blast', padId: pads.a.id, radius: def.radius })
    expect(events.some((e) => e.type === 'enemyShot' || e.type === 'kill')).toBe(false)
    expect(sim.state.coins).toBe(coins)
    expect(sim.state.coreHp).toBe(CORE.maxHp)
    expect(sim.state.commander.landings).toBe(0)
  })

  it('伤够了工事变废墟；没有工事可撞时开到航线终点也会自爆，不登陆、不扣防线', () => {
    const sim = new DefenseSim(PADS)
    place(sim, pads.a.id, 'arrow')
    sim.state.towers.get(pads.a.id)!.hp = 10
    const first = putBoat(sim, 'fireship', [pads.a.x + 2, pads.a.z + 2])
    const events = until(sim, () => !first.alive, 2)
    expect(sim.state.towers.get(pads.a.id)!.state).toBe('ruin')
    expect(events.some((e) => e.type === 'towerDown')).toBe(true)
    // 废墟不再是目标：远处一艘火船沿航线开到终点自爆，什么也没撞着。
    const far = pads.far
    const lone = putBoat(sim, 'fireship', [far.x + 60, far.z + 60], 20)
    const later = until(sim, () => !lone.alive, 10)
    expect(lone.alive).toBe(false)
    expect(lone.landed).toBe(false)
    expect(later.find((e) => e.type === 'blast')).toMatchObject({ padId: null })
    expect(sim.state.coreHp).toBe(CORE.maxHp)
  })
})

describe('掩护突击', () => {
  it('炮艇先开到射程外压制位置停下，运输船等炮艇到位压制开始后再冲；压制到时间炮艇才继续', () => {
    const sim = new DefenseSim(PADS)
    sim.debugJump(2, 0)
    // 空袭、炮击压制、烟幕突击当作已经用过：这次进攻轮到掩护突击
    // （1.18.3 R3：没有侦察时烟幕突击按缺口加分，不标成用过会先轮到它）。
    sim.state.commander.actTactics = ['airRaid', 'bombard', 'smoke']
    sim.debugAssaultNow()
    const t = TACTIC_TUNING.suppress
    let time = 0
    let gunArrive = Infinity
    let transportMove = Infinity
    let gunLeave = Infinity
    let gunHeld = 0
    for (let i = 0; i < 20 * 400 && gunLeave === Infinity; i++) {
      sim.step(DT)
      time += DT
      const gun = sim.state.enemies.find((e) => e.kind === 'gunboat' && e.hold)
      const transport = sim.state.enemies.find((e) => e.kind === 'transport')
      if (!gun) continue
      if (gunArrive === Infinity && gun.s >= gun.hold!.s - 0.3) gunArrive = time
      if (transport && transportMove === Infinity && transport.s > 0.1) transportMove = time
      if (gunArrive < Infinity && gun.hold!.seconds > 0) gunHeld = time - gunArrive
      if (gunArrive < Infinity && gun.hold!.seconds === 0) gunLeave = time
      // 压制期间炮艇不得越过压制位置。
      if (gun.hold!.seconds > 0) expect(gun.s).toBeLessThanOrEqual(gun.hold!.s + 1e-6)
    }
    expect(sim.state.commander.tactics).toEqual(['suppress'])
    expect(gunArrive).toBeLessThan(Infinity)
    // 运输船在炮艇到位之后（再加上 lead 秒）才动。
    expect(transportMove).toBeGreaterThanOrEqual(gunArrive + t.lead - 0.2)
    // 炮艇压制了整整 holdSeconds 才继续。
    expect(gunHeld).toBeGreaterThanOrEqual(t.holdSeconds - 0.2)
    expect(gunLeave - gunArrive).toBeGreaterThanOrEqual(t.holdSeconds - 0.2)
  })

  it('炮艇被击沉就不会把运输船永远卡住', () => {
    const sim = new DefenseSim(PADS)
    sim.debugJump(2, 0)
    sim.debugAssaultNow()
    until(
      sim,
      () =>
        sim.state.enemies.some((e) => e.kind === 'gunboat') &&
        sim.state.commander.phase === 'assault',
    )
    for (const e of sim.state.enemies)
      if (e.kind === 'gunboat') {
        e.alive = false
        e.sink = 1
      }
    const transport = sim.state.enemies.find((e) => e.kind === 'transport')!
    until(sim, () => transport.s > 1, 60)
    expect(transport.s).toBeGreaterThan(1)
  })
})

describe('佯攻', () => {
  it('护卫舰那一路的小船先出发，母船主攻那一路晚 mainDelay 秒；HUD 状态行写清楚哪边佯攻、哪边主攻', () => {
    const ctl = createDefenseController()
    const sim = ctl.sim
    sim.debugJump(2, 2)
    // 前两种战术已经用过，这次进攻轮到佯攻。
    sim.state.commander.actTactics = ['suppress', 'fireship', 'airRaid', 'bombard']
    // 集结时就要读出战术与佯攻方向：得有信号塔以上的侦察设施（1.18.3 §7.3）。
    place(sim, cellsNear(0, 0, 1, PADS)[0]!.id, 'signal')
    sim.debugAssaultNow()
    let statusMuster = ''
    let time = 0
    const firstMove = new Map<number, number>()
    for (let i = 0; i < 20 * 300 && firstMove.size < 2; i++) {
      sim.step(DT)
      time += DT
      if (
        sim.state.commander.phase === 'muster' &&
        !statusMuster &&
        sim.state.commander.prongs.length
      )
        statusMuster = ctl.getView().status
      for (const e of sim.state.enemies)
        if (e.role === 'assault' && e.s > 0.1 && !firstMove.has(e.prong))
          firstMove.set(e.prong, time)
    }
    const c = sim.state.commander
    expect(c.tactics).toEqual(['feint'])
    expect(c.prongs).toHaveLength(2)
    expect(firstMove.get(1)!).toBeLessThan(firstMove.get(0)!)
    expect(firstMove.get(0)! - firstMove.get(1)!).toBeGreaterThanOrEqual(
      TACTIC_TUNING.feint.mainDelay - 2,
    )
    const decoyGate = sim.map.gates.find((g) => g.id === c.prongs[1]!.gate)!.name
    const mainGate = sim.map.gates.find((g) => g.id === c.prongs[0]!.gate)!.name
    const status = ctl.getView().status
    expect(statusMuster).toContain(`护卫舰在${decoyGate}佯攻，主攻在${mainGate}`)
    expect(status).toContain(`护卫舰在${decoyGate}佯攻，主攻在${mainGate}`)
    expect(ctl.getView().tactic).toBe('佯攻')
    ctl.dispose()
  })
})

describe('母船炮击', () => {
  it('第二幕集结时母船靠岸开炮：每一炮前先发预备事件；能把工事打成废墟；不碰总部耐久（1.18.3 R4.5）', () => {
    const sim = new DefenseSim(PADS)
    sim.debugJump(2, 0)
    for (const pad of PADS) place(sim, pad.id, 'arrow')
    sim.debugAssaultNow()
    let target = ''
    let readyAt = -1
    let firedAt = -1
    let time = 0
    for (let i = 0; i < 20 * 120 && !(target && sim.state.shells.every((x) => x.targetPad !== target)); i++) {
      sim.step(0.05)
      time += 0.05
      for (const e of sim.drainEvents()) {
        if (e.type === 'broadsideReady' && readyAt < 0) readyAt = time
        if (e.type === 'broadside' && !e.small && !target) {
          firedAt = time
          target = e.padId
          // 只剩 3 点耐久：舷炮这一发就把它打成废墟（R4.5 之前只能打到 1）。
          sim.state.towers.get(target)!.hp = 3
        }
      }
    }
    expect(target).not.toBe('')
    expect(readyAt).toBeGreaterThan(0)
    expect(firedAt - readyAt).toBeCloseTo(BROADSIDE.warn, 0)
    expect(sim.state.towers.get(target)!.state).toBe('ruin')
    expect(sim.state.coreHp).toBe(CORE.maxHp)
    expect(sim.state.mothership.inshore).toBeGreaterThan(BROADSIDE.advance - 1)
  })

  it('炮击量：一次进攻约十炮，打不垮一座满血的一级木构工事，两次不修就垮（设计稿 §7.4 的量级）', () => {
    const shots = Math.ceil((COMMANDER.muster + 75) / BROADSIDE.interval)
    const perAssault = BROADSIDE.damage * structureMultiplier('blast', TIERS.arrow.material) * shots
    expect(perAssault).toBeLessThan(TIERS.arrow.hp)
    // 进攻之间只回 10%（R4.5）：第二次进攻打完已经不够。
    expect(perAssault * 2).toBeGreaterThan(TIERS.arrow.hp * (1 + ECONOMY.assaultHeal))
  })

  it('第一幕母船不开炮', () => {
    const sim = new DefenseSim(PADS)
    for (const pad of PADS) place(sim, pad.id, 'arrow')
    sim.debugAssaultNow()
    const events = until(sim, () => sim.state.commander.phase === 'assault', 300)
    expect(events.some((e) => e.type === 'broadside')).toBe(false)
    for (const tower of sim.state.towers.values()) expect(tower.hp).toBe(tower.maxHp)
  })
})
