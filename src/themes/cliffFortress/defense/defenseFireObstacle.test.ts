import { describe, expect, it } from 'vitest'
import {
  CHAINS,
  ENEMIES,
  IGNITE,
  OBSTACLES,
  OBSTACLE_CHAIN,
  SMOKE_DROP,
  TIERS,
  canBuildOn,
  type ActId,
  type EnemyKind,
  type ObstacleKind,
  type TierId,
} from './defenseData'
import { PADS, groundPadById } from './defensePads'
import { SEA_SPOT_GAP, type SeaPadDef } from './defenseSeaPads'
import { DefenseSim, enemyPose, type Enemy } from './defenseSim'
import { place } from './defenseTestKit'
import { TP } from './defenseTestPads'
import { composeTacticSquad, freshCommander } from './pirateCommander'
import { buildRoute, routePose, type Route } from './routes'

/**
 * 1.18.3 R3 · 火与障碍：克制环 2（火攻）、4（海障与破障）、5（烟幕与侦察）。
 * 船都是手工摆的（不经指挥官），每个测试只看一条规则。
 */

const DT = 0.05

function boat(kind: EnemyKind, route: Route, s: number, id: number, hp = ENEMIES[kind].hp): Enemy {
  return {
    id,
    kind,
    route,
    s,
    hp,
    maxHp: hp,
    speed: ENEMIES[kind].speed,
    lat: 0,
    phase: 0,
    landed: false,
    landTimer: 100,
    flash: 0,
    alive: true,
    sink: 0,
    gunCooldown: 1e9,
    role: 'assault',
    prong: 0,
    wait: 0,
  }
}

/** 停在 bay-1 旁、不动的靶子（与 defenseCounter.test 的写法一致）。 */
function still(kind: EnemyKind, id: number): Enemy {
  const pad = groundPadById(TP['bay-1'])!
  const route = buildRoute(`still-${id}`, [
    [pad.x + 13, pad.z],
    [pad.x + 14, pad.z],
  ])
  return { ...boat(kind, route, 0, id, 1e5), speed: 0 }
}

/** 一座工事对着一组靶子打 `seconds` 秒，返回每个靶子掉的耐久。 */
function shoot(kind: TierId, enemies: Enemy[], seconds = 6): number[] {
  const sim = new DefenseSim(PADS)
  sim.state.commander.act = 3
  place(sim, TP['bay-1'], kind)
  sim.state.enemies.push(...enemies)
  for (let t = 0; t < seconds; t += DT) sim.step(DT)
  return enemies.map((e) => 1e5 - e.hp)
}

/** 海位所在走廊的航线，与海位在航线上的弧长。 */
function laneOf(sim: DefenseSim, pad: SeaPadDef): { route: Route; at: number } {
  const corridor = sim.map.corridors.find((c) => c.id === pad.corridor)!
  const route = buildRoute(corridor.id, corridor.points)
  let at = 0
  let best = Infinity
  for (let s = 0; s <= route.length; s += 0.5) {
    const p = routePose(route, s)
    const d = Math.hypot(p.x - pad.x, p.z - pad.z)
    if (d < best) {
      best = d
      at = s
    }
  }
  return { route, at }
}

/** 在海位上放一个海障（不扣钱、不看幕）。 */
function putObstacle(sim: DefenseSim, padId: string, kind: ObstacleKind): void {
  const def = OBSTACLES[kind]
  sim.state.obstacles.set(padId, { padId, kind, hp: def.hp, maxHp: def.hp, broken: false })
}

/** 一艘船从海位前 `back` 米出发，跑 `seconds` 秒；返回它越过海位后 `past` 米用了多久（没越过 = Infinity）。 */
function sail(
  sim: DefenseSim,
  pad: SeaPadDef,
  kind: EnemyKind,
  opts: { back?: number; past?: number; seconds?: number } = {},
): { enemy: Enemy; time: number } {
  const { back = 20, past = 12, seconds = 40 } = opts
  const { route, at } = laneOf(sim, pad)
  const enemy = boat(kind, route, at - back, 900 + sim.state.enemies.length)
  sim.state.enemies.push(enemy)
  let time = Infinity
  for (let t = 0; t < seconds; t += DT) {
    sim.step(DT)
    if (time === Infinity && enemy.s >= at + past) time = t
  }
  return { enemy, time }
}

const fresh = (act: ActId = 3): DefenseSim => {
  const sim = new DefenseSim(PADS)
  sim.state.commander.act = act
  return sim
}

