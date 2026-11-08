import { describe, expect, it } from 'vitest'
import { ARROW, CANNON, CORE, LANES, START_COINS, waveGroups } from './defenseData'
import { CORE_POSITION, PADS } from './defensePads'
import { DefenseSim, enemyPose, lanePose, laneLength, type Enemy } from './defenseSim'
import { CLIFF_LAYOUT, containsPoint, shoreDistance } from '../cliffFortressTerrain'

/** 傻瓜玩家：有钱就在最前面的空炮位建岸防炮。 */
function autoplay(sim: DefenseSim, seconds: number, order: readonly string[]): void {
  for (let t = 0; t < seconds; t += 0.05) {
    for (const id of order) {
      const tower = sim.state.towers.get(id)
      if (!tower) sim.build(id)
      else if (tower.state === 'ruin') sim.rebuild(id)
    }
    sim.step(0.05)
  }
}

describe('炮位与航线数据', () => {
  it('15 个炮位（东岸 6、湾岸 3、要塞六角楼 6），id 不重复，全部落在陆地上且离岸不太近', () => {
    expect(PADS).toHaveLength(15)
    expect(PADS.filter((p) => p.zone === 'fort')).toHaveLength(6)
    expect(new Set(PADS.map((p) => p.id)).size).toBe(15)
    for (const pad of PADS) {
      const onLand =
        containsPoint(pad.x, pad.z, CLIFF_LAYOUT.main) ||
        containsPoint(pad.x, pad.z, CLIFF_LAYOUT.fort)
      expect(onLand, pad.id).toBe(true)
      // 要塞炮位在角楼上（角楼本就贴着礁岛边），不查离岸距离。
      if (pad.zone !== 'fort') expect(shoreDistance(pad.x, pad.z), pad.id).toBeGreaterThan(1.5)
      // 要塞炮位在角楼顶上，其余在地面。
      if (pad.zone === 'fort') expect(pad.lift, pad.id).toBeGreaterThan(5)
      else expect(pad.lift ?? 0, pad.id).toBe(0)
    }
  })

  it('航线不穿陆地', () => {
    for (const lane of LANES) {
      for (let s = 0; s < laneLength(lane.id); s += 1) {
        const { x, z } = lanePose(lane.id, s)
        const land =
          containsPoint(x, z, CLIFF_LAYOUT.main) ||
          containsPoint(x, z, CLIFF_LAYOUT.outer) ||
          containsPoint(x, z, CLIFF_LAYOUT.fort)
        expect(land, `${lane.id}@${s}`).toBe(false)
      }
    }
  })

  it('核心在要塞上；每个炮位至少能够到一条航线', () => {
    expect(containsPoint(CORE_POSITION[0], CORE_POSITION[1], CLIFF_LAYOUT.fort)).toBe(true)
    for (const pad of PADS) {
      let reach = false
      for (const lane of LANES)
        for (let s = 0; s < laneLength(lane.id); s += 1) {
          const p = lanePose(lane.id, s)
          if (Math.hypot(p.x - pad.x, p.z - pad.z) <= CANNON.range) reach = true
        }
      expect(reach, pad.id).toBe(true)
    }
  })

  it('两条航线的后 60 米处处在至少一座炮位的射程内，登陆点被至少三座覆盖', () => {
    for (const lane of LANES) {
      const total = laneLength(lane.id)
      const cover = (s: number) => {
        const p = lanePose(lane.id, s)
        return PADS.filter((pad) => Math.hypot(p.x - pad.x, p.z - pad.z) <= CANNON.range).length
      }
      for (let s = Math.max(0, total - 60); s <= total; s += 1)
        expect(cover(s), `${lane.id}@${Math.round(s)}`).toBeGreaterThanOrEqual(1)
      expect(cover(total), `${lane.id} 登陆点`).toBeGreaterThanOrEqual(3)
    }
  })

  it('船在航道里各走各的：横向偏移不同，且一直在水上', () => {
    const base = { lane: 'B' as const, phase: 0, s: 40 }
    const a = enemyPose({ ...base, lat: -2 })
    const b = enemyPose({ ...base, lat: 2 })
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(3)
    const sim = new DefenseSim(PADS)
    sim.startWave()
    const seen = new Set<number>()
    for (let i = 0; i < 20 * 40; i++) {
      sim.step(0.05)
      for (const e of sim.state.enemies) {
        seen.add(Math.round(e.lat * 10))
        const p = enemyPose(e)
        const land =
          containsPoint(p.x, p.z, CLIFF_LAYOUT.main) || containsPoint(p.x, p.z, CLIFF_LAYOUT.fort)
        expect(land, `enemy ${e.id}`).toBe(false)
      }
    }
    expect(seen.size).toBeGreaterThan(2)
  })

  it('lanePose 把越界的 s 夹到两端', () => {
    const end = LANES[0]!.points.at(-1)!
    const p = lanePose('B', 1e9)
    expect([p.x, p.z]).toEqual([end[0], end[1]])
  })

  it('波次编排：船数随波数增长，第 3 波起有弓船，第 6 波起才有火炮船', () => {
    const count = (n: number) => waveGroups(n).reduce((s, g) => s + g.count, 0)
    expect(count(5)).toBeGreaterThan(count(1))
    expect(waveGroups(2).some((g) => g.kind === 'gunboat')).toBe(false)
    expect(waveGroups(3).some((g) => g.kind === 'longboat')).toBe(true)
    expect(waveGroups(3).some((g) => g.kind === 'gunboat')).toBe(false)
    expect(waveGroups(6).some((g) => g.kind === 'gunboat')).toBe(true)
  })
})

