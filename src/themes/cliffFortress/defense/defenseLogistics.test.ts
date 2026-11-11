import { TP } from './defenseTestPads'
import { describe, expect, it } from 'vitest'

import { CLIFF_LAYOUT, containsPoint, shoreDistance, terrainAt } from '../cliffFortressTerrain'
import { HARBOR, PIER_TOP_Y, harborLocal } from '../cliffFortressBay'
import { GROUND_Y } from '../cliffFortressLand'
import { ECONOMY, ENEMIES, START_COINS, TIERS, type EnemyKind } from './defenseData'
import { createDefenseController } from './defenseController'
import { dropLoot, freshLogistics, packValue, refreshWrecks, wreckValue } from './defenseLogistics'
import { DOCK_PADS, FORT_PADS, PADS } from './defensePads'
import { shedSpots } from './defenseTestPads'
import { drivePath, isDrivable } from './defenseRoads'
import { landmarkClearance, packSlots, patrolLoop } from './defenseSites'
import { DefenseSim, enemyPose, type DefenseEvent, type Enemy } from './defenseSim'
import { buildRoute } from './routes'
import { place, startAct } from './defenseTestKit'
const GUN_PADS = [...FORT_PADS]
const DEPOT_PADS = shedSpots()
const DEPOT_GUN_SPACING = 8

/** 推进 `seconds` 秒（可提前结束），返回期间发出的事件。 */
function run(sim: DefenseSim, seconds: number, until?: () => boolean): DefenseEvent[] {
  const events: DefenseEvent[] = []
  for (let i = 0; i < seconds * 20; i++) {
    sim.step(0.05)
    events.push(...sim.drainEvents())
    if (until?.()) break
  }
  return events
}
const incomeOf = (events: DefenseEvent[], source: string) =>
  events.flatMap((e) => (e.type === 'income' && e.source === source ? [e.amount] : []))

