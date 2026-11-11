import { describe, expect, it } from 'vitest'

import { ECONOMY, ENEMIES, LANDING, START_COINS, TIERS } from './defenseData'
import { createDefenseController } from './defenseController'
import { PADS } from './defensePads'
import { DefenseSim, type DefenseEvent, type Enemy } from './defenseSim'
import { shedSpots } from './defenseTestPads'
import { buildRoute } from './routes'

/** 一艘已经靠岸、马上洗劫的长船（耐久极高，打不死）。 */
function landedRaider(): Enemy {
  return {
    id: 1,
    kind: 'longboat',
    route: buildRoute('line-1', [
      [0, 0],
      [4, 0],
    ]),
    s: 4,
    hp: 1e6,
    maxHp: 1e6,
    speed: 4,
    lat: 0,
    phase: 0,
    landed: true,
    unloaded: true,
    landTimer: 0.01,
    flash: 0,
    alive: true,
    sink: 0,
    gunCooldown: 99,
    role: 'assault',
    prong: 0,
    wait: 0,
  }
}

function run(sim: DefenseSim, seconds: number): DefenseEvent[] {
  const events: DefenseEvent[] = []
  for (let i = 0; i < seconds * 20; i++) {
    sim.step(0.05)
    events.push(...sim.drainEvents())
  }
  return events
}

function raidSim(coins: number): { sim: DefenseSim; raider: Enemy } {
  const sim = new DefenseSim(PADS)
  sim.state.coins = coins
  const raider = landedRaider()
  sim.state.enemies.push(raider)
  sim.state.commander.timer = 1e6 // 不让指挥官推进阶段
  return { sim, raider }
}

describe('洗劫的刹车：保底线 + 抢够就走', () => {
  it('钱包到了保底线就抢不动：永远留得下一件便宜工事的本钱', () => {
    const { sim } = raidSim(60)
    const events = run(sim, 60)
    expect(sim.state.coins).toBeGreaterThanOrEqual(LANDING.coinFloor)
    expect(events.some((e) => e.type === 'raid' && e.stolen > 0)).toBe(true)
  })

  it('钱包低于保底线时一分也抢不到', () => {
    const { sim } = raidSim(LANDING.coinFloor - 5)
    const events = run(sim, 8)
    expect(events.filter((e) => e.type === 'raid' && e.stolen > 0)).toHaveLength(0)
  })

  it('洗劫够回数就带着赃款掉头驶离，最终消失，不会赖着不走', () => {
    const { sim, raider } = raidSim(10_000)
    const events = run(sim, LANDING.interval * (LANDING.plunderTrips + 2) + 4)
    const fled = events.filter((e) => e.type === 'fled')
    expect(fled).toHaveLength(1)
    expect(raider.trips).toBe(LANDING.plunderTrips)
    // 总共抢走的钱有上限：回数 × 每回额度。
    expect(10_000 - sim.state.coins).toBeLessThanOrEqual(
      LANDING.plunderTrips * ENEMIES.longboat.steal,
    )
    expect(raider.fleeing).toBe(true)
    // 走出一段时间后沿航线退到起点，船不见了。
    run(sim, 10)
    expect(raider.alive).toBe(false)
  })

  it('抢不到钱的船也照样计回数、照样离开（不会因为没钱可抢而卡住一波进攻）', () => {
    const { sim, raider } = raidSim(0)
    run(sim, LANDING.interval * (LANDING.plunderTrips + 2))
    expect(raider.fleeing).toBe(true)
  })
})

describe('村民集资：金币归零后的自救', () => {
  it('没钱、没工事、没进账：撑过宽限期后慢慢补到够造一座箭塔，然后停', () => {
    const sim = new DefenseSim(PADS)
    sim.state.coins = 0
    sim.state.commander.timer = 1e6
    const events = run(sim, ECONOMY.relief.grace + TIERS.arrow.cost / ECONOMY.relief.rate + 5)
    expect(sim.state.coins).toBe(TIERS.arrow.cost)
    expect(sim.state.income.relief).toBe(TIERS.arrow.cost)
    expect(events.filter((e) => e.type === 'relief' && e.on)).toHaveLength(1)
    // 钱够了不再补，也不会越补越多。
    run(sim, 30)
    expect(sim.state.coins).toBe(TIERS.arrow.cost)
    expect(events.some((e) => e.type === 'relief' && e.on)).toBe(true)
  })

  it('宽限期内不补；钱包够了不触发', () => {
    const sim = new DefenseSim(PADS)
    sim.state.coins = 0
    sim.state.commander.timer = 1e6
    run(sim, ECONOMY.relief.grace - 1)
    expect(sim.state.coins).toBe(0)
    const rich = new DefenseSim(PADS)
    rich.state.commander.timer = 1e6
    run(rich, 30)
    expect(rich.state.income.relief).toBe(0)
  })

  it('补到门槛后能真的造出一座箭塔（走完“被抢光 → 重新立起防线”的闭环）', () => {
    const sim = new DefenseSim(PADS)
    sim.state.coins = 0
    sim.state.commander.timer = 1e6
    run(sim, ECONOMY.relief.grace + TIERS.arrow.cost / ECONOMY.relief.rate + 5)
    const pad = PADS[0]!
    expect(sim.build(pad.id, 'shot').ok).toBe(true)
  })
})

describe('开局送补给棚和小码头', () => {
  it('正式控制器一开局就有一座补给棚和一座小码头，没花钱', () => {
    const controller = createDefenseController()
    const towers = [...controller.sim.state.towers.values()]
    expect(towers.map((t) => t.kind).sort()).toEqual(['pier', 'shed'])
    expect(towers.every((t) => t.state === 'ok')).toBe(true)
    expect(towers.find((t) => t.kind === 'shed')!.padId).toBe(shedSpots()[0]!.id)
    expect(controller.sim.state.towers.get(PADS.find((p) => p.site === 'dock')!.id)?.kind).toBe(
      'pier',
    )
    expect(controller.sim.state.coins).toBe(START_COINS)
    controller.dispose()
  })

  it('默认的 DefenseSim 仍然空手起步（旧测试与机器人不受影响）', () => {
    expect(new DefenseSim(PADS).state.towers.size).toBe(0)
  })

  it('重开一局也有赠送的棚', () => {
    const sim = new DefenseSim(PADS, undefined, { starterShed: true })
    sim.state.towers.clear()
    sim.restart()
    expect(sim.state.towers.size).toBe(2)
  })
})
