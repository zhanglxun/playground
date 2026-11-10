import { describe, expect, it } from 'vitest'
import { ACTS, COMMANDER, CORE, ENEMIES, START_COINS, TIERS } from './defenseData'
import { CORE_POSITION, PADS } from './defensePads'
import { DefenseSim, enemyPose, type Enemy } from './defenseSim'
import { buildRoute } from './routes'
import { incomeShares, playCampaign, startAct } from './defenseTestKit'
import { CLIFF_LAYOUT, containsPoint, shoreDistance } from '../cliffFortressTerrain'

describe('炮位数据', () => {
  it('炮位数据：6 个角楼、4 个补给站位、1 个码头位固定；岸上炮位与拦截位在编辑器里自由摆；id 不重复，全部落在陆地上', () => {
    expect(PADS.filter((p) => p.zone === 'fort')).toHaveLength(6)
    expect(new Set(PADS.map((p) => p.id)).size).toBe(PADS.length)
    expect(PADS.filter((p) => p.site === 'depot')).toHaveLength(4)
    expect(PADS.filter((p) => p.site === 'dock')).toHaveLength(1)
    // 岸上摆位数量由海防布局决定，这里只守住「三类位都有、够布防」的底线。
    expect(PADS.filter((p) => p.site === 'tower').length).toBeGreaterThanOrEqual(13)
    expect(PADS.filter((p) => p.site === 'high').length).toBeGreaterThanOrEqual(3)
    expect(PADS.filter((p) => p.site === 'block').length).toBeGreaterThanOrEqual(3)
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
      const reach = PADS.filter((p) => Math.hypot(p.x - g.x, p.z - g.z) <= TIERS.arrow.range)
      expect(reach.length, g.id).toBeGreaterThanOrEqual(2)
    }
  })
})