describe('补给站位与码头位：从地形推导，落在陆地上', () => {
  it('至少 4 个补给站位、1 个码头位，互相与炮位间距足够，离地标够远', () => {
    expect(DEPOT_PADS.length).toBeGreaterThanOrEqual(4)
    expect(DOCK_PADS.length).toBeGreaterThanOrEqual(1)
    for (const pad of [...DEPOT_PADS, ...DOCK_PADS]) {
      if (pad.site === 'dock') {
        // 码头位不在岛轮廓里：它坐在湾头东角的石砌码头台正中，台面高 = GROUND_Y + lift。
        const [u, v] = harborLocal(pad.x, pad.z)
        expect(u, pad.id).toBeGreaterThan(-HARBOR.back + 2.6)
        expect(u, pad.id).toBeLessThan(HARBOR.front)
        expect(Math.abs(v), pad.id).toBeLessThan(HARBOR.half - 2.5)
        expect(GROUND_Y + (pad.lift ?? 0), pad.id).toBeCloseTo(PIER_TOP_Y, 6)
      } else {
        expect(containsPoint(pad.x, pad.z, CLIFF_LAYOUT.main), pad.id).toBe(true)
        expect(shoreDistance(pad.x, pad.z), pad.id).toBeGreaterThan(1.5)
        expect(pad.lift ?? 0).toBe(0)
      }
      expect(landmarkClearance(pad.x, pad.z), `${pad.id} 离地标`).toBeGreaterThanOrEqual(-6)
      for (const gun of GUN_PADS)
        expect(
          Math.hypot(pad.x - gun.x, pad.z - gun.z),
          `${pad.id}-${gun.id}`,
        ).toBeGreaterThanOrEqual(6)
    }
    // 补给站位用的是可建造地面（与地形的格子分类一致），且彼此拉开。
    for (const pad of DEPOT_PADS) {
      expect(terrainAt(pad.x, pad.z), pad.id).toBe('buildable')
      for (const gun of GUN_PADS)
        expect(Math.hypot(pad.x - gun.x, pad.z - gun.z)).toBeGreaterThanOrEqual(DEPOT_GUN_SPACING)
    }
    for (let i = 0; i < DEPOT_PADS.length; i++)
      for (let j = i + 1; j < DEPOT_PADS.length; j++)
        expect(
          Math.hypot(DEPOT_PADS[i]!.x - DEPOT_PADS[j]!.x, DEPOT_PADS[i]!.z - DEPOT_PADS[j]!.z),
          // 桥头炮位占了北部平顶的一部分，补给站位在剩下的可建地面里仍要拉开（> 10）。
        ).toBeGreaterThan(10)
  })

  it('码头位：水侧最近净空 ≥ 2.5 的水格 ≤ 8，水路通母船环线，不压登陆泊位与敌船航线', () => {
    const sim = new DefenseSim(PADS)
    const dock = DOCK_PADS[0]!
    const water = sim.map.nearestWater(dock.x, dock.z, 14)
    expect(water).not.toBeNull()
    expect(Math.hypot(water![0] - dock.x, water![1] - dock.z)).toBeLessThanOrEqual(8)
    expect(sim.map.clearance(water![0], water![1])).toBeGreaterThanOrEqual(2.5)
    const ring = sim.map.ringPoint(0)
    const path = sim.map.waterPath(water!, [ring.x, ring.z])
    expect(path).not.toBeNull()
    // 2026-11-10 码头挪到湾头东角（全图唯一贴着海面的岸线），离海湾沙滩泊位只有 ~10——
    // 不再要求「离登陆口 > 40」，改成：码头位与下水点都不压敌船靠岸洗劫的泊位、不压航线。
    for (const g of sim.map.gates) {
      expect(Math.hypot(g.x - dock.x, g.z - dock.z), g.id).toBeGreaterThan(9)
      expect(Math.hypot(g.x - water![0], g.z - water![1]), g.id).toBeGreaterThan(9)
    }
    const toSegment = (p: readonly number[], a: readonly number[], b: readonly number[]) => {
      const dx = b[0]! - a[0]!,
        dz = b[1]! - a[1]!
      const t = Math.max(
        0,
        Math.min(1, ((p[0]! - a[0]!) * dx + (p[1]! - a[1]!) * dz) / (dx * dx + dz * dz)),
      )
      return Math.hypot(p[0]! - a[0]! - dx * t, p[1]! - a[1]! - dz * t)
    }
    for (const k of sim.map.corridors)
      for (let i = 1; i < k.points.length; i++) {
        // 敌船船身半宽 ~1.5 + 巡逻艇半宽 1 + 余量：停着的艇不会被航线上的船擦到。
        expect(toSegment(water!, k.points[i - 1]!, k.points[i]!), k.id).toBeGreaterThan(4)
        // 码头台（台心到台边 ≤ 4.9）不压航线。
        expect(toSegment([dock.x, dock.z], k.points[i - 1]!, k.points[i]!), k.id).toBeGreaterThan(7)
      }
    // 最近的炮位也不挤在码头边上。
    for (const gun of GUN_PADS)
      expect(Math.hypot(gun.x - dock.x, gun.z - dock.z)).toBeGreaterThan(6)
  })

  it('补给包位 ≥ 8 个（补给车开得到的；同时最多刷 6 个，够轮换）：全在可建造地面与陆地上，离炮位够远、互相有间距，落在巡逻路线上', () => {
    const slots = packSlots(PADS)
    expect(slots.length).toBeGreaterThanOrEqual(ECONOMY.pack.max + 2)
    const loop = patrolLoop()
    for (const s of slots) {
      expect(containsPoint(s.x, s.z, CLIFF_LAYOUT.main), `slot ${s.id}`).toBe(true)
      expect(terrainAt(s.x, s.z), `slot ${s.id}`).toBe('buildable')
      expect(loop.distance(s.x, s.z)).toBeLessThanOrEqual(4)
      for (const pad of PADS)
        expect(Math.hypot(pad.x - s.x, pad.z - s.z), `${s.id}-${pad.id}`).toBeGreaterThanOrEqual(5)
    }
    for (let i = 0; i < slots.length; i++)
      for (let j = i + 1; j < slots.length; j++)
        expect(
          Math.hypot(slots[i]!.x - slots[j]!.x, slots[i]!.z - slots[j]!.z),
        ).toBeGreaterThanOrEqual(ECONOMY.pack.spacing - 1e-6)
  })

  it('巡逻路线：闭合，全在陆地上、离岸有距离', () => {
    const { route } = patrolLoop()
    const first = route.points[0]!,
      last = route.points.at(-1)!
    expect(Math.hypot(first[0] - last[0], first[1] - last[1])).toBeLessThan(1e-6)
    expect(route.length).toBeGreaterThan(150)
    for (const p of route.points) {
      expect(containsPoint(p[0], p[1], CLIFF_LAYOUT.main)).toBe(true)
      expect(shoreDistance(p[0], p[1])).toBeGreaterThan(3)
    }
  })

  it('沉船打捞点 ≥ 6 个：外海、离登陆口与走廊远、环线内侧、从码头水路可达', () => {
    const sim = new DefenseSim(PADS)
    const sites = sim.ground.sites
    expect(sites.length).toBeGreaterThanOrEqual(ECONOMY.wreck.minSites)
    const dockWater = sim.ground.dockWater['dock-1']!
    for (const s of sites) {
      expect(sim.map.clearance(s.x, s.z), `site ${s.id}`).toBeGreaterThanOrEqual(6)
      for (const g of sim.map.gates)
        expect(Math.hypot(g.x - s.x, g.z - s.z)).toBeGreaterThanOrEqual(30)
      expect(sim.map.waterPath(dockWater, [s.x, s.z]), `site ${s.id}`).not.toBeNull()
    }
  })
})

