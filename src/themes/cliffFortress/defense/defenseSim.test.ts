import { describe, expect, it } from 'vitest'
import { ACTS, ARROW, COMMANDER, CORE, START_COINS, TOWERS, type TowerKind } from './defenseData'
import { CORE_POSITION, PADS } from './defensePads'
import { DefenseSim, enemyPose, type Enemy } from './defenseSim'
import { buildRoute } from './routes'
import { CLIFF_LAYOUT, containsPoint, shoreDistance } from '../cliffFortressTerrain'

/**
 * 三种「玩家」跑完整战役（无头、确定性）：
 * - none：一座都不建。
 * - arrows：只造箭塔，按登陆口轮流铺，不升级。
 * - smart：看母船的目标登陆口布防，按时代挑最强工事，钱多了升级，废墟先重建。
 */
function playCampaign(strategy: 'none' | 'arrows' | 'smart', limitSeconds = 3600) {
  const sim = new DefenseSim(PADS)
  const near = (gid: string) => {
    const g = sim.map.gates.find((x) => x.id === gid)!
    return PADS.filter((p) => Math.hypot(g.x - p.x, g.z - p.z) < 26).sort(
      (a, b) => Math.hypot(g.x - a.x, g.z - a.z) - Math.hypot(g.x - b.x, g.z - b.z),
    )
  }
  let t = 0
  for (; t < limitSeconds && sim.state.phase === 'play'; t += 0.05) {
    if (strategy !== 'none') {
      const c = sim.state.commander
      const kinds: TowerKind[] =
        strategy === 'smart'
          ? (['cannon', 'ballista', 'arrow'] as TowerKind[]).filter(
              (k) => TOWERS[k].unlockAct <= sim.act,
            )
          : ['arrow']
      for (const tower of sim.state.towers.values())
        if (tower.state === 'ruin') sim.rebuild(tower.padId)
      const count = (gid: string) => near(gid).filter((p) => sim.state.towers.has(p.id)).length
      const targets = new Set(c.prongs.map((p) => p.gate))
      const order = sim.map.gates
        .filter((g) => g.act <= sim.act)
        .sort(
          (a, b) =>
            (targets.has(a.id) ? -100 : 0) +
            count(a.id) -
            ((targets.has(b.id) ? -100 : 0) + count(b.id)),
        )
      let built = false
      for (const g of order) {
        const free = near(g.id).find((p) => !sim.state.towers.has(p.id))
        if (!free) continue
        if (strategy === 'smart' && count(g.id) >= 3 && !targets.has(g.id)) continue
        for (const k of kinds)
          if (sim.build(free.id, k).ok) {
            built = true
            break
          }
        break
      }
      if (!built && strategy === 'smart')
        for (const gid of targets)
          for (const p of near(gid)) if (sim.state.towers.has(p.id) && sim.upgrade(p.id).ok) break
    }
    sim.step(0.05)
  }
  return { sim, seconds: t }
}

describe('炮位数据', () => {
  it('17 个炮位（湾岸 3、东岸 6、灯塔 2、要塞六角楼 6），id 不重复，全部落在陆地上', () => {
    expect(PADS).toHaveLength(17)
    expect(PADS.filter((p) => p.zone === 'fort')).toHaveLength(6)
    expect(new Set(PADS.map((p) => p.id)).size).toBe(17)
    for (const pad of PADS) {
      const onLand =
        containsPoint(pad.x, pad.z, CLIFF_LAYOUT.main) ||
        containsPoint(pad.x, pad.z, CLIFF_LAYOUT.fort)
      expect(onLand, pad.id).toBe(true)
      if (pad.zone !== 'fort') expect(shoreDistance(pad.x, pad.z), pad.id).toBeGreaterThan(1.5)
      if (pad.zone === 'fort') expect(pad.lift, pad.id).toBeGreaterThan(5)
      else expect(pad.lift ?? 0, pad.id).toBe(0)
    }
    expect(containsPoint(CORE_POSITION[0], CORE_POSITION[1], CLIFF_LAYOUT.fort)).toBe(true)
  })

  it('每个登陆口都有至少两个炮位够得着（箭塔射程）', () => {
    const sim = new DefenseSim(PADS)
    for (const g of sim.map.gates) {
      const reach = PADS.filter((p) => Math.hypot(p.x - g.x, p.z - g.z) <= ARROW.range)
      expect(reach.length, g.id).toBeGreaterThanOrEqual(2)
    }
  })
})