describe('克制环 2 · 火攻链（R3.1）', () => {
  it('四级：火焰伤害、链内不变，逐级更强；第一幕两级、第二幕一级、第三幕一级；角楼与地面都能建', () => {
    const tiers = CHAINS.flame.tiers
    expect(tiers.map((t) => t.id)).toEqual(['firearrow', 'naphtha', 'hotshot', 'incendiary'])
    expect(tiers.map((t) => t.unlockAct)).toEqual([1, 1, 2, 3])
    for (const t of tiers) {
      expect(t.damageType).toBe('fire')
      expect(t.ignite, t.id).toBeTruthy()
    }
    for (let i = 1; i < tiers.length; i++) {
      expect(tiers[i]!.ignite!.dps).toBeGreaterThanOrEqual(tiers[i - 1]!.ignite!.dps)
      expect(tiers[i]!.range).toBeGreaterThanOrEqual(tiers[i - 1]!.range)
    }
    expect(canBuildOn('flame', 'tower')).toBe(true)
    expect(canBuildOn('flame', 'ground')).toBe(true)
    expect(canBuildOn('flame', 'sea')).toBe(false)
  })

  it('火克木盾：火矢台打盾牌弓船比箭塔疼；对铁甲（装甲运输船）比对木盾差', () => {
    const [fireOnShield] = shoot('firearrow', [still('longboat', 1)])
    const [arrowOnShield] = shoot('arrow', [still('longboat', 1)])
    const [fireOnIron] = shoot('firearrow', [still('transport', 1)])
    expect(fireOnShield!).toBeGreaterThan(arrowOnShield! * 1.5)
    expect(fireOnIron!).toBeLessThan(fireOnShield! * 0.5)
  })

  it('点燃：被打中的船在工事拆掉之后仍然持续掉血，几秒后熄灭', () => {
    const sim = fresh()
    place(sim, TP['bay-1'], 'naphtha')
    const target = still('longboat', 1)
    sim.state.enemies.push(target)
    for (let t = 0; t < 8 && !target.burning; t += DT) sim.step(DT)
    expect(target.burning).toBeGreaterThan(0)
    sim.state.towers.clear()
    sim.state.shells.length = 0
    const before = target.hp
    for (let t = 0; t < 1; t += DT) sim.step(DT)
    expect(target.hp).toBeLessThan(before)
    for (let t = 0; t < 8; t += DT) sim.step(DT)
    expect(target.burning).toBe(0)
    const out = target.hp
    for (let t = 0; t < 1; t += DT) sim.step(DT)
    expect(target.hp).toBe(out)
  })

  it('海盗的火点燃木构工事：烧着的几秒不开火；石构以上不吃', () => {
    const sim = fresh()
    const wood = TP['bay-1']
    const stone = TP['bay-2']
    place(sim, wood, 'arrow')
    place(sim, stone, 'musket')
    expect(TIERS.arrow.material).toBe('wood')
    expect(TIERS.musket.material).not.toBe('wood')
    const hurt = (sim as unknown as {
      damageTower(p: string, d: number, l: boolean, c: string, t: string): void
    }).damageTower.bind(sim)
    hurt(wood, 5, true, 'blast', 'fire')
    hurt(stone, 5, true, 'blast', 'fire')
    expect(sim.state.towers.get(wood)!.burning).toBe(IGNITE.towerSeconds)
    expect(sim.state.towers.get(stone)!.burning ?? 0).toBe(0)
    // 烧着的箭塔对着射程内的船也不开火（石构那座先拆掉，只看木构这座）。
    sim.state.towers.delete(stone)
    sim.state.enemies.push(still('skiff', 1))
    for (let t = 0; t < IGNITE.towerSeconds - 0.2; t += DT) sim.step(DT)
    expect(sim.state.enemies[0]!.hp).toBe(1e5)
    expect(sim.state.towers.get(wood)!.hp).toBeGreaterThanOrEqual(1)
  })
})

