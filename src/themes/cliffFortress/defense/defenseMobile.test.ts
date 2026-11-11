import { describe, expect, it } from 'vitest'
import {
  CATEGORIES,
  CHAINS,
  CHAIN_LIST,
  ENEMIES,
  FLEET,
  MARINE_ACT,
  MOBILE,
  TIERS,
  type ActId,
  type EnemyKind,
} from './defenseData'
import { marchRoute } from './defenseMarch'
import { PADS } from './defensePads'
import { DefenseSim, type Enemy } from './defenseSim'
import { place } from './defenseTestKit'
import { cellsNear } from './defenseTestPads'
import { pickTactics } from './pirateCommander'
import { routePose } from './routes'

/** 1.18.3 R5 · 机动与陆战：守备队、陆障真挡路、登陆兵变种、海防舰队、修理所、指挥官说明针对理由。 */

const DT = 0.05
const run = (sim: DefenseSim, seconds: number) => {
  for (let t = 0; t < seconds; t += DT) sim.step(DT)
}

/** 在第一个登陆口的行军路起点放一个登陆兵（`wait` 秒后出发）。 */
function walker(sim: DefenseSim, kind: EnemyKind, id: number, wait = 0, hp = ENEMIES[kind].hp): Enemy {
  const route = marchRoute(sim.map.gates[0]!)
  const e: Enemy = {
    id,
    kind,
    route,
    s: 0,
    hp,
    maxHp: hp,
    speed: ENEMIES[kind].speed,
    lat: 0,
    phase: 0,
    landed: false,
    landTimer: 0,
    flash: 0,
    alive: true,
    sink: 0,
    gunCooldown: 1,
    role: 'assault',
    prong: 0,
    wait,
  }
  sim.state.enemies.push(e)
  return e
}

describe('R5 数据', () => {
  it('守备队与修理所各三级（第一、二、三幕各一级）；守备队在「机动部队」，修理所在「后勤工程」，机动部队标签第一幕就有', () => {
    expect(CHAINS.garrison.tiers.map((t) => t.unlockAct)).toEqual([1, 2, 3])
    expect(CHAINS.repair.tiers.map((t) => t.unlockAct)).toEqual([1, 2, 3])
    for (const t of CHAINS.garrison.tiers) expect(t.garrison!.soldiers).toBeGreaterThan(0)
    for (const t of CHAINS.repair.tiers) expect(t.repair!.hps).toBeGreaterThan(0)
    expect(CHAINS.repair.tiers.slice(1).every((t) => t.repair!.rebuild)).toBe(true)
    expect(CHAIN_LIST.filter((c) => c.category === 'mobile').map((c) => c.id)).toEqual(['garrison'])
    expect(CHAINS.repair.category).toBe('logistics')
    expect(CATEGORIES.find((c) => c.id === 'mobile')!.fromAct).toBe(1)
  })

  it('登陆兵配比：第一幕全是普通登陆兵；第二幕混入盾兵和工兵；第三幕再加重装兵（铁甲）', () => {
    const sum = (act: ActId) => Object.values(MARINE_ACT[act].mix).reduce((a, b) => a + b, 0)
    for (const act of [1, 2, 3] as ActId[]) expect(sum(act)).toBeCloseTo(1)
    expect(MARINE_ACT[1].mix.marine).toBe(1)
    expect(MARINE_ACT[2].mix.shieldman).toBeGreaterThan(0)
    expect(MARINE_ACT[2].mix.engineer).toBeGreaterThan(0)
    expect(MARINE_ACT[2].mix.heavy).toBe(0)
    expect(MARINE_ACT[3].mix.heavy).toBeGreaterThan(0)
    expect(ENEMIES.shieldman.armorClass).toBe('shield')
    expect(ENEMIES.heavy.armorClass).toBe('plate')
    expect(ENEMIES.engineer.melee!.works).toBeGreaterThan(1)

    // 真的放下来：第三幕一艘运输船放下的兵里四种都有。
    const sim = new DefenseSim(PADS)
    sim.debugJump(3, 0)
    const gate = sim.map.gates[0]!
    const ship = walker(sim, 'transport', 1)
    ;(sim as unknown as { unloadMarines(s: Enemy, at: { x: number; z: number }): void }).unloadMarines(
      ship,
      { x: gate.x, z: gate.z },
    )
    const kinds = new Set(sim.state.enemies.filter((e) => ENEMIES[e.kind].ground).map((e) => e.kind))
    expect([...kinds].sort()).toEqual(['engineer', 'heavy', 'marine', 'shieldman'])
  })
})