describe('指令与经济', () => {
  it('建造扣钱、重复建造与钱不够都被拒绝', () => {
    const sim = new DefenseSim(PADS)
    expect(sim.build('bay-1')).toEqual({ ok: true })
    expect(sim.state.coins).toBe(START_COINS - ARROW.cost)
    expect(sim.build('bay-1').ok).toBe(false)
    expect(sim.build('bay-2')).toEqual({ ok: true })
    expect(sim.build('bay-3')).toEqual({ ok: true })
    expect(sim.build('coast-1').ok).toBe(true)
    expect(sim.build('coast-2').ok).toBe(false)
    expect(sim.build('nope').ok).toBe(false)
  })

  it('拆除退 70%，提前出击按剩余秒数给金币', () => {
    const sim = new DefenseSim(PADS)
    sim.build('bay-1')
    const before = sim.state.coins
    sim.sell('bay-1')
    expect(sim.state.coins).toBe(before + Math.round(ARROW.cost * 0.7))
    const coins = sim.state.coins
    const countdown = sim.state.countdown
    expect(sim.startWave().ok).toBe(true)
    expect(sim.state.coins).toBe(coins + Math.floor(countdown * 0.5))
    expect(sim.state.phase).toBe('wave')
    expect(sim.startWave().ok).toBe(false)
  })
})