describe('海位（R3.2）', () => {
  it('每个开放的登陆口 3–4 个位：在水上、彼此隔开、落在自己那条走廊上；只建海障链', () => {
    const sim = fresh()
    for (const gate of sim.map.gates) {
      const pads = sim.seaPads.filter((p) => p.gate === gate.id)
      expect(pads.length, gate.id).toBeGreaterThanOrEqual(3)
      expect(pads.length, gate.id).toBeLessThanOrEqual(4)
      expect(new Set(pads.map((p) => p.corridor)).size).toBe(pads.length)
    }
    for (const pad of sim.seaPads) {
      expect(sim.map.clearance(pad.x, pad.z), pad.id).toBeGreaterThan(2)
      const { route, at } = laneOf(sim, pad)
      const p = routePose(route, at)
      expect(Math.hypot(p.x - pad.x, p.z - pad.z), pad.id).toBeLessThan(1)
      for (const other of sim.seaPads)
        if (other !== pad)
          expect(Math.hypot(other.x - pad.x, other.z - pad.z)).toBeGreaterThanOrEqual(SEA_SPOT_GAP)
      expect(sim.getPad(pad.id)).toBe(pad)
    }
    for (const chain of Object.keys(CHAINS) as (keyof typeof CHAINS)[])
      expect(canBuildOn(chain, 'sea'), chain).toBe(chain === 'obstacle')
  })

  it('建造、升级、修理、重建、拆除：价格按累计投入；水雷补雷只按自己的价钱', () => {
    const sim = fresh()
    const pad = sim.seaPads[0]!.id
    sim.state.coins = 1000
    expect(sim.build(pad, 'obstacle').ok).toBe(true)
    expect(sim.state.coins).toBe(1000 - OBSTACLES.stakes.cost)
    expect(sim.build(pad, 'obstacle').ok).toBe(false)
    for (const kind of OBSTACLE_CHAIN.slice(1)) {
      expect(sim.upgrade(pad).ok).toBe(true)
      expect(sim.state.obstacles.get(pad)!.kind).toBe(kind)
    }
    expect(sim.upgrade(pad).ok).toBe(false)
    const invested = OBSTACLE_CHAIN.reduce((n, k) => n + OBSTACLES[k].cost, 0)
    expect(sim.sellRefund(pad)).toBe(Math.round(invested * 0.7))
    const o = sim.state.obstacles.get(pad)!
    o.hp = o.maxHp / 2
    expect(sim.repairCost(pad)).toBeGreaterThan(0)
    expect(sim.repair(pad).ok).toBe(true)
    expect(o.hp).toBe(o.maxHp)
    o.hp = 0
    o.broken = true
    expect(sim.rebuildCost(pad)).toBe(Math.round(OBSTACLES.smartmine.cost * 0.6))
    expect(sim.rebuild(pad).ok).toBe(true)
    expect(o.broken).toBe(false)
    const coins = sim.state.coins
    expect(sim.sell(pad).ok).toBe(true)
    expect(sim.state.coins).toBe(coins + Math.round(invested * 0.7))
    expect(sim.state.obstacles.has(pad)).toBe(false)
  })

  it('按幕解锁：第一幕只有暗桩，第二幕起铁索、水雷，第三幕感应水雷', () => {
    const sim = fresh(1)
    const pad = sim.seaPads[0]!.id
    sim.state.coins = 1000
    expect(sim.build(pad, 'obstacle').ok).toBe(true)
    expect(sim.upgrade(pad).ok).toBe(false)
    sim.state.commander.act = 2
    expect(sim.upgrade(pad).ok).toBe(true)
    expect(sim.upgrade(pad).ok).toBe(true)
    expect(sim.upgrade(pad).ok).toBe(false)
    sim.state.commander.act = 3
    expect(sim.upgrade(pad).ok).toBe(true)
  })

  it('存档：海障进检查点（可选字段），砸坏的也存；旧存档没有这个字段照样读；坏数据只丢海障', () => {
    const sim = fresh(2)
    const [a, b] = sim.seaPads
    putObstacle(sim, a!.id, 'chain')
    putObstacle(sim, b!.id, 'stakes')
    sim.state.obstacles.get(b!.id)!.hp = 0
    sim.state.obstacles.get(b!.id)!.broken = true
    const save = sim.save()
    expect(save.obstacles).toHaveLength(2)
    const back = new DefenseSim(PADS)
    expect(back.restore(JSON.parse(JSON.stringify(save)))).toBe(true)
    expect(back.state.obstacles.get(a!.id)).toMatchObject({ kind: 'chain', broken: false })
    expect(back.state.obstacles.get(b!.id)).toMatchObject({ kind: 'stakes', broken: true, hp: 0 })
    const old: Partial<typeof save> = structuredClone(save)
    delete old.obstacles
    expect(back.restore(old)).toBe(true)
    expect(back.state.obstacles.size).toBe(0)
    // 第二幕存档里出现第三幕的感应水雷：整项丢掉，存档本身仍然有效。
    const bad = { ...save, obstacles: [{ padId: a!.id, kind: 'smartmine', hp: 50, broken: false }] }
    expect(back.restore(bad)).toBe(true)
    expect(back.state.obstacles.size).toBe(0)
    // 海障不能放在地面位上。
    const offSea = { ...save, obstacles: [{ padId: TP['bay-1'], kind: 'stakes', hp: 50, broken: false }] }
    expect(back.restore(offSea)).toBe(true)
    expect(back.state.obstacles.size).toBe(0)
  })
})