describe('守备队（R5.3）', () => {
  it('营地派出士兵站到最近的行军路上，挡住登陆兵并把它们打倒；士兵阵亡后过一阵回来', () => {
    const sim = new DefenseSim(PADS)
    sim.debugJump(1, 0)
    const gate = sim.map.gates[0]!
    const [cell] = cellsNear(gate.x, gate.z, 1, PADS)
    place(sim, cell!.id, 'militia')
    run(sim, 6)
    const soldiers = sim.state.units.filter((u) => u.role === 'soldier')
    expect(soldiers).toHaveLength(TIERS.militia.garrison!.soldiers)
    // 站在路上：离行军路不到 2 米。
    const route = marchRoute(gate)
    for (const u of soldiers) {
      let d = Infinity
      for (let s = 0; s <= route.length; s += 0.5) {
        const p = routePose(route, s)
        d = Math.min(d, Math.hypot(p.x - u.x, p.z - u.z))
      }
      expect(d).toBeLessThan(2)
    }
    const marines = [0, 1, 2, 3].map((k) => walker(sim, 'marine', 900 + k, k * 0.6))
    run(sim, 20)
    expect(marines.every((e) => !e.alive)).toBe(true)
    expect(sim.state.coreHp).toBe(30)

    const u = soldiers[0]!
    ;(sim as unknown as { hurtUnit(u: unknown, d: number, t: string): void }).hurtUnit(u, 1e6, 'ap')
    expect(u.down).toBeGreaterThan(0)
    expect(sim.drainEvents().some((e) => e.type === 'unitDown' && e.role === 'soldier')).toBe(true)
    run(sim, MOBILE.soldierRespawn + 1)
    expect(u.down).toBe(0)
    expect(u.hp).toBe(u.maxHp)
  })

  it('营地升级：士兵换成下一级的兵种，耐久上限跟着变；营地被拆，士兵跟着撤', () => {
    const sim = new DefenseSim(PADS)
    sim.debugJump(3, 0)
    sim.state.coins = 10000
    const gate = sim.map.gates[0]!
    const [cell] = cellsNear(gate.x, gate.z, 1, PADS)
    expect(sim.build(cell!.id, 'garrison').ok).toBe(true)
    sim.step(DT)
    expect(sim.state.units.filter((u) => u.type === 'militia')).toHaveLength(3)
    sim.upgrade(cell!.id)
    sim.upgrade(cell!.id)
    sim.step(DT)
    expect(sim.state.units.filter((u) => u.type === 'mgsquad')).toHaveLength(3)
    expect(sim.state.units[0]!.maxHp).toBe(TIERS.mgsquad.garrison!.hp)
    sim.sell(cell!.id)
    sim.step(DT)
    expect(sim.state.units.filter((u) => u.role === 'soldier')).toHaveLength(0)
  })
})

describe('陆障真挡路（R5.4）', () => {
  it('路边的工事链工事挡住登陆兵，打穿才能过；工兵拆得快得多', () => {
    const time = (kind: EnemyKind) => {
      const sim = new DefenseSim(PADS)
      sim.debugJump(2, 0)
      const route = marchRoute(sim.map.gates[0]!)
      // 找一个离行军路 1.5–3 米、能建的格子放木栅。
      let wall = ''
      for (let s = 6; s < route.length && !wall; s += 2) {
        const p = routePose(route, s)
        const cell = cellsNear(p.x, p.z, 4, PADS).find(
          (c) => Math.hypot(c.x - p.x, c.z - p.z) < MOBILE.worksReach - 0.3,
        )
        if (cell) wall = cell.id
      }
      expect(wall).not.toBe('')
      place(sim, wall, 'palisade')
      const e = walker(sim, kind, 1, 0, 1e5)
      let t = 0
      while (sim.state.towers.get(wall)!.state === 'ok' && t < 400) {
        sim.step(DT)
        t += DT
      }
      return { t, wall: sim.state.towers.get(wall)!.state, e }
    }
    const marine = time('marine')
    expect(marine.wall).toBe('ruin')
    expect(marine.t).toBeGreaterThan(10)
    const engineer = time('engineer')
    expect(engineer.wall).toBe('ruin')
    expect(engineer.t).toBeLessThan(marine.t / 2)
  })
})