describe('补给包', () => {
  it('整备期不刷包；启航后巡航里每隔一段时间刷一个，同时最多 6 个，价值随幕增加', () => {
    const sim = new DefenseSim(PADS)
    run(sim, 120)
    expect(sim.state.logistics.packs).toHaveLength(0)
    startAct(sim)
    run(sim, ECONOMY.pack.interval + 1)
    expect(sim.state.logistics.packs).toHaveLength(1)
    // 价值区间 12–30，随幕增加。
    for (const act of [1, 2, 3] as const)
      for (let seq = 0; seq < 40; seq++) {
        const v = packValue(act, seq)
        expect(v).toBeGreaterThanOrEqual(ECONOMY.pack.base + (act - 1) * ECONOMY.pack.perAct)
        expect(v).toBeLessThanOrEqual(
          ECONOMY.pack.base + (act - 1) * ECONOMY.pack.perAct + ECONOMY.pack.spread,
        )
        expect(v).toBeGreaterThanOrEqual(12)
        expect(v).toBeLessThanOrEqual(30)
      }
    // 没人收：越积越多，封顶 6 个；不会刷在同一个包位上。
    for (let i = 0; i < 12; i++) {
      sim.state.logistics.packs.forEach((p) => (p.age = 0))
      run(sim, ECONOMY.pack.interval + 1, () => false)
      // 每次都把包的寿命重置，只看数量上限；战斗阶段不刷，所以只在巡航 / 撤退里推进。
      if (sim.state.commander.phase !== 'cruise' && sim.state.commander.phase !== 'retreat') break
    }
    const packs = sim.state.logistics.packs
    expect(packs.length).toBeLessThanOrEqual(ECONOMY.pack.max)
    expect(new Set(packs.map((p) => p.slot)).size).toBe(packs.length)
  })

  it('确定性：同样的操作刷出同样的包', () => {
    const snapshot = () => {
      const sim = startAct(new DefenseSim(PADS))
      run(sim, 70)
      return JSON.stringify(sim.state.logistics.packs)
    }
    expect(snapshot()).toBe(snapshot())
    expect(snapshot()).not.toBe('[]')
  })

  it('包 70 秒后过期', () => {
    const sim = startAct(new DefenseSim(PADS))
    run(sim, ECONOMY.pack.interval + 1)
    const first = sim.state.logistics.packs[0]!
    expect(first).toBeDefined()
    // 过期之前还在，过期之后不在（后来刷的新包 id 不同）。
    run(sim, ECONOMY.pack.life - 10, () => false)
    expect(sim.state.logistics.packs.some((p) => p.id === first.id)).toBe(true)
    run(sim, 12)
    expect(sim.state.logistics.packs.some((p) => p.id === first.id)).toBe(false)
  })

  it('玩家点包：没有补给站也能收，金币入账并记为 pack；收过的包没了', () => {
    const sim = startAct(new DefenseSim(PADS))
    run(sim, ECONOMY.pack.interval + 1)
    const pack = sim.state.logistics.packs[0]!
    const coins = sim.state.coins
    expect(sim.collectPack(pack.id)).toEqual({ ok: true })
    expect(sim.state.coins).toBe(coins + pack.value)
    expect(sim.state.income.pack).toBe(pack.value)
    expect(sim.state.logistics.packs.some((p) => p.id === pack.id)).toBe(false)
    expect(sim.collectPack(pack.id).ok).toBe(false)
    const income = sim.drainEvents().filter((e) => e.type === 'income' && e.source === 'pack')
    expect(income).toHaveLength(1)
  })

  it('整备期里已有的包也能点收（只是不再刷新）', () => {
    const sim = startAct(new DefenseSim(PADS))
    run(sim, ECONOMY.pack.interval + 1)
    const pack = sim.state.logistics.packs[0]!
    sim.state.commander.phase = 'prep'
    expect(sim.collectPack(pack.id).ok).toBe(true)
  })
})