describe('克制环 4 · 海障与破障（R3.3 / R3.4）', () => {
  it('暗桩：划艇穿过更慢、掉一些血但不会被单独磨死；铁甲船几乎无伤', () => {
    const open = fresh()
    const pad = open.seaPads[0]!
    const free = sail(open, pad, 'skiff')
    const staked = fresh()
    putObstacle(staked, pad.id, 'stakes')
    const slowed = sail(staked, pad, 'skiff')
    expect(slowed.time).toBeGreaterThan(free.time * 1.2)
    expect(slowed.enemy.alive).toBe(true)
    expect(slowed.enemy.hp).toBeLessThan(ENEMIES.skiff.hp)
    expect(slowed.enemy.hp).toBeGreaterThan(ENEMIES.skiff.hp * 0.3)
    const iron = fresh()
    putObstacle(iron, pad.id, 'stakes')
    const t = sail(iron, pad, 'transport')
    expect(ENEMIES.transport.hp - t.enemy.hp).toBeLessThan(ENEMIES.skiff.hp - slowed.enemy.hp)
  })

  it('拦海铁索：大船被拦住、啃断之前过不去；小船照样钻过去', () => {
    const sim = fresh()
    const pad = sim.seaPads[0]!
    putObstacle(sim, pad.id, 'chain')
    const big = sail(sim, pad, 'transport', { seconds: 12 })
    expect(big.time).toBe(Infinity)
    expect(sim.state.obstacles.get(pad.id)!.hp).toBeLessThan(OBSTACLES.chain.hp)
    const small = fresh()
    putObstacle(small, pad.id, 'chain')
    const skiff = sail(small, pad, 'skiff')
    const open = sail(fresh(), pad, 'skiff')
    expect(skiff.time).toBeCloseTo(open.time, 1)
    // 啃断：给够时间大船总能过去（进攻不会被永久卡死）。
    const late = fresh()
    putObstacle(late, pad.id, 'chain')
    const through = sail(late, pad, 'transport', { seconds: 60 })
    expect(through.time).toBeLessThan(Infinity)
    expect(late.state.obstacles.get(pad.id)!.broken).toBe(true)
  })

  it('水雷：碰上就炸一次然后报废；感应水雷放过小艇，只炸大船', () => {
    const sim = fresh()
    const pad = sim.seaPads[0]!
    putObstacle(sim, pad.id, 'mine')
    const hit = sail(sim, pad, 'longboat')
    expect(hit.enemy.hp).toBeLessThanOrEqual(ENEMIES.longboat.hp - OBSTACLES.mine.blast!.damage + 1)
    expect(sim.state.obstacles.get(pad.id)!.broken).toBe(true)
    expect(sim.drainEvents().some((e) => e.type === 'obstacleBroken' && e.padId === pad.id)).toBe(true)

    const smart = fresh()
    putObstacle(smart, pad.id, 'smartmine')
    const skiff = sail(smart, pad, 'skiff')
    expect(skiff.enemy.hp).toBeGreaterThan(ENEMIES.skiff.hp * 0.9)
    expect(smart.state.obstacles.get(pad.id)!.broken).toBe(false)
    const transport = sail(smart, pad, 'transport')
    expect(transport.enemy.hp).toBeLessThan(ENEMIES.transport.hp * 0.5)
    expect(smart.state.obstacles.get(pad.id)!.broken).toBe(true)
  })

  it('撞角船撞开暗桩后撤离（不上岸）；破障艇剪断铁索、排水雷不被炸；撞角船碰上水雷照样挨炸', () => {
    const sim = fresh()
    const pad = sim.seaPads[0]!
    putObstacle(sim, pad.id, 'stakes')
    const ram = sail(sim, pad, 'ram', { seconds: 30 })
    expect(sim.state.obstacles.get(pad.id)!.broken).toBe(true)
    expect(ram.enemy.fleeing).toBe(true)
    expect(ram.enemy.landed).toBe(false)

    for (const kind of ['chain', 'mine'] as const) {
      const s = fresh()
      putObstacle(s, pad.id, kind)
      const sapper = sail(s, pad, 'sapper', { seconds: 30 })
      expect(s.state.obstacles.get(pad.id)!.broken, kind).toBe(true)
      expect(sapper.enemy.hp, kind).toBe(ENEMIES.sapper.hp)
      expect(sapper.enemy.fleeing, kind).toBe(true)
    }

    const mined = fresh()
    putObstacle(mined, pad.id, 'mine')
    const rammed = sail(mined, pad, 'ram', { seconds: 30 })
    expect(rammed.enemy.hp).toBeLessThan(ENEMIES.ram.hp)
  })

  it('射击链优先打破障艇（轻型），不先打更靠前的盾牌弓船', () => {
    const sapper = still('sapper', 1)
    const longboat = still('longboat', 2)
    longboat.s = 0.9
    const [onSapper, onLongboat] = shoot('arrow', [sapper, longboat], 4)
    expect(onSapper!).toBeGreaterThan(0)
    expect(onLongboat!).toBe(0)
  })

  it('破桩战术：撞角船（第二幕起加破障艇）用额外点数，不占母船甲板的小船位', () => {
    const c1 = { ...freshCommander(), act: 1 as ActId, assault: 1 }
    const squad1 = composeTacticSquad(c1, 30, 4, ['breach'])
    expect(squad1).toContain('ram')
    expect(squad1).not.toContain('sapper')
    expect(squad1.filter((k) => !ENEMIES[k].noSlot).length).toBeLessThanOrEqual(4)
    const c2 = { ...freshCommander(), act: 2 as ActId, assault: 1 }
    const squad2 = composeTacticSquad(c2, 40, 4, ['breach'])
    expect(squad2).toContain('ram')
    expect(squad2).toContain('sapper')
    const plain = composeTacticSquad(c2, 40, 4, ['swarm'])
    expect(squad2.filter((k) => !ENEMIES[k].noSlot)).toEqual(plain)
  })
})