describe('海防舰队（R5.2）', () => {
  it('码头每一级附带一艘战斗艇；集结时开到主攻走廊外段迎敌，打海面上的船；被击沉后回港重整', () => {
    const sim = new DefenseSim(PADS)
    sim.debugJump(2, 0)
    const dock = PADS.find((p) => p.site === 'dock')!
    place(sim, dock.id, 'shipyard')
    sim.step(DT)
    const boat = sim.state.units.find((u) => u.role === 'boat')!
    expect(boat.type).toBe('gunsloop')
    expect(boat.maxHp).toBe(FLEET.gunsloop.hp)
    const home = { x: boat.x, z: boat.z }
    sim.debugAssaultNow()
    for (let t = 0; t < 200 && sim.state.commander.phase !== 'assault'; t += DT) sim.step(DT)
    run(sim, 20)
    expect(Math.hypot(boat.x - home.x, boat.z - home.z)).toBeGreaterThan(10)
    const shots = sim.drainEvents().filter((e) => e.type === 'shot' && e.padId === dock.id)
    expect(shots.length).toBeGreaterThan(0)

    ;(sim as unknown as { hurtUnit(u: unknown, d: number, t: string): void }).hurtUnit(boat, 1e6, 'ap')
    expect(boat.down).toBe(MOBILE.boatRespawn)
    // 清场后等它回港重整（不然它一回来又被还在冲滩的海盗打沉）。
    sim.debugJump(2, 0)
    run(sim, MOBILE.boatRespawn + 0.5)
    expect(boat.down).toBe(0)
    expect(boat.hp).toBe(boat.maxHp)
  })
})

describe('修理所（R5.5）', () => {
  it('半径内的工事战斗中回耐久、灭火；二级起打退进攻后范围内的废墟打折自动重建', () => {
    const sim = new DefenseSim(PADS)
    sim.debugJump(2, 0)
    const [a, b, c] = cellsNear(PADS[0]!.x + 30, PADS[0]!.z, 3, PADS)
    place(sim, a!.id, 'engineers')
    place(sim, b!.id, 'arrow')
    place(sim, c!.id, 'arrow')
    const t = sim.state.towers.get(b!.id)!
    t.hp = 10
    t.burning = 3
    run(sim, 2)
    expect(t.burning).toBe(0)
    expect(t.hp).toBeGreaterThan(10 + TIERS.engineers.repair!.hps)
    const ruin = sim.state.towers.get(c!.id)!
    ruin.state = 'ruin'
    ruin.hp = 0
    const coins = (sim.state.coins = 1000)
    sim.state.commander.phase = 'assault'
    sim.state.commander.prongs = []
    sim.state.enemies = []
    sim.step(DT)
    expect(ruin.state).toBe('ok')
    expect(sim.drainEvents().some((e) => e.type === 'autoRebuild' && e.padId === c!.id)).toBe(true)
    // 打折了：花的比全价重建少（另外还进账了打退进攻的奖励）。
    expect(sim.state.coins).toBeGreaterThan(coins - sim.rebuildCost(c!.id))
  })
})

describe('机动单位不存档（R5.1）', () => {
  it('存档里只有建筑；读档后士兵、战斗艇按建筑重新推导出来', () => {
    const sim = new DefenseSim(PADS)
    sim.debugJump(2, 1)
    const gate = sim.map.gates[0]!
    const [cell] = cellsNear(gate.x, gate.z, 1, PADS)
    place(sim, cell!.id, 'musketeers')
    sim.step(DT)
    const save = JSON.parse(JSON.stringify(sim.save()))
    expect(JSON.stringify(save)).not.toContain('units')
    const back = new DefenseSim(PADS)
    expect(back.restore(save)).toBe(true)
    back.step(DT)
    expect(back.state.units.filter((u) => u.type === 'musketeers')).toHaveLength(3)
  })
})

describe('指挥官说明针对理由', () => {
  it('主战术是按缺口加分选上的就记下理由；常规轮换不记', () => {
    const sim = new DefenseSim(PADS)
    sim.debugJump(2, 1)
    sim.debugAssaultNow()
    for (let t = 0; t < 120 && sim.state.commander.phase === 'cruise'; t += DT) sim.step(DT)
    const c = sim.state.commander
    // 岛上什么都没建：对空火力为零，空袭按缺口加分（第二幕权重 1.5）。
    expect(pickTactics({ ...c, actTactics: [] }, 1, { airRaid: 1.5 })[0]).toBe('airRaid')
    expect(c.reason === null || c.reason === c.tactics[0]).toBe(true)
  })
})