describe('指令与经济', () => {
  it('建造扣钱、重复建造、钱不够、没解锁都被拒绝', () => {
    const sim = new DefenseSim(PADS)
    expect(sim.build('bay-1')).toEqual({ ok: true })
    expect(sim.state.coins).toBe(START_COINS - ARROW.cost)
    expect(sim.build('bay-1').ok).toBe(false)
    expect(sim.build('bay-2', 'cannon')).toMatchObject({ ok: false, reason: '第二幕解锁岸防炮' })
    sim.state.coins = 10
    expect(sim.build('bay-3').ok).toBe(false)
    expect(sim.build('nope').ok).toBe(false)
  })

  it('拆除按累计投入退 70%；巡航时迎战按剩余秒数给金币，之后不能再迎战', () => {
    const sim = new DefenseSim(PADS)
    sim.build('bay-1')
    const before = sim.state.coins
    sim.sell('bay-1')
    expect(sim.state.coins).toBe(before + Math.round(ARROW.cost * 0.7))
    const coins = sim.state.coins
    const bonus = sim.hurryBonus()
    expect(bonus).toBeGreaterThan(0)
    expect(sim.hurry().ok).toBe(true)
    expect(sim.state.coins).toBe(coins + bonus)
    expect(sim.hurry().ok).toBe(false)
  })
})