describe('补给站与巡逻车', () => {
  it('每座补给站每级派出一辆车（一级 1 辆，二级起 2 辆），打垮 / 拆除后车消失', () => {
    const sim = startAct(new DefenseSim(PADS))
    place(sim, TP['depot-1'], 'shed')
    place(sim, TP['depot-2'], 'warehouse')
    run(sim, 1)
    expect(sim.state.logistics.cars.filter((c) => c.padId === TP['depot-1'])).toHaveLength(1)
    expect(sim.state.logistics.cars.filter((c) => c.padId === TP['depot-2'])).toHaveLength(2)
    sim.state.towers.get(TP['depot-2'])!.state = 'ruin'
    sim.state.towers.get(TP['depot-2'])!.hp = 0
    run(sim, 0.1)
    expect(sim.state.logistics.cars.every((c) => c.padId === TP['depot-1'])).toBe(true)
    expect(sim.sell(TP['depot-1']).ok).toBe(true)
    run(sim, 0.1)
    expect(sim.state.logistics.cars).toHaveLength(0)
  })

  it('巡逻车直奔补给包（速度 ≈ 3），沿途一直在可通行地面上，到包处收走，价值按补给站等级加成', () => {
    const sim = startAct(new DefenseSim(PADS))
    place(sim, TP['depot-2'], 'warehouse')
    run(sim, 1)
    const slots = packSlots(PADS)
    const far = slots.reduce((a, b) => {
      const d = (s: (typeof slots)[number]) =>
        Math.hypot(s.x - DEPOT_PADS[1]!.x, s.z - DEPOT_PADS[1]!.z)
      return d(b) > d(a) ? b : a
    })
    sim.state.logistics.packs.push({ id: 777, slot: far.id, x: far.x, z: far.z, value: 20, age: 0 })
    const car = sim.state.logistics.cars[0]!
    run(sim, 30, () => car.mode === 'toPack')
    expect(car.mode).toBe('toPack')
    expect(car.target).toBe(777)
    const x0 = car.x,
      z0 = car.z
    run(sim, 1)
    const moved = Math.hypot(car.x - x0, car.z - z0)
    expect(moved).toBeGreaterThan(2.5)
    expect(moved).toBeLessThan(4)
    const before = sim.state.coins
    let events: ReturnType<typeof run> = []
    for (let t = 0; t < 120 && sim.state.logistics.packs.some((p) => p.id === 777); t++) {
      events = events.concat(run(sim, 1))
      if (car.mode !== 'home') expect(isDrivable(car.x, car.z), `t=${t}`).toBe(true)
    }
    expect(sim.state.logistics.packs.some((p) => p.id === 777)).toBe(false)
    expect(incomeOf(events, 'pack')).toContain(
      Math.round(20 * (1 + TIERS.warehouse.supply!.packBonus)),
    )
    expect(sim.state.coins).toBeGreaterThan(before)
    // 没有别的包了：车回站，不空跑。
    run(sim, 120, () => car.mode === 'home')
    expect(car.mode).toBe('home')
  })

  it('补给站位到每个包位都有可通行的行车路线（不穿村落缓坡与跑道）', () => {
    for (const depot of shedSpots())
      for (const s of packSlots(PADS)) {
        const path = drivePath([depot.x, depot.z], [s.x, s.z])
        expect(path, `${depot.id}→slot ${s.id}`).not.toBeNull()
        for (let i = 1; i < path!.length; i++) {
          const a = path![i - 1]!,
            b = path![i]!
          const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5))
          for (let k = 0; k <= n; k++)
            expect(isDrivable(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n)).toBe(
              true,
            )
        }
      }
  })

  it('集结 / 出击阶段巡逻车回站，不出车；撤退后重新出站', () => {
    const sim = startAct(new DefenseSim(PADS))
    place(sim, TP['depot-1'], 'shed')
    sim.state.logistics.packs.push({
      id: 778,
      slot: 0,
      x: packSlots(PADS)[0]!.x,
      z: packSlots(PADS)[0]!.z,
      value: 20,
      age: 0,
    })
    run(sim, 40, () => sim.state.logistics.cars[0]?.mode === 'toPack')
    expect(sim.state.logistics.cars[0]!.mode).toBe('toPack')
    sim.hurry()
    run(sim, 120, () => sim.state.commander.phase === 'muster')
    run(sim, 10)
    const car = sim.state.logistics.cars[0]!
    expect(['toHome', 'home']).toContain(car.mode)
    run(sim, 60, () => sim.state.commander.phase === 'assault')
    run(sim, 30)
    expect(sim.state.logistics.cars[0]!.mode).toBe('home')
  })

  it('被动收入只在非战斗且非整备阶段累计：整备期 / 集结 / 出击都不涨', () => {
    const sim = new DefenseSim(PADS)
    place(sim, TP['depot-1'], 'logistics')
    place(sim, TP['depot-2'], 'logistics')
    sim.state.commander.act = 3
    // 整备期：不累计。
    let events = run(sim, 60)
    expect(incomeOf(events, 'passive')).toHaveLength(0)
    expect(sim.state.income.passive).toBe(0)
    startAct(sim)
    events = run(sim, 30)
    const gained = incomeOf(events, 'passive').reduce((a, b) => a + b, 0)
    // 物流站每秒 `passive` × 2 座，30 秒（整数批次入账，允许差一个批次）。
    const expected = TIERS.logistics.supply!.passive * 2 * 30
    expect(Math.abs(gained - expected)).toBeLessThanOrEqual(ECONOMY.passiveBatch)
    // 战斗阶段（集结、出击）暂停。
    sim.debugAssaultNow()
    run(sim, 30, () => sim.state.commander.phase === 'muster')
    expect(sim.state.commander.phase).toBe('muster')
    const mark = sim.state.income.passive
    run(sim, 10)
    expect(sim.state.income.passive).toBe(mark)
  })

  it('补给站被打垮就停产（被动收入不再累计），重建后恢复', () => {
    const sim = startAct(new DefenseSim(PADS))
    place(sim, TP['depot-1'], 'shed')
    const tower = sim.state.towers.get(TP['depot-1'])!
    tower.state = 'ruin'
    tower.hp = 0
    run(sim, 30)
    expect(sim.state.income.passive).toBe(0)
    sim.state.coins = 500
    expect(sim.rebuild(TP['depot-1']).ok).toBe(true)
    run(sim, 40)
    expect(sim.state.income.passive).toBeGreaterThan(0)
  })
})