describe('指令与经济', () => {
  it('建造扣钱、重复建造、钱不够、没解锁都被拒绝', () => {
    const sim = new DefenseSim(PADS)
    expect(sim.build('bay-1')).toEqual({ ok: true })
    expect(sim.state.coins).toBe(START_COINS - TIERS.arrow.cost)
    expect(sim.build('bay-1').ok).toBe(false)
    expect(sim.build('bay-2', 'air')).toMatchObject({ ok: false, reason: '第三幕解锁瞭望台' })
    expect(sim.build('bay-2', 'works')).toMatchObject({
      ok: false,
      reason: '这类工事不能建在这个位上',
    })
    expect(sim.build('block-1', 'shot')).toMatchObject({ ok: false })
    expect(sim.build('bay-2', 'recon')).toMatchObject({ ok: false })
    sim.state.coins = 10
    expect(sim.build('bay-3').ok).toBe(false)
    expect(sim.build('nope').ok).toBe(false)
  })

  it('拆除按累计投入退 70%；巡航时迎战按剩余秒数给金币，之后不能再迎战；整备期不能迎战', () => {
    const sim = new DefenseSim(PADS)
    expect(sim.hurry()).toMatchObject({ ok: false })
    startAct(sim)
    sim.build('bay-1')
    const before = sim.state.coins
    sim.sell('bay-1')
    expect(sim.state.coins).toBe(before + Math.round(TIERS.arrow.cost * 0.7))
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

  it('只走一条链（射击链建塔 + 升级）也能撑过第二幕，但不会比认真布防更从容', () => {
    const { sim } = playCampaign('oneChain')
    expect(sim.progress()).toBeGreaterThanOrEqual(30)
    const kinds = new Set([...sim.state.towers.values()].map((t) => TIERS[t.kind].chain))
    expect([...kinds]).toEqual(['shot'])
    // 认真布防（下一条用例）通关；只走射击链到不了。
    expect(sim.state.phase).toBe('over')
  })

  it('只造后勤不造炮必败：后勤链不是刷钱机', () => {
    const { sim } = playCampaign('logisticsOnly')
    expect(sim.state.phase).toBe('over')
    expect(sim.progress()).toBeLessThan(20)
    expect(
      [...sim.state.towers.values()].every((t) =>
        ['supply', 'harbor'].includes(TIERS[t.kind].chain),
      ),
    ).toBe(true)
  })

  it('认真布防（含后勤）能打穿三幕通关：整局 25–42 分钟，防线剩余 ≥ 10', () => {
    const { sim, seconds } = playCampaign('smart')
    expect(sim.state.phase).toBe('victory')
    expect(seconds / 60).toBeGreaterThan(25)
    expect(seconds / 60).toBeLessThan(42)
    expect(sim.state.coreHp).toBeGreaterThanOrEqual(10)
    expect(sim.state.coreHp).toBeLessThanOrEqual(CORE.maxHp)
  })

  it('认真布防一局的收入结构：战斗 55–60%、被动 + 补给包 ≈ 20%、打捞 ≈ 20–25%（各 ±5 个百分点）', () => {
    const { sim } = playCampaign('smart')
    const share = incomeShares(sim)
    expect(share.combat).toBeGreaterThanOrEqual(0.5)
    expect(share.combat).toBeLessThanOrEqual(0.65)
    expect(share.passiveAndPack).toBeGreaterThanOrEqual(0.15)
    expect(share.passiveAndPack).toBeLessThanOrEqual(0.25)
    expect(share.salvage).toBeGreaterThanOrEqual(0.15)
    expect(share.salvage).toBeLessThanOrEqual(0.3)
  })

  it('认真布防整局：第一幕全是蜂群，第二幕三种战术各出现，第三幕有混用；母船舷炮只掉工事耐久', () => {
    const { sim } = playCampaign('smart')
    const events = sim.drainEvents()
    const tactics = events.flatMap((e) => (e.type === 'tactic' ? [e] : []))
    for (const e of tactics.filter((t) => t.act === 1)) expect(e.tactics).toEqual(['swarm'])
    const act2 = new Set(tactics.filter((t) => t.act === 2).flatMap((t) => t.tactics))
    expect([...act2].sort()).toEqual(['feint', 'fireship', 'suppress'])
    expect(tactics.some((t) => t.act === 3 && t.tactics.length >= 2)).toBe(true)
    expect(events.some((e) => e.type === 'broadside')).toBe(true)
    // 火船自爆（认真布防在火船靠近前就击沉它们）见 defenseTactics.test.ts；这里不再拿一级箭塔的玩家去赌它——
    // 总部改版后登陆兵护甲让箭塔在第三幕失效，但第二幕的火船仍会被箭塔全数击沉。
  })

  it('侦察船从母船出发、原路回到母船；进攻船从船舷边排队出发，各走偏移航线，一直在水上', () => {
    const sim = startAct(new DefenseSim(PADS))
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
        // 登陆兵在陆上行军，只有船必须一直在水上。
        if (!ENEMIES[e.kind].ground) expect(land, `enemy ${e.id}`).toBe(false)
      }
      // 没有工事：让船自己登陆后清场，好走完一次进攻。
      if (sim.state.commander.phase === 'assault')
        for (const e of sim.state.enemies) if (e.landed || ENEMIES[e.kind].ground) e.hp = 0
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
    const sim = startAct(new DefenseSim(PADS))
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

  it('测试台：跳到第三幕总攻，立即出击，两路同时来袭', () => {
    const sim = new DefenseSim(PADS)
    sim.debugJump(3, ACTS[3].assaults)
    expect(sim.act).toBe(3)
    expect(sim.state.coins).toBeGreaterThanOrEqual(2600)
    expect(sim.state.mothership.escorts).toHaveLength(1)
    sim.debugAssaultNow()
    for (let i = 0; i < 20 * 120 && sim.state.commander.phase !== 'assault'; i++) sim.step(0.05)
    expect(sim.state.commander.phase).toBe('assault')
    expect(new Set(sim.state.commander.prongs.map((p) => p.gate)).size).toBe(2)
  })

  it('船靠岸：留在泊位抢金币、不扣总部耐久，同时放出登陆兵；兵沿陆路走到总部才扣耐久；击沉前这次进攻不算完', () => {
    const sim = startAct(new DefenseSim(PADS))
    sim.hurry()
    let ship: Enemy | undefined
    for (let i = 0; i < 20 * 200 && !ship; i++) {
      sim.step(0.05)
      ship = sim.state.enemies.find((e) => e.landed && !ENEMIES[e.kind].ground)
    }
    expect(ship).toBeDefined()
    const coins = sim.state.coins
    const hp = sim.state.coreHp
    // 船在滩头洗劫：抢金币；总部耐久不动（兵还在路上）。
    for (let i = 0; i < 20 * 8; i++) sim.step(0.05)
    expect(sim.state.coins).toBeLessThan(coins)
    expect(sim.state.coreHp).toBe(hp)
    const marines = sim.state.enemies.filter((e) => e.kind === 'marine')
    expect(marines.length).toBeGreaterThanOrEqual(ENEMIES[ship!.kind].marines ?? 1)
    // 没有炮塔拦截：兵走完行军路线，到总部开始攻击。
    for (let i = 0; i < 20 * 150 && sim.state.coreHp === hp; i++) sim.step(0.05)
    expect(sim.state.coreHp).toBeLessThan(hp)
    const events = sim.drainEvents()
    expect(events.some((e) => e.type === 'raid' && e.hq === true)).toBe(true)
    expect(events.some((e) => e.type === 'raid' && !e.hq && e.stolen > 0)).toBe(true)
    expect(ship!.alive).toBe(true)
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
    expect(sim.state.coins).toBe(100 - Math.round(TIERS.arrow.cost * 0.6))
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