describe('母船战役流程', () => {
  it('确定性：同样的操作得到完全相同的结果', () => {
    const run = () => {
      const { sim } = playCampaign('smart', 300)
      return JSON.stringify({
        coins: sim.state.coins,
        core: sim.state.coreHp,
        c: sim.state.commander,
        m: sim.state.mothership,
        towers: [...sim.state.towers.values()],
        enemies: sim.state.enemies.map((e) => [e.id, e.kind, e.s, e.hp]),
      })
    }
    expect(run()).toBe(run())
  })

  it('一座工事都不建，第一幕第一次进攻就失守', () => {
    const { sim } = playCampaign('none')
    expect(sim.state.phase).toBe('over')
    expect(sim.progress()).toBe(10)
    expect(sim.state.coreHp).toBe(0)
  })

  it('只造一级箭塔撑不过第三幕（工事要跟着时代换）', () => {
    const { sim } = playCampaign('arrows')
    expect(sim.state.phase).toBe('over')
    expect(sim.act).toBeGreaterThanOrEqual(2)
    expect(sim.progress()).toBeLessThan(35)
  })

  it('认真布防能打穿三幕通关，整局 20–45 分钟', () => {
    const { sim, seconds } = playCampaign('smart')
    expect(sim.state.phase).toBe('victory')
    expect(seconds / 60).toBeGreaterThan(20)
    expect(seconds / 60).toBeLessThan(45)
    expect(sim.state.coreHp).toBeLessThanOrEqual(CORE.maxHp)
  })

  it('侦察船从母船出发、原路回到母船；进攻船从船舷边排队出发，各走偏移航线，一直在水上', () => {
    const sim = new DefenseSim(PADS)
    sim.hurry()
    const lats = new Set<number>()
    let scout: Enemy | undefined
    let shipAtScout: { x: number; z: number } | undefined
    let boat: Enemy | undefined
    let shipAtMuster: { x: number; z: number } | undefined
    let scoutBack = false
    for (let i = 0; i < 20 * 300 && sim.state.commander.phase !== 'retreat'; i++) {
      sim.step(0.05)
      for (const ev of sim.drainEvents())
        if (ev.type === 'scout' && ev.result === 'back') scoutBack = true
      if (!scout) {
        scout = sim.state.enemies.find((e) => e.role === 'scout')
        if (scout) shipAtScout = sim.map.ringPoint(sim.state.mothership.s)
      }
      if (!boat) {
        boat = sim.state.enemies.find((e) => e.role === 'assault')
        if (boat) shipAtMuster = sim.map.ringPoint(sim.state.mothership.s)
      }
      for (const e of sim.state.enemies) {
        if (e.role === 'assault') lats.add(Math.round(e.lat * 10))
        const p = enemyPose(e)
        const land =
          containsPoint(p.x, p.z, CLIFF_LAYOUT.main) || containsPoint(p.x, p.z, CLIFF_LAYOUT.fort)
        expect(land, `enemy ${e.id}`).toBe(false)
      }
      // 没有工事：让船自己登陆后清场，好走完一次进攻。
      if (sim.state.commander.phase === 'assault')
        for (const e of sim.state.enemies) if (e.landed) e.hp = 0
      for (const e of sim.state.enemies)
        if (e.alive && e.hp <= 0) {
          e.alive = false
          e.sink = 1
        }
    }
    expect(scout).toBeDefined()
    expect(scoutBack).toBe(true)
    const start = scout!.route.points[0]!
    expect(Math.hypot(start[0] - shipAtScout!.x, start[1] - shipAtScout!.z)).toBeLessThan(1)
    expect(boat).toBeDefined()
    const b0 = boat!.route.points[0]!
    expect(Math.hypot(b0[0] - shipAtMuster!.x, b0[1] - shipAtMuster!.z)).toBeLessThan(16)
    expect(lats.size).toBeGreaterThan(2)
  })

  it('击沉侦察船：拿赏金，这次进攻兵力减弱', () => {
    const sim = new DefenseSim(PADS)
    sim.hurry()
    for (let i = 0; i < 20 * 200 && !sim.state.enemies.some((e) => e.role === 'scout'); i++)
      sim.step(0.05)
    const scout = sim.state.enemies.find((e) => e.role === 'scout')!
    const coins = sim.state.coins
    // 模拟一发炮弹正中侦察船。
    sim.state.shells.push({
      id: 9999,
      weapon: 'shell',
      damage: 9999,
      splash: 0,
      targetEnemy: scout.id,
      ey: 0,
      sx: 0,
      sy: 0,
      sz: 0,
      ...((p) => ({ ex: p.x, ez: p.z }))(enemyPose(scout)),
      t: 0,
      duration: 0.01,
    })
    sim.step(0.1)
    expect(sim.state.commander.scout).toBe('lost')
    expect(sim.state.coins).toBe(coins + COMMANDER.scoutBounty)
    expect(sim.drainEvents().some((e) => e.type === 'scout' && e.result === 'lost')).toBe(true)
  })

  it('测试台：跳到第三幕总攻，立即出击，四路同时来袭', () => {
    const sim = new DefenseSim(PADS)
    sim.debugJump(3, ACTS[3].assaults)
    expect(sim.act).toBe(3)
    expect(sim.state.coins).toBeGreaterThanOrEqual(2600)
    expect(sim.state.mothership.escorts).toHaveLength(3)
    sim.debugAssaultNow()
    for (let i = 0; i < 20 * 120 && sim.state.commander.phase !== 'assault'; i++) sim.step(0.05)
    expect(sim.state.commander.phase).toBe('assault')
    expect(new Set(sim.state.commander.prongs.map((p) => p.gate)).size).toBe(4)
  })

  it('登陆成功的海盗留在岸上洗劫：扣防线耐久、抢金币，直到被击沉；击沉前这次进攻不算完', () => {
    const sim = new DefenseSim(PADS)
    sim.hurry()
    let landed: Enemy | undefined
    for (let i = 0; i < 20 * 200 && !landed; i++) {
      sim.step(0.05)
      landed = sim.state.enemies.find((e) => e.landed)
    }
    expect(landed).toBeDefined()
    const coins = sim.state.coins
    const hp = sim.state.coreHp
    for (let i = 0; i < 20 * 8; i++) sim.step(0.05)
    expect(sim.state.coreHp).toBeLessThan(hp)
    expect(sim.state.coins).toBeLessThan(coins)
    expect(sim.drainEvents().some((e) => e.type === 'raid')).toBe(true)
    expect(landed!.alive).toBe(true)
    expect(sim.state.commander.phase).toBe('assault')
  })

  it('武装渔船能把工事打成废墟，废墟按累计投入 60% 重建', () => {
    const sim = new DefenseSim(PADS)
    const pad = PADS.find((p) => p.id === 'fort-1')!
    sim.build(pad.id)
    const tower = sim.state.towers.get(pad.id)!
    tower.hp = 5
    const route = buildRoute('test', [
      [pad.x + 8, pad.z + 8],
      [pad.x + 9, pad.z + 9],
    ])
    sim.state.enemies.push({
      id: 999,
      kind: 'gunboat',
      route,
      s: 0,
      hp: 9999,
      maxHp: 9999,
      speed: 0,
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
    } satisfies Enemy)
    for (let i = 0; i < 20; i++) sim.step(0.05)
    expect(tower.state).toBe('ruin')
    expect(sim.drainEvents().some((e) => e.type === 'towerDown')).toBe(true)
    sim.state.coins = 100
    expect(sim.rebuild(pad.id)).toEqual({ ok: true })
    expect(sim.state.coins).toBe(100 - Math.round(ARROW.cost * 0.6))
    expect(tower.state).toBe('ok')
  })

  it('失守后 restart 回到第一幕，保留最远进度', () => {
    const sim = new DefenseSim(PADS)
    sim.state.best = 23
    sim.state.coreHp = 0
    sim.state.phase = 'over'
    sim.restart()
    expect(sim.state.phase).toBe('play')
    expect(sim.act).toBe(1)
    expect(sim.state.coins).toBe(START_COINS)
    expect(sim.state.best).toBe(23)
  })
})