describe('整备期', () => {
  it('开局在整备期：母船待命、没有倒计时；点「启航」才进入第一幕巡航；整备期内可建造 / 升级 / 拆除', () => {
    const sim = new DefenseSim(PADS)
    expect(sim.state.commander.phase).toBe('prep')
    const m = { ...sim.state.mothership }
    run(sim, 120)
    expect(sim.state.commander.phase).toBe('prep')
    expect(sim.state.commander.timer).toBe(0)
    expect(sim.state.mothership.s).toBe(m.s)
    expect(sim.build(TP['bay-1']).ok).toBe(true)
    expect(sim.upgrade(TP['bay-1']).ok).toBe(true)
    sim.state.towers.get(TP['bay-1'])!.hp -= 20
    expect(sim.repair(TP['bay-1']).ok).toBe(true)
    expect(sim.sell(TP['bay-1']).ok).toBe(true)
    expect(sim.hurry().ok).toBe(false)
    expect(sim.startAct().ok).toBe(true)
    expect(sim.state.commander).toMatchObject({ phase: 'cruise', timer: ECONOMY.startCruise })
    expect(sim.startAct().ok).toBe(false)
  })

  it('过幕之后回到整备期，启航才开始下一幕；测试台跳幕直接开始，不进整备期', () => {
    const sim = startAct(new DefenseSim(PADS))
    sim.state.commander.assault = 4
    sim.state.commander.phase = 'assault'
    sim.step(0.1)
    expect(sim.state.commander).toMatchObject({ phase: 'prep', act: 2, assault: 0 })
    expect(sim.drainEvents().some((e) => e.type === 'commander' && e.phase === 'prep')).toBe(true)
    run(sim, 60)
    expect(sim.state.commander.phase).toBe('prep')
    sim.startAct()
    expect(sim.state.commander.phase).toBe('cruise')
    sim.debugJump(3)
    expect(sim.state.commander.phase).toBe('cruise')
    const fresh = new DefenseSim(PADS)
    fresh.debugJump(2)
    expect(fresh.state.commander.phase).toBe('cruise')
  })

  it('整备期暂停收入、刷包、打捞：有补给站与码头也没有进账', () => {
    const sim = new DefenseSim(PADS)
    place(sim, TP['depot-1'], 'shed')
    place(sim, 'dock-1', 'pier')
    const coins = sim.state.coins
    run(sim, 200)
    expect(sim.state.coins).toBe(coins)
    expect(sim.state.logistics.packs).toHaveLength(0)
    expect(sim.state.logistics.boats.every((b) => b.mode === 'docked')).toBe(true)
    expect(sim.state.logistics.cars.every((c) => c.mode === 'home')).toBe(true)
  })
})