describe('一局流程', () => {
  it('同样的操作得到完全相同的结果（确定性）', () => {
    const run = () => {
      const sim = new DefenseSim(PADS)
      autoplay(sim, 120, ['fort-1', 'fort-2', 'bay-1'])
      return JSON.stringify({ ...sim.state, towers: [...sim.state.towers.values()] })
    }
    expect(run()).toBe(run())
  })

  it('一座工事都不建，几波内必败', () => {
    const sim = new DefenseSim(PADS)
    sim.startWave()
    for (let i = 0; i < 20 * 600 && sim.state.phase !== 'over'; i++) {
      if (sim.state.phase === 'prep') sim.startWave()
      sim.step(0.05)
    }
    expect(sim.state.phase).toBe('over')
    expect(sim.state.wave).toBeLessThanOrEqual(5)
    expect(sim.state.coreHp).toBe(0)
  })

  it('认真布防能通关前三波，核心耐久不会被打空', () => {
    const sim = new DefenseSim(PADS)
    const order = ['fort-1', 'coast-3', 'fort-3', 'coast-1', 'fort-2', 'fort-4', 'coast-5', 'bay-1']
    for (let t = 0; t < 600 && sim.state.wavesCleared < 3; t += 0.05) {
      for (const id of order) {
        const tower = sim.state.towers.get(id)
        if (!tower) sim.build(id)
        else if (tower.state === 'ruin') sim.rebuild(id)
      }
      sim.step(0.05)
      expect(sim.state.phase, `t=${t}`).not.toBe('over')
    }
    expect(sim.state.wavesCleared).toBeGreaterThanOrEqual(3)
    expect(sim.state.coreHp).toBeGreaterThan(0)
    expect(sim.state.coreHp).toBeLessThanOrEqual(CORE.maxHp)
  })

  it('武装渔船能把工事打成废墟，废墟可以按 60% 价格重建', () => {
    const sim = new DefenseSim(PADS)
    // 渔船停在桥下线上离要塞最近的位置，找一个在它射程内的炮位。
    let bestS = 0,
      bestDist = Infinity
    for (let s = 0; s < laneLength('C'); s += 0.5) {
      const p = lanePose('C', s)
      for (const f of PADS.filter((q) => q.zone === 'fort')) {
        const d = Math.hypot(f.x - p.x, f.z - p.z)
        if (d < bestDist) {
          bestDist = d
          bestS = s
        }
      }
    }
    const end = lanePose('C', bestS)
    const pad = PADS.filter((p) => p.zone === 'fort').sort(
      (a, b) => Math.hypot(a.x - end.x, a.z - end.z) - Math.hypot(b.x - end.x, b.z - end.z),
    )[0]!
    expect(Math.hypot(pad.x - end.x, pad.z - end.z)).toBeLessThan(13)
    sim.build(pad.id)
    const tower = sim.state.towers.get(pad.id)!
    tower.hp = 5
    sim.state.enemies.push({
      id: 999,
      kind: 'gunboat',
      lane: 'C',
      s: bestS,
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
    } satisfies Enemy)
    sim.state.phase = 'wave'
    sim.step(0.5)
    expect(tower.state).toBe('ruin')
    expect(sim.drainEvents().some((e) => e.type === 'towerDown')).toBe(true)
    sim.state.coins = 100
    expect(sim.rebuild(pad.id)).toEqual({ ok: true })
    expect(sim.state.coins).toBe(100 - Math.round(ARROW.cost * 0.6))
    expect(tower.state).toBe('ok')
  })

  it('登陆成功的海盗留在岸上洗劫：扣防线耐久、抢金币，直到被击沉；击沉后波次才算结束', () => {
    const sim = new DefenseSim(PADS)
    sim.startWave()
    // 快进到第一艘船靠岸。
    let landed: Enemy | undefined
    for (let i = 0; i < 20 * 120 && !landed; i++) {
      sim.step(0.05)
      landed = sim.state.enemies.find((e) => e.landed)
    }
    expect(landed).toBeDefined()
    const coins = sim.state.coins
    const hp = sim.state.coreHp
    for (let i = 0; i < 20 * 6; i++) sim.step(0.05)
    expect(sim.state.coreHp).toBeLessThan(hp)
    expect(sim.state.coins).toBeLessThan(coins)
    expect(sim.drainEvents().some((e) => e.type === 'raid')).toBe(true)
    expect(landed!.alive).toBe(true)
  })

  it('失败后 restart 回到第 1 波，保留最高波数', () => {
    const sim = new DefenseSim(PADS)
    sim.state.wavesCleared = 4
    sim.state.coreHp = 0
    sim.state.phase = 'over'
    sim.restart()
    expect(sim.state.phase).toBe('prep')
    expect(sim.state.wave).toBe(1)
    expect(sim.state.coins).toBe(START_COINS)
    expect(sim.state.wavesCleared).toBe(4)
  })
})
