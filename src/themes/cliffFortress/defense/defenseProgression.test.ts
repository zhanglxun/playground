import { TP } from './defenseTestPads'
import { describe, expect, it } from 'vitest'
import {
  ACTS,
  CHAINS,
  CHAIN_LIST,
  ENEMIES,
  LIMITS,
  OBSTACLES,
  TIERS,
  canBuildOn,
  eraOf,
  totalInvestment,
  type ActId,
  type TierId,
} from './defenseData'
import { PADS, groundPadById } from './defensePads'
import { cellsNear } from './defenseTestPads'
import { DefenseSim, type Enemy } from './defenseSim'
import { buildRoute } from './routes'
import { place, startAct } from './defenseTestKit'

/** 停在 bay-1 射程内、不动的靶船。 */
function stationary(kind: Enemy['kind'], id = 990): Enemy {
  const pad = groundPadById(TP['bay-1'])!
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

const SITE_PAD = {
  tower: 'fort-1',
  ground: TP['bay-1'],
  dock: 'dock-1',
} as const

describe('分时代战斗与成长', () => {
  it('建造指令按幕与位类型把关：第一级没解锁的链、不对口的位都建不了；每幕出的船也不能绕过时代', () => {
    const sim = new DefenseSim(PADS)
    for (const act of [1, 2, 3] as ActId[]) {
      sim.state.commander.act = act
      for (const kind of ACTS[act].enemies) {
        expect(ENEMIES[kind].unlockAct).toBeLessThanOrEqual(act)
        if (act === 1) expect(['arrow', 'bolt']).toContain(ENEMIES[kind].weapon)
      }
      for (const chain of CHAIN_LIST)
        for (const site of ['tower', 'ground', 'dock'] as const) {
          sim.state.coins = 1000
          sim.sell(SITE_PAD[site])
          const ok = sim.build(SITE_PAD[site], chain.id).ok
          // 1.18.3 R3：海障链没有炮位（它建在海位上），单独在下面验。
          const first = chain.tiers[0]
          expect(ok, `${act} ${chain.id} ${site}`).toBe(
            chain.id !== 'obstacle' &&
              !!first &&
              first.unlockAct <= act &&
              canBuildOn(chain.id, site),
          )
        }
    }
    // 1.18.3 R3：海障链只建在海位上（不在炮位的清单里）。
    for (const act of [1, 2, 3] as ActId[]) {
      sim.state.commander.act = act
      sim.state.coins = 1000
      const pad = sim.seaPads[0]!
      sim.sell(pad.id)
      expect(sim.build(pad.id, 'obstacle').ok).toBe(OBSTACLES.stakes.unlockAct <= act)
      expect(sim.build(SITE_PAD.ground, 'obstacle').ok).toBe(false)
    }
    expect([eraOf(1), eraOf(2), eraOf(3)]).toEqual(['古代', '火药', '近现代'])
  })

  it('每条链：一级比一级强、一级比一级贵；升级总比拆掉重造划算', () => {
    for (const chain of CHAIN_LIST) {
      const list = chain.tiers
      for (let i = 1; i < list.length; i++) {
        const a = list[i - 1]!,
          b = list[i]!
        expect(b.tier, chain.id).toBeGreaterThan(a.tier)
        expect(b.cost, `${a.id}→${b.id}`).toBeGreaterThan(a.cost)
        expect(b.hp, `${a.id}→${b.id}`).toBeGreaterThanOrEqual(a.hp)
        expect(b.unlockAct).toBeGreaterThanOrEqual(a.unlockAct)
        if (a.weapon && b.weapon && !a.airOnly)
          expect(b.damage / b.interval, `${a.id}→${b.id}`).toBeGreaterThan(a.damage / a.interval)
      }
    }
    expect(CHAINS.air.tiers.map((t) => t.tier)).toEqual([1, 2, 3, 4])
  })

  it('沿射击链升到顶：每级受幕数限制，按下一级价格扣钱，累计投入退款，毁坏重建保留这一级', () => {
    const sim = new DefenseSim(PADS)
    sim.state.coins = 2000
    sim.build(TP['bay-1'])
    const t = sim.state.towers.get(TP['bay-1'])!
    expect(sim.upgrade(TP['bay-1']).ok).toBe(true)
    expect(t.kind).toBe('repeater')
    // 火枪塔第二幕才解锁。
    expect(sim.upgrade(TP['bay-1'])).toMatchObject({
      ok: false,
      reason: '第二幕（火药）解锁火枪塔',
    })
    sim.state.commander.act = 3
    const coins = sim.state.coins
    expect(sim.upgrade(TP['bay-1']).ok).toBe(true)
    expect(sim.state.coins).toBe(coins - TIERS.musket.cost)
    expect(sim.upgrade(TP['bay-1']).ok).toBe(true)
    expect(t.kind).toBe('machinegun')
    expect(t.maxHp).toBe(TIERS.machinegun.hp)
    expect(sim.upgrade(TP['bay-1'])).toMatchObject({ ok: false, reason: '已经是这条链的顶级' })
    const investment = totalInvestment('machinegun')
    expect(investment).toBe(65 + 85 + 140 + 200)
    expect(sim.sellRefund(TP['bay-1'])).toBe(Math.round(investment * 0.7))
    t.hp -= 90
    const cost = sim.repairCost(TP['bay-1']),
      before = sim.state.coins
    expect(cost).toBeGreaterThan(0)
    expect(sim.repair(TP['bay-1']).ok).toBe(true)
    expect(sim.state.coins).toBe(before - cost)
    t.state = 'ruin'
    t.hp = 0
    expect(sim.rebuildCost(TP['bay-1'])).toBe(Math.round(investment * 0.6))
    sim.rebuild(TP['bay-1'])
    expect(t).toMatchObject({ kind: 'machinegun', hp: t.maxHp, state: 'ok' })
  })

  it('防空链四级：瞭望弩台（第一幕）→ 对空排铳（第二幕）→ 高射炮 → 防空导弹（第三幕）', () => {
    const sim = new DefenseSim(PADS)
    sim.state.coins = 1000
    expect(sim.build(TP['bay-1'], 'air')).toEqual({ ok: true })
    expect(sim.state.towers.get(TP['bay-1'])!.kind).toBe('watch')
    expect(sim.upgrade(TP['bay-1'])).toMatchObject({
      ok: false,
      reason: '第二幕（火药）解锁对空排铳',
    })
    sim.state.commander.act = 3
    expect(sim.upgradeTarget(TP['bay-1'])?.id).toBe('volley')
    sim.upgrade(TP['bay-1'])
    expect(sim.upgradeTarget(TP['bay-1'])?.id).toBe('flak')
    sim.upgrade(TP['bay-1'])
    expect(sim.upgradeTarget(TP['bay-1'])?.id).toBe('sam')
  })

  it('小艇会射箭，伤害在弹道到达后结算；箭塔不会放炮或溅射邻船', () => {
    const sim = new DefenseSim(PADS)
    sim.build(TP['bay-1'])
    const tower = sim.state.towers.get(TP['bay-1'])!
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

  it('穿刺打铁甲只有四分之一，快射机枪难打装甲船；重击链（穿甲）专克装甲', () => {
    const run = (kind: TierId) => {
      const sim = new DefenseSim(PADS)
      sim.state.commander.act = 3
      place(sim, TP['bay-1'], kind)
      const e = stationary('transport')
      sim.state.enemies.push(e)
      for (let i = 0; i < 60; i++) sim.step(0.05)
      return 1e5 - e.hp
    }
    expect(run('cannon')).toBeGreaterThan(run('machinegun'))
    expect(run('coastal')).toBeGreaterThan(run('cannon') * 0.8)
    expect(run('asm')).toBeGreaterThan(run('machinegun') * 3)
  })

  it('同屏敌船与弹丸不超过实例池上限', () => {
    const sim = new DefenseSim(PADS)
    sim.state.commander.act = 3
    sim.state.commander.assault = ACTS[3].assaults
    sim.state.mothership.stock = 99
    sim.state.mothership.stockMax = 99
    startAct(sim)
    for (const pad of [...PADS.filter((p) => p.site === 'tower'), ...cellsNear(-6, 20, 24)])
      place(sim, pad.id, 'machinegun')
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
