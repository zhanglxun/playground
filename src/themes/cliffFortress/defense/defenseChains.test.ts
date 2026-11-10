import { TP, cellAtDistance, cellsNear } from './defenseTestPads'
import { describe, expect, it } from 'vitest'
import { CHAINS, TIERS } from './defenseData'
import { PADS, groundPadById } from './defensePads'
import { place } from './defenseTestKit'
import { DefenseSim, type Enemy } from './defenseSim'
import { buildRoute } from './routes'

/** 沿一条直线匀速走的靶船（带 hp 与速度）。 */
function boat(id: number, from: [number, number], to: [number, number], speed = 4): Enemy {
  return {
    id,
    kind: 'longboat',
    route: buildRoute(`line-${id}`, [from, to]),
    s: 0,
    hp: 1e5,
    maxHp: 1e5,
    speed,
    lat: 0,
    phase: 0,
    landed: false,
    landTimer: 100,
    flash: 0,
    alive: true,
    sink: 0,
    gunCooldown: 99,
    role: 'assault',
    prong: 0,
    wait: 0,
  }
}

const pad = (id: string) => (groundPadById(id) ?? PADS.find((p) => p.id === id))!

describe('侦察链：光环扩大附近攻击型工事的射程', () => {
  it('烽火台把半径内箭塔的射程提高 8%，半径外不变；多个光环取最大，不叠加', () => {
    const sim = new DefenseSim(PADS)
    const a = cellsNear(-12, 22, 1)[0]!
    const near = cellAtDistance(a, 15, 20, [a]) // 烽火台半径 22 以内
    const far = cellAtDistance(a, 31, 40, [a, near]) // 雷达半径 30 以外
    place(sim, a.id, 'arrow')
    const base = TIERS.arrow.range
    expect(sim.statsOf(sim.state.towers.get(a.id)!).range).toBe(base)
    place(sim, near.id, 'beacon')
    expect(sim.statsOf(sim.state.towers.get(a.id)!).range).toBeCloseTo(base * 1.08)
    place(sim, far.id, 'radar') // 超出半径，不影响
    expect(sim.statsOf(sim.state.towers.get(a.id)!).range).toBeCloseTo(base * 1.08)
    place(sim, near.id, 'radar')
    expect(sim.statsOf(sim.state.towers.get(a.id)!).range).toBeCloseTo(base * 1.28)
    // 光环塔被打垮就没了。
    sim.state.towers.get(near.id)!.state = 'ruin'
    expect(sim.statsOf(sim.state.towers.get(a.id)!).range).toBe(base)
  })

  it('侦察链能建在地面位，但不能建在角楼顶和码头位', () => {
    const sim = new DefenseSim(PADS)
    sim.state.coins = 500
    expect(sim.build(TP['cape-1'], 'recon').ok).toBe(true)
    expect(sim.build('fort-1', 'recon').ok).toBe(false)
    expect(sim.build('dock-1', 'recon').ok).toBe(false)
  })
})

describe('工事链：拖慢、拖住洗劫、吸引火力', () => {
  const lane = (): [[number, number], [number, number]] => {
    const p = pad(TP['block-1'])
    return [
      [p.x + 8, p.z + 30],
      [p.x + 8, p.z - 30],
    ]
  }

  it('近岸敌船被拦截位上的工事拖慢，离开半径就恢复', () => {
    const run = (kind?: 'palisade' | 'bunker') => {
      const sim = new DefenseSim(PADS)
      if (kind) place(sim, TP['block-1'], kind)
      const [a, b] = lane()
      const e = boat(1, a, b, 4)
      sim.state.enemies.push(e)
      sim.state.commander.timer = 1e6
      for (let i = 0; i < 20 * 15; i++) sim.step(0.05)
      return e.s
    }
    const free = run()
    const slowed = run('palisade')
    const bunker = run('bunker')
    expect(slowed).toBeLessThan(free)
    expect(bunker).toBeLessThan(slowed)
    // 木栅最多拖慢 25%，且只在半径内：15 秒里的损失不会超过 25%。
    expect(slowed).toBeGreaterThan(free * 0.75)
  })

  it('登陆后洗劫的间隔被工事拖长；侦察船不受影响', () => {
    const run = (kind?: 'stonewall') => {
      const sim = new DefenseSim(PADS)
      if (kind) place(sim, TP['block-1'], kind)
      const p = pad(TP['block-1'])
      const e = boat(2, [p.x + 6, p.z], [p.x + 6.5, p.z], 4)
      e.s = e.route.length
      e.landed = true
      e.landTimer = 0.01
      sim.state.enemies.push(e)
      sim.state.commander.timer = 1e6
      sim.step(0.1)
      return e.landTimer
    }
    expect(run('stonewall')).toBeCloseTo(run() * 1.5, 1)
  })

  it('武装敌船优先打最近的工事：木栅能挡下本来打向炮塔的火力', () => {
    const sim = new DefenseSim(PADS)
    place(sim, TP['block-5'], 'stonewall')
    place(sim, TP['bay-2'], 'arrow')
    const p = pad(TP['block-5'])
    const e = boat(3, [p.x + 12, p.z], [p.x + 13, p.z], 0)
    e.kind = 'gunboat'
    e.gunCooldown = 0
    sim.state.enemies.push(e)
    sim.state.commander.timer = 1e6
    sim.step(0.05)
    expect(sim.state.shells.some((s) => s.targetPad === TP['block-5'])).toBe(true)
  })

  it('防守分把工事链的拖慢算进去：只有木栅的登陆口比什么都没有的得分高', () => {
    const sim = new DefenseSim(PADS)
    const corridor = (id: string) => sim.map.corridors.find((k) => k.gate === id)!
    const bare = sim.defenseScore(corridor('beach'))
    // 桥头拦截位压在登陆兵的行军路线上：木栅拖慢兵，折进这个口的防守分。
    // 路过桥头的行军路线（12, -9）旁边的一格：木栅的拖慢半径罩得住路线。
    place(sim, cellAtDistance({ x: 12, z: -9 }, 3, 9).id, 'stonewall')
    expect(sim.defenseScore(corridor('beach'))).toBeGreaterThan(bare)
  })
})

describe('链数据', () => {
  it('每条链的每一级都有对应的模型来源（注册表正式模型或灰盒占位），并且链/级互相对得上', async () => {
    const { getTierModel, tierAnchor } = await import('./tierModels')
    for (const chain of Object.values(CHAINS))
      for (const tier of chain.tiers) {
        expect(tier.chain).toBe(chain.id)
        const m = getTierModel(tier.id)
        expect(m.base.getAttribute('position').count, tier.id).toBeGreaterThan(0)
        // 开火的级必须有炮头和炮口；不开火的级没有炮口。
        expect(Boolean(m.muzzle), tier.id).toBe(tier.weapon !== null)
        const anchor = tierAnchor(tier.id)
        expect(anchor.headY).toBe(m.headY)
        m.base.dispose()
        m.head?.dispose()
      }
  })
})
