import { describe, expect, it } from 'vitest'
import {
  ACTS,
  ARROW,
  ENEMIES,
  LIMITS,
  TOWERS,
  eraOf,
  towerStats,
  type ActId,
  type TowerKind,
} from './defenseData'
import { PADS } from './defensePads'
import { DefenseSim, type Enemy } from './defenseSim'
import { buildRoute } from './routes'

/** 停在 bay-1 射程内、不动的靶船。 */
function stationary(kind: Enemy['kind'], id = 990): Enemy {
  const pad = PADS.find((p) => p.id === 'bay-1')!
  return {
    id,
    kind,
    route: buildRoute(`still-${id}`, [
      [pad.x + 14, pad.z],
      [pad.x + 15, pad.z],
    ]),
    s: 0,
    hp: 1e5,
    maxHp: 1e5,
    speed: 0,
    lat: 0,
    phase: 0,
    landed: false,
    landTimer: 100,
    flash: 0,
    alive: true,
    sink: 0,
    gunCooldown: 0,
    role: 'assault',
    prong: 0,
    wait: 0,
  }
}

describe('分时代战斗与成长', () => {
  it('第一幕只有弓弩：建造指令与每幕出的船都不能绕过时代门槛', () => {
    const sim = new DefenseSim(PADS)
    for (const act of [1, 2, 3] as ActId[]) {
      sim.state.commander.act = act
      for (const kind of ACTS[act].enemies) {
        expect(ENEMIES[kind].unlockAct).toBeLessThanOrEqual(act)
        if (act === 1) expect(['arrow', 'bolt']).toContain(ENEMIES[kind].weapon)
      }
      for (const kind of Object.keys(TOWERS) as TowerKind[]) {
        sim.state.coins = 1000
        sim.sell('bay-1')
        expect(sim.build('bay-1', kind).ok).toBe(TOWERS[kind].unlockAct <= act)
      }
    }
    expect([eraOf(1), eraOf(2), eraOf(3)]).toEqual(['古代海防', '火药海战', '近现代海战'])
  })

  it('升级最多三级、按累计投入退款，毁坏重建保留等级，修理不白送', () => {
    const sim = new DefenseSim(PADS)
    sim.state.coins = 1000
    sim.build('bay-1')
    const t = sim.state.towers.get('bay-1')!
    sim.upgrade('bay-1')
    sim.upgrade('bay-1')
    expect(t.level).toBe(3)
    expect(t.maxHp).toBe(towerStats('arrow', 3).hp)
    expect(sim.upgrade('bay-1').ok).toBe(false)
    const investment = ARROW.cost + 65 + 104
    expect(sim.sellRefund('bay-1')).toBe(Math.round(investment * 0.7))
    t.hp -= 90
    const cost = sim.repairCost('bay-1'),
      coins = sim.state.coins
    expect(cost).toBeGreaterThan(0)
    expect(sim.repair('bay-1').ok).toBe(true)
    expect(sim.state.coins).toBe(coins - cost)
    t.state = 'ruin'
    t.hp = 0
    expect(sim.rebuildCost('bay-1')).toBe(Math.round(investment * 0.6))
    sim.rebuild('bay-1')
    expect(t).toMatchObject({ level: 3, hp: t.maxHp, state: 'ok' })
  })

  it('小艇会射箭，伤害在弹道到达后结算；箭塔不会放炮或溅射邻船', () => {
    const sim = new DefenseSim(PADS)
    sim.build('bay-1')
    const tower = sim.state.towers.get('bay-1')!
    tower.cooldown = 0
    sim.state.enemies.push(stationary('skiff'), stationary('skiff', 991))
    sim.step(0.05)
    const events = sim.drainEvents()
    expect(events.some((e) => e.type === 'enemyShot' && e.weapon === 'arrow')).toBe(true)
    expect(events.some((e) => e.type === 'shot' && e.weapon === 'arrow')).toBe(true)
    expect(tower.hp).toBe(tower.maxHp)
    expect(sim.state.shells.some((s) => s.targetPad === tower.padId)).toBe(true)
    for (let i = 0; i < 15; i++) sim.step(0.05)
    expect(tower.hp).toBeLessThan(tower.maxHp)
    const [a, b] = sim.state.enemies
    expect(a!.hp).toBeLessThan(1e5)
    expect(b!.hp).toBe(1e5)
  })

  it('护甲逐次抵消伤害，快射机枪难打装甲船', () => {
    const run = (kind: TowerKind) => {
      const sim = new DefenseSim(PADS)
      sim.state.commander.act = 3
      sim.state.coins = 1000
      sim.build('bay-1', kind)
      sim.state.towers.get('bay-1')!.cooldown = 0
      const e = stationary('transport')
      sim.state.enemies.push(e)
      for (let i = 0; i < 60; i++) sim.step(0.05)
      return 1e5 - e.hp
    }
    expect(run('cannon')).toBeGreaterThan(run('machinegun'))
  })

  it('同屏敌船与弹丸不超过实例池上限', () => {
    const sim = new DefenseSim(PADS)
    sim.state.commander.act = 3
    sim.state.commander.assault = ACTS[3].assaults
    sim.state.mothership.stock = 99
    sim.state.mothership.stockMax = 99
    sim.state.coins = 5000
    for (const pad of PADS) sim.build(pad.id, 'machinegun')
    let peakEnemies = 0,
      peakShells = 0
    sim.hurry()
    for (let i = 0; i < 20 * 300 && sim.state.phase === 'play'; i++) {
      sim.step(0.05)
      peakEnemies = Math.max(peakEnemies, sim.state.enemies.length)
      peakShells = Math.max(peakShells, sim.state.shells.length)
    }
    expect(peakEnemies).toBeGreaterThan(0)
    expect(peakEnemies).toBeLessThanOrEqual(LIMITS.enemies)
    expect(peakShells).toBeLessThanOrEqual(LIMITS.projectiles)
  })
})
