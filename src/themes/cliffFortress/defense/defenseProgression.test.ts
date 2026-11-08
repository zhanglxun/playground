import { describe, expect, it } from 'vitest'
import {
  ARROW,
  ENEMIES,
  LIMITS,
  TOWERS,
  eraAt,
  towerStats,
  waveGroups,
  type TowerKind,
} from './defenseData'
import { PADS } from './defensePads'
import { DefenseSim, laneLength, type Enemy } from './defenseSim'

function stationary(kind: Enemy['kind'], id = 990): Enemy {
  return {
    id,
    kind,
    lane: 'B',
    s: laneLength('B'),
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
  }
}

describe('分时代战斗与成长', () => {
  it('第一阶段只有弓弩，建造指令与波次都不能绕过时代门槛', () => {
    const sim = new DefenseSim(PADS)
    for (let n = 1; n <= 12; n++) {
      sim.state.wave = n
      for (const group of waveGroups(n)) {
        const def = ENEMIES[group.kind]
        expect(def.unlockWave).toBeLessThanOrEqual(n)
        if (n < 6) expect(['arrow', 'bolt']).toContain(def.weapon)
      }
      for (const kind of Object.keys(TOWERS) as TowerKind[]) {
        sim.state.coins = 1000
        sim.sell('bay-1')
        expect(sim.build('bay-1', kind).ok).toBe(TOWERS[kind].unlockWave <= n)
      }
    }
    expect([eraAt(1), eraAt(6), eraAt(11)]).toEqual(['古代海防', '火药海战', '近现代海战'])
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
      sim.state.wave = 11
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
})

function campaign(smart: boolean) {
  const sim = new DefenseSim(PADS)
  const plan: [string, TowerKind][] = smart
    ? [
        ['fort-1', 'arrow'],
        ['coast-3', 'arrow'],
        ['coast-1', 'arrow'],
        ['fort-3', 'ballista'],
        ['fort-2', 'ballista'],
        ['coast-5', 'cannon'],
        ['fort-4', 'cannon'],
        ['bay-1', 'machinegun'],
      ]
    : [
        'fort-1',
        'coast-3',
        'coast-1',
        'fort-3',
        'fort-2',
        'coast-5',
        'fort-4',
        'bay-1',
        ...PADS.map((p) => p.id),
      ]
        .filter((id, i, ids) => ids.indexOf(id) === i)
        .map((id) => [id, 'arrow'])
  let peakEnemies = 0,
    peakProjectiles = 0,
    shotsReceived = 0
  const cleared: { wave: number; core: number; coins: number }[] = []
  for (
    let t = 0;
    t < 1800 && sim.state.wavesCleared < 12 && sim.state.phase !== 'over';
    t += 0.05
  ) {
    if (smart) {
      for (const tower of sim.state.towers.values()) {
        if (tower.state === 'ruin') sim.rebuild(tower.padId)
        else if (tower.hp < tower.maxHp * 0.5) sim.repair(tower.padId)
      }
    }
    if (sim.state.phase === 'prep') {
      for (const [id, kind] of plan) if (!sim.state.towers.has(id)) sim.build(id, kind)
      if (smart)
        for (const tower of [...sim.state.towers.values()].reverse()) sim.upgrade(tower.padId)
      sim.startWave()
    }
    sim.step(0.05)
    peakEnemies = Math.max(peakEnemies, sim.state.enemies.length)
    peakProjectiles = Math.max(peakProjectiles, sim.state.shells.length)
    for (const e of sim.drainEvents()) {
      if (e.type === 'towerHit') shotsReceived++
      if (e.type === 'waveClear')
        cleared.push({ wave: e.wave, core: sim.state.coreHp, coins: sim.state.coins })
    }
  }
  return {
    wave: sim.state.wave,
    cleared: sim.state.wavesCleared,
    core: sim.state.coreHp,
    peakEnemies,
    peakProjectiles,
    shotsReceived,
    results: cleared,
  }
}

describe('无人值守战役回归', () => {
  it('认真玩家连续通过 12 波，双向攻击与实例池都在预算内；只堆一级箭塔更弱', () => {
    const smart = campaign(true),
      simple = campaign(false)
    console.info('海防战役回归', JSON.stringify({ smart, simple }))
    expect(smart.cleared).toBeGreaterThanOrEqual(12)
    expect(smart.core).toBeGreaterThan(0)
    expect(smart.shotsReceived).toBeGreaterThan(0)
    expect(smart.peakEnemies).toBeLessThanOrEqual(LIMITS.enemies)
    expect(smart.peakProjectiles).toBeLessThanOrEqual(LIMITS.projectiles)
    expect(simple.cleared).toBeLessThan(smart.cleared)
  })
})