describe('巡逻艇与打捞', () => {
  it('码头一级一艘、二级两艘、三级三艘；沿水路出海捞沉船点，满载或返航时回码头结算（飘字事件 + 钱包）', () => {
    expect([TIERS.pier, TIERS.shipyard, TIERS.portoffice].map((t) => t.harbor!.boats)).toEqual([
      1, 2, 3,
    ])
    const sim = startAct(new DefenseSim(PADS))
    place(sim, 'dock-1', 'pier')
    run(sim, 0.1)
    expect(sim.state.logistics.boats).toHaveLength(1)
    const boat = sim.state.logistics.boats[0]!
    const dockWater = sim.ground.dockWater['dock-1']!
    expect(Math.hypot(boat.x - dockWater[0], boat.z - dockWater[1])).toBeLessThan(1)
    const coins = sim.state.coins
    const events: DefenseEvent[] = []
    let sawOut = false,
      onWater = true
    for (let i = 0; i < 20 * 200 && !incomeOf(events, 'salvage').length; i++) {
      sim.step(0.05)
      events.push(...sim.drainEvents())
      if (boat.mode === 'out') sawOut = true
      // 沿水面走：始终离陆地 / 礁石有距离。
      if (sim.map.clearance(boat.x, boat.z) < 1) onWater = false
    }
    expect(sawOut).toBe(true)
    expect(onWater).toBe(true)
    const paid = incomeOf(events, 'salvage')
    expect(paid).toHaveLength(1)
    expect(paid[0]).toBeGreaterThanOrEqual(ECONOMY.wreck.value[0])
    expect(sim.state.coins).toBe(coins + paid[0]!)
    expect(boat.mode).toBe('docked')
    expect(boat.cargo).toHaveLength(0)
    // 沉船点每幕只捞一次：捞过的点标记 done，不再激活。
    expect(sim.state.logistics.wrecks.filter((w) => w.done).length).toBeGreaterThanOrEqual(1)
  })

  it('一艘艇一次最多带 3 件，满载就回码头', () => {
    const sim = startAct(new DefenseSim(PADS))
    place(sim, 'dock-1', 'pier')
    // 满地都是战利品箱：艇装满 3 件就返航，结算的是 3 件的总价值。
    const near = sim.ground.dockWater['dock-1']!
    for (let i = 0; i < 6; i++)
      sim.state.logistics.crates.push({
        id: 100 + i,
        x: near[0] - 6 - i * 3,
        z: near[1] + (i % 2) * 4,
        value: 10 + i,
        age: 0,
        claimedBy: '',
      })
    sim.state.logistics.wrecks.forEach((w) => (w.done = true))
    const events: DefenseEvent[] = []
    let maxCargo = 0
    for (let i = 0; i < 20 * 120 && !incomeOf(events, 'salvage').length; i++) {
      sim.step(0.05)
      events.push(...sim.drainEvents())
      maxCargo = Math.max(maxCargo, sim.state.logistics.boats[0]!.cargo.length)
    }
    expect(maxCargo).toBe(3)
    expect(incomeOf(events, 'salvage')).toHaveLength(1)
  })

  it('战斗期间艇不出海：集结 / 出击阶段停在码头；离集结 8 秒内返航', () => {
    const sim = startAct(new DefenseSim(PADS))
    place(sim, 'dock-1', 'pier')
    const boat = () => sim.state.logistics.boats[0]!
    run(sim, 20, () => boat().mode === 'out')
    expect(boat().mode).toBe('out')
    // 让母船立刻到位、马上集结：艇必须返航。
    sim.debugAssaultNow()
    run(sim, 2)
    expect(['return', 'docked']).toContain(boat().mode)
    run(sim, 120, () => sim.state.commander.phase === 'muster')
    run(sim, 90, () => boat().mode === 'docked')
    expect(boat().mode).toBe('docked')
    // 集结与出击阶段一直在码头里。
    let leftDock = false
    for (let i = 0; i < 20 * 60 && ['muster', 'assault'].includes(sim.state.commander.phase); i++) {
      sim.step(0.05)
      if (boat().mode !== 'docked') leftDock = true
    }
    expect(leftDock).toBe(false)
  })

  it('码头被打垮：艇消失（货随之丢掉），占用的箱子 / 沉船点释放', () => {
    const sim = startAct(new DefenseSim(PADS))
    place(sim, 'dock-1', 'pier')
    run(sim, 20, () => sim.state.logistics.boats[0]?.mode === 'out')
    expect(sim.state.logistics.wrecks.some((w) => w.claimedBy !== '')).toBe(true)
    sim.state.towers.get('dock-1')!.state = 'ruin'
    sim.state.towers.get('dock-1')!.hp = 0
    run(sim, 0.1)
    expect(sim.state.logistics.boats).toHaveLength(0)
    expect(sim.state.logistics.wrecks.every((w) => w.claimedBy === '')).toBe(true)
  })

  it('战利品箱：运输船必出、炮艇约六成、其余约两成半；价值是赏金的 40–60%；箱子 N 秒后消失', () => {
    const st = freshLogistics(new DefenseSim(PADS).ground)
    const rate = (kind: EnemyKind) => {
      let n = 0
      for (let id = 1; id <= 1000; id++) {
        const crate = dropLoot(st, id, kind, ENEMIES[kind].bounty, 0, 0)
        if (crate) {
          n++
          expect(crate.value).toBeGreaterThanOrEqual(Math.round(ENEMIES[kind].bounty * 0.4))
          expect(crate.value).toBeLessThanOrEqual(Math.round(ENEMIES[kind].bounty * 0.6))
        }
      }
      return n / 1000
    }
    expect(rate('transport')).toBe(1)
    expect(rate('gunboat')).toBeGreaterThan(0.5)
    expect(rate('gunboat')).toBeLessThan(0.7)
    expect(rate('skiff')).toBeGreaterThan(0.18)
    expect(rate('skiff')).toBeLessThan(0.32)
    // 确定性：同一艘船永远得到同样的结果。
    const a = dropLoot(freshLogistics(new DefenseSim(PADS).ground), 41, 'gunboat', 18, 1, 2)
    const b = dropLoot(freshLogistics(new DefenseSim(PADS).ground), 41, 'gunboat', 18, 1, 2)
    expect(a).toEqual(b)
  })

  it('击沉的海盗船在沉没处留下箱子（运输船必出）；箱子过期消失', () => {
    const sim = startAct(new DefenseSim(PADS))
    const route = buildRoute('loot-test', [
      [20, 100],
      [21, 100],
    ])
    sim.state.enemies.push({
      id: 31,
      kind: 'transport',
      route,
      s: 0,
      hp: 1,
      maxHp: 1,
      speed: 0,
      lat: 0,
      phase: 0,
      landed: false,
      landTimer: 99,
      flash: 0,
      alive: true,
      sink: 0,
      gunCooldown: 99,
      role: 'assault',
      prong: 0,
      wait: 0,
    } satisfies Enemy)
    const pose = enemyPose(sim.state.enemies[0]!)
    sim.state.shells.push({
      id: 9001,
      weapon: 'shell',
      damage: 999,
      splash: 0,
      targetEnemy: 31,
      ey: 0,
      sx: 0,
      sy: 0,
      sz: 0,
      ex: pose.x,
      ez: pose.z,
      t: 0,
      duration: 0.01,
    })
    const events = run(sim, 0.3)
    expect(incomeOf(events, 'bounty')).toEqual([ENEMIES.transport.bounty])
    const crate = sim.state.logistics.crates[0]!
    expect(crate).toBeDefined()
    expect(Math.hypot(crate.x - pose.x, crate.z - pose.z)).toBeLessThan(1e-6)
    expect(crate.value).toBeGreaterThanOrEqual(Math.round(ENEMIES.transport.bounty * 0.4))
    expect(crate.value).toBeLessThanOrEqual(Math.round(ENEMIES.transport.bounty * 0.6))
    // 箱子漂 `ECONOMY.loot.life` 秒后消失（无艇去捞）。
    crate.age = ECONOMY.loot.life - 0.01
    run(sim, 0.2)
    expect(sim.state.logistics.crates).toHaveLength(0)
  })

  it('沉船点：每次巡航补到 2–3 个，捞过的点本幕不再出现，换幕后重新开放', () => {
    const sim = new DefenseSim(PADS)
    const st = freshLogistics(sim.ground)
    const n = st.wrecks.length
    for (const total of [0, 1, 2, 3, 4, 5]) {
      st.wrecks.forEach((w) => (w.active = false))
      refreshWrecks(st, 1, total)
      const active = st.wrecks.filter((w) => w.active).length
      expect(active).toBeGreaterThanOrEqual(2)
      expect(active).toBeLessThanOrEqual(3)
    }
    // 全部捞完：本幕没有可刷的点；换到第二幕又都开放了。
    st.wrecks.forEach((w) => {
      w.active = false
      w.done = true
    })
    refreshWrecks(st, 1, 7)
    expect(st.wrecks.filter((w) => w.active)).toHaveLength(0)
    refreshWrecks(st, 2, 7)
    expect(st.wrecks.filter((w) => w.done)).toHaveLength(0)
    expect(st.wrecks.filter((w) => w.active).length).toBeGreaterThanOrEqual(2)
    expect(n).toBeGreaterThanOrEqual(6)
    for (const w of st.wrecks.filter((x) => x.active)) {
      expect(w.value).toBeGreaterThanOrEqual(ECONOMY.wreck.value[0])
      expect(w.value).toBeLessThanOrEqual(ECONOMY.wreck.value[1])
      expect(w.value).toBe(wreckValue(2, w.id))
    }
  })
})