describe('克制环 5 · 烟幕与侦察（R3.4）', () => {
  it('烟幕船开到走廊靠岸段放一次烟，然后掉头走（不上岸）', () => {
    const sim = fresh()
    const pad = sim.seaPads[0]!
    const { route } = laneOf(sim, pad)
    const smoker = boat('smokeboat', route, route.length * SMOKE_DROP - 6, 1)
    sim.state.enemies.push(smoker)
    for (let t = 0; t < 6; t += DT) sim.step(DT)
    expect(sim.state.smokes).toHaveLength(1)
    expect(smoker.fleeing).toBe(true)
    expect(smoker.landed).toBe(false)
    const at = routePose(route, route.length * SMOKE_DROP)
    expect(Math.hypot(sim.state.smokes[0]!.x - at.x, sim.state.smokes[0]!.z - at.z)).toBeLessThan(1)
    // 烟会散。
    for (let t = 0; t < ENEMIES.smokeboat.smoke!.linger + 1; t += DT) sim.step(DT)
    expect(sim.state.smokes).toHaveLength(0)
  })

  it('烟里的船不能被索敌；侦察工事的光环够得着烟就看穿它', () => {
    const run = (recon: boolean) => {
      const sim = fresh()
      place(sim, TP['bay-1'], 'arrow')
      if (recon) place(sim, TP['bay-2'], 'beacon')
      const target = still('skiff', 1)
      sim.state.enemies.push(target)
      const p = enemyPose(target)
      sim.state.smokes.push({ x: p.x, z: p.z, radius: 10, life: 30, revealed: false })
      for (let t = 0; t < 4; t += DT) sim.step(DT)
      return { hit: 1e5 - target.hp, revealed: sim.state.smokes[0]!.revealed }
    }
    const hidden = run(false)
    expect(hidden.revealed).toBe(false)
    expect(hidden.hit).toBe(0)
    const seen = run(true)
    expect(seen.revealed).toBe(true)
    expect(seen.hit).toBeGreaterThan(0)
  })

  it('烟幕突击：烟幕船也用额外点数；烟只遮海面船', () => {
    const c = { ...freshCommander(), act: 2 as ActId, assault: 1 }
    const squad = composeTacticSquad(c, 40, 4, ['smoke'])
    expect(squad).toContain('smokeboat')
    expect(ENEMIES.smokeboat.noSlot).toBe(true)
    expect(ENEMIES.smokeboat.domain).toBe('surface')
  })
})
