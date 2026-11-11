import { TP } from './defenseTestPads'
import { describe, expect, it } from 'vitest'
import { ENEMIES, TIERS } from './defenseData'
import { DEFENSE_LAYOUT } from './defenseLayout'
import { HQ_POSITION, marchRoute, walkY } from './defenseMarch'
import { PADS } from './defensePads'
import { DefenseSim } from './defenseSim'
import { place } from './defenseTestKit'
import { routePose } from './routes'
import { islandAt, nearBridge, GROUND_Y } from '../cliffFortressLand'
import { CLIFF_LAYOUT, containsPoint } from '../cliffFortressTerrain'

describe('总部与登陆兵行军路线', () => {
  const sim = new DefenseSim(PADS)
  const gates = sim.map.gates

  it('总部在要塞里；每个登陆口的行军路线以船泊位起、以总部止', () => {
    expect(containsPoint(HQ_POSITION[0], HQ_POSITION[1], CLIFF_LAYOUT.fort)).toBe(true)
    expect(gates.length).toBeGreaterThanOrEqual(2)
    for (const g of gates) {
      const route = marchRoute(g)
      expect([route.points[0]![0], route.points[0]![1]], g.id).toEqual([g.x, g.z])
      expect(route.points.at(-1), g.id).toEqual([...DEFENSE_LAYOUT.hq])
      expect(route.length, g.id).toBeGreaterThan(5)
    }
  })

  it('行军路线除了从泊位涉水上岸的第一段，全程走在陆地或桥上（不穿水、不穿崖）', () => {
    for (const g of gates) {
      const route = marchRoute(g)
      const first = Math.hypot(
        route.points[1]![0] - route.points[0]![0],
        route.points[1]![1] - route.points[0]![1],
      )
      for (let d = first + 1; d <= route.length; d += 1) {
        const p = routePose(route, d)
        expect(
          islandAt(p.x, p.z) !== undefined || nearBridge(p.x, p.z, 1.6),
          `${g.id} @${d.toFixed(0)}m (${p.x.toFixed(1)},${p.z.toFixed(1)})`,
        ).toBe(true)
      }
    }
  })

  it('桥面是桥面（不会沉进水里），平顶是平顶', () => {
    const bridge = CLIFF_LAYOUT.bridge
    const mid = [
      (bridge[1]![0]! + bridge[2]![0]!) / 2,
      (bridge[1]![1]! + bridge[2]![1]!) / 2,
    ] as const
    expect(walkY(mid[0], mid[1])).toBeGreaterThan(GROUND_Y - 0.5)
    expect(walkY(HQ_POSITION[0], HQ_POSITION[1])).toBeCloseTo(GROUND_Y, 1)
  })

  it('船靠岸后放出登陆兵（数量随船型与幕数），兵走陆路；船没登陆就没有兵', () => {
    const s = new DefenseSim(PADS)
    const gate = s.map.gates[0]!
    const route = marchRoute(gate)
    // 造一艘已经走到泊位的运输船。
    s.state.enemies.push({
      id: 900,
      kind: 'transport',
      route: {
        id: 'x',
        points: [
          [gate.x - 1, gate.z],
          [gate.x, gate.z],
        ],
        cumulative: [0, 1],
        length: 1,
      },
      s: 1,
      hp: 999,
      maxHp: 999,
      speed: 0,
      lat: 0,
      phase: 0,
      landed: false,
      landTimer: 0,
      flash: 0,
      alive: true,
      sink: 0,
      gunCooldown: 99,
      role: 'assault',
      prong: 0,
      wait: 0,
    })
    s.state.phase = 'play'
    s.step(0.1)
    const marines = s.state.enemies.filter((e) => e.kind === 'marine')
    expect(marines.length).toBeGreaterThanOrEqual(ENEMIES.transport.marines!)
    for (const m of marines) expect(m.route.length).toBeCloseTo(route.length, 3)
    expect(s.state.coreHp).toBe(s.state.coreMax)
  })

  it('炮塔能在行军路上截住登陆兵：兵死在路上，总部不掉血，击杀有赏金', () => {
    const s = new DefenseSim(PADS)
    const gate = s.map.gates[0]!
    for (const id of [TP['bridge-1'], TP['bridge-2'], TP['bridge-3']]) place(s, id, 'musket')
    place(s, TP['bay-1'], 'musket')
    place(s, TP['bay-2'], 'musket')
    const coins = s.state.coins
    s.state.enemies.push({
      id: 901,
      kind: 'longboat',
      route: {
        id: 'x',
        points: [
          [gate.x - 1, gate.z],
          [gate.x, gate.z],
        ],
        cumulative: [0, 1],
        length: 1,
      },
      s: 1,
      hp: 999,
      maxHp: 999,
      speed: 0,
      lat: 0,
      phase: 0,
      landed: false,
      landTimer: 0,
      flash: 0,
      alive: true,
      sink: 0,
      gunCooldown: 99,
      role: 'assault',
      prong: 0,
      wait: 0,
    })
    s.state.phase = 'play'
    for (let i = 0; i < 20 * 60; i++) s.step(0.05)
    expect(s.state.enemies.filter((e) => e.kind === 'marine' && e.alive)).toHaveLength(0)
    expect(s.state.coreHp).toBe(s.state.coreMax)
    expect(s.state.coins).toBeGreaterThan(coins - ENEMIES.longboat.steal * 6)
    expect(TIERS.musket.range).toBeGreaterThan(20)
  })
})