describe('收入记账', () => {
  it('每一笔进账都发 income 事件，累计账等于钱包变化（加上花掉的与被抢的）', () => {
    const sim = startAct(new DefenseSim(PADS))
    const events: DefenseEvent[] = []
    let spent = 0
    const buy = (pad: string, chain: Parameters<DefenseSim['build']>[1]) => {
      const before = sim.state.coins
      if (sim.build(pad, chain).ok) spent += before - sim.state.coins
    }
    buy(TP['bay-1'], 'shot')
    buy(TP['bay-2'], 'artillery')
    buy(TP['coast-1'], 'shot')
    buy(TP['depot-1'], 'supply')
    buy('dock-1', 'harbor')
    sim.hurry()
    let stolen = 0
    for (let i = 0; i < 20 * 400 && sim.state.phase === 'play'; i++) {
      sim.step(0.05)
      for (const e of sim.drainEvents()) {
        events.push(e)
        if (e.type === 'raid') stolen += e.stolen
      }
      if (sim.state.commander.phase === 'prep') break
      // 点包（手动收取）也走同一个入口。
      const pack = sim.state.logistics.packs[0]
      if (pack && i % 400 === 0) sim.collectPack(pack.id)
    }
    const byEvent: Record<string, number> = {}
    for (const e of events)
      if (e.type === 'income') byEvent[e.source] = (byEvent[e.source] ?? 0) + e.amount
    for (const [source, amount] of Object.entries(byEvent))
      expect(sim.state.income[source as keyof typeof sim.state.income], source).toBe(amount)
    const total = Object.values(sim.state.income).reduce((a, b) => a + b, 0)
    expect(total).toBeGreaterThan(0)
    expect(sim.state.coins).toBe(START_COINS - spent - stolen + total)
  })

  it('零登陆加成：一艘都没让登岸才有，计入战斗来源', () => {
    const run1 = (landings: number) => {
      const sim = startAct(new DefenseSim(PADS))
      sim.state.commander.landings = landings
      sim.state.commander.phase = 'assault'
      sim.state.commander.prongs = []
      sim.step(0.1)
      return sim
    }
    const clean = run1(0)
    expect(clean.state.income.zeroLanding).toBe(ECONOMY.zeroLanding[0] + ECONOMY.zeroLanding[1] * 1)
    expect(clean.state.income.assault).toBeGreaterThan(0)
    expect(run1(2).state.income.zeroLanding).toBe(0)
  })
})

describe('控制器：整备期、补给包命令与视图字段', () => {
  it('startAct / collectPack 命令；视图给出整备期标志、母船动向块与后勤概况', () => {
    const c = createDefenseController()
    expect(c.getView()).toMatchObject({
      prep: true,
      canStart: true,
      startLabel: '启航 · 开始第一幕 · 古代',
      fleet: { phaseName: '待命', gate: null, distance: 0, seconds: 0 },
    })
    expect(c.getView().status).toMatch(/整备中/)
    expect(c.getView().categories.map((x) => x.id)).toContain('logistics')
    const logistics = c.getView().categories.find((x) => x.id === 'logistics')!
    expect(logistics.label).toBe('后勤工程')
    expect(logistics.items.map((i) => i.chain)).toEqual(['supply', 'harbor', 'repair'])
    c.command({ type: 'startAct' })
    expect(c.getView()).toMatchObject({ prep: false, canStart: false, commander: 'cruise' })
    for (let i = 0; i < 20 * 30; i++) c.step(0.05)
    const view = c.getView()
    expect(view.fleet.phaseName).toBe('巡航')
    expect(view.fleet.seconds).toBeGreaterThan(0)
    expect(view.fleet.distance % 5).toBe(0)
    expect(Object.keys(view.logistics).sort()).toEqual(
      ['boats', 'cars', 'crates', 'depots', 'income', 'packs', 'passivePerSec', 'wrecks'].sort(),
    )
    // 位置类数据不在视图里，给渲染单独的访问器。
    expect(JSON.stringify(view)).not.toMatch(/"x":/)
    const units = c.getLogistics()
    for (let i = 0; i < 20 * 40 && !units.packs.length; i++) c.step(0.05)
    expect(units.packs.length).toBeGreaterThan(0)
    const coins = c.getView().coins
    const pack = units.packs[0]!
    c.command({ type: 'collectPack', id: pack.id })
    expect(c.getView().coins).toBe(coins + pack.value)
    c.command({ type: 'collectPack', id: pack.id })
    expect(c.getView().message).toMatch(/没了/)
    c.dispose()
  })

  it('补给棚能建在任意地面位，码头只能建在码头位；选错位类型被拒绝', () => {
    const c = createDefenseController()
    // 开局赠送的补给棚和小码头先拿掉，这条测的是“空位上建什么、选错位类型”。
    c.sim.state.towers.clear()
    c.command({ type: 'arm', chain: 'supply' })
    c.select(TP['depot-1'])
    expect(c.getView().selected).toMatchObject({
      status: 'ok',
      kindName: '补给棚',
      site: '空地',
    })
    c.select('dock-1') // 补给棚不能建在码头位上
    expect(c.getView().selected?.status).toBe('empty')
    c.command({ type: 'arm', chain: 'harbor' })
    c.select('dock-1')
    expect(c.getView().selected).toMatchObject({ status: 'ok', kindName: '小码头', site: '码头位' })
    c.select(TP['bay-1'])
    expect(c.getView().selected?.status).toBe('empty')
    c.dispose()
  })

  it('位置类字段每帧变化也不会让视图每帧重新发布', () => {
    const c = createDefenseController()
    c.command({ type: 'startAct' })
    // 放个补给站让车跑起来（车位置每子步都在变）。
    c.command({ type: 'arm', chain: 'supply' })
    c.select(TP['depot-1'])
    let published = 0
    c.subscribe(() => published++)
    published = 0
    // 10 秒、200 个子步，车在跑；发布节流 + 只在内容变化时发布，远少于步数。
    for (let i = 0; i < 200; i++) c.step(0.05)
    expect(published).toBeLessThan(40)
    c.dispose()
  })
})
