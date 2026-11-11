import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'

import {
  ACTS,
  AIR_WING,
  AIR_WING_TUNING,
  CHAINS,
  ENEMIES,
  TACTIC_TUNING,
  TIERS,
  type EnemyKind,
  type TierId,
} from './defenseData'
import { PADS } from './defensePads'
import { createDefenseRenderer } from './defenseRender'
import { DefenseSim, type Enemy } from './defenseSim'
import { place, playEnsemble } from './defenseTestKit'
import { cellsNear } from './defenseTestPads'
import { composeTacticSquad, freshCommander } from './pirateCommander'
import { buildRoute, type Route } from './routes'
import { AIR_MODELS } from './models'
import { eventCue } from './audio/defenseSfx'

/** 1.18.3 R6a 第三幕空战：海盗的武装直升机、水上轰炸机；我方航空队（机场 / 直升机坪）。 */

vi.setConfig({ testTimeout: 120_000 })

type Spawner = {
  spawn(kind: EnemyKind, route: Route, opts: { wait: number; prong: number; role: 'assault' }): boolean
}
const run = (sim: DefenseSim, seconds: number, until?: () => boolean) => {
  for (let t = 0; t < seconds; t += 0.05) {
    sim.step(0.05)
    if (until?.()) return t
  }
  return seconds
}
/** 第三幕的空岛：一组隔开的可建格。 */
const setup = () => {
  const sim = new DefenseSim(PADS)
  sim.state.commander.act = 3
  const cells = cellsNear(20, 30, 6)
  return { sim, cells }
}
const placeQuiet = (sim: DefenseSim, id: string, kind: TierId) => {
  place(sim, id, kind)
  const t = sim.state.towers.get(id)!
  t.cooldown = 1e9
  return t
}
/** 从 (x+far, z) 放一架海盗飞机（它会自己改成直飞要打的工事）。 */
function launch(sim: DefenseSim, kind: EnemyKind, x: number, z: number, far = 40): Enemy {
  const route = buildRoute(`t-${kind}-${sim.state.enemies.length}`, [
    [x + far, z],
    [x + 2, z],
  ])
  expect((sim as unknown as Spawner).spawn(kind, route, { wait: 0, prong: 0, role: 'assault' })).toBe(true)
  return sim.state.enemies.at(-1)!
}

describe('海盗：第三幕的空袭换成直升机与轰炸机', () => {
  it('第三幕不再出风筝和气球；空袭编队里有直升机和轰炸机，且不挤占登陆船', () => {
    expect(ACTS[3].raiders).not.toContain('kite')
    expect(ACTS[3].raiders).not.toContain('bomballoon')
    const c = { ...freshCommander(), act: 3 as const, assault: 1 }
    const plain = composeTacticSquad(c, 60, 14, ['feint'])
    const raid = composeTacticSquad(c, 60, 14, ['feint', 'airRaid'])
    const landers = (k: readonly EnemyKind[]) => k.filter((x) => ENEMIES[x].domain !== 'air')
    expect(landers(raid)).toEqual(landers(plain))
    expect(raid.filter((k) => k === 'gunheli').length).toBeGreaterThanOrEqual(TACTIC_TUNING.airRaid.minHelis)
    expect(raid.filter((k) => k === 'gunheli').length).toBeLessThanOrEqual(ENEMIES.gunheli.cap!)
    expect(raid.filter((k) => k === 'seabomber').length).toBeGreaterThanOrEqual(TACTIC_TUNING.airRaid.minBalloons[3])
    expect(raid).not.toContain('kite')
    // 第二幕不变：还是风筝和气球。
    const act2 = composeTacticSquad({ ...c, act: 2 }, 40, 12, ['feint', 'airRaid'])
    expect(act2).toContain('kite')
    expect(act2).not.toContain('gunheli')
  })

  it('直升机先找防空工事、轰炸机先找重炮（看飞去的方向）', () => {
    const { sim, cells } = setup()
    const [aa, gun] = cells
    placeQuiet(sim, aa!.id, 'flak')
    placeQuiet(sim, gun!.id, 'coastal')
    const heli = launch(sim, 'gunheli', (aa!.x + gun!.x) / 2, (aa!.z + gun!.z) / 2)
    const bomber = launch(sim, 'seabomber', (aa!.x + gun!.x) / 2, (aa!.z + gun!.z) / 2)
    expect(heli.targetPad).toBe(aa!.id)
    expect(bomber.targetPad).toBe(gun!.id)
  })

  it('直升机悬停扫射把工事打掉，打完弹药就返航；轰炸机三枚炸弹带溅射', () => {
    const { sim, cells } = setup()
    const [a, b] = cells
    const target = placeQuiet(sim, a!.id, 'volley')
    const heli = launch(sim, 'gunheli', a!.x, a!.z)
    run(sim, 60, () => heli.fleeing === true || target.state !== 'ok')
    expect(target.hp).toBeLessThan(target.maxHp)
    const gun = placeQuiet(sim, b!.id, 'coastal')
    const bomber = launch(sim, 'seabomber', b!.x, b!.z)
    run(sim, 40, () => bomber.fleeing === true)
    expect(bomber.fleeing).toBe(true)
    expect(bomber.bombs).toBe(0)
    expect(gun.hp).toBeLessThan(gun.maxHp)
  })
})

describe('我方航空队', () => {
  it('第三幕解锁；机场派一架双翼机，升到直升机坪再多一架直升机（双翼机保留）', () => {
    expect(CHAINS.aviation.tiers.map((t) => t.id)).toEqual(['airstrip', 'helipad'])
    expect(CHAINS.aviation.tiers.every((t) => t.unlockAct === 3)).toBe(true)
    const { sim, cells } = setup()
    sim.state.coins = 5000
    expect(sim.build(cells[0]!.id, 'aviation').ok).toBe(true)
    sim.step(0.05)
    expect(sim.state.units.filter((u) => u.role === 'plane').map((u) => u.type)).toEqual(['biplane'])
    const before = sim.state.units.find((u) => u.role === 'plane')!
    expect(sim.upgrade(cells[0]!.id).ok).toBe(true)
    sim.step(0.05)
    const planes = sim.state.units.filter((u) => u.role === 'plane')
    expect(planes.map((u) => u.type).sort()).toEqual(['biplane', 'heli'])
    expect(planes.find((u) => u.type === 'biplane')).toBe(before)
  })

  it('双翼机起飞截击巡逻半径内的直升机并把它打下来；没活干就回机场上空盘旋', () => {
    const { sim, cells } = setup()
    const base = cells[0]!
    place(sim, base.id, 'airstrip')
    sim.step(0.05)
    const plane = sim.state.units.find((u) => u.role === 'plane')!
    const heli = launch(sim, 'gunheli', base.x + 10, base.z, 25)
    heli.hp = heli.maxHp = 200
    run(sim, 40, () => !heli.alive)
    expect(heli.alive).toBe(false)
    expect(plane.alt).toBeGreaterThan(AIR_WING.biplane.altitude * 0.5)
    run(sim, 15)
    expect(Math.hypot(plane.x - base.x, plane.z - base.z)).toBeLessThan(AIR_WING_TUNING.loiter + 2)
    const report = sim.recorder.run
    expect(report).toBeTruthy()
  })

  it('巡逻半径外的不去追；岛上有雷达站时半径放大到能追上', () => {
    const { sim, cells } = setup()
    const base = cells[0]!
    place(sim, base.id, 'airstrip')
    sim.step(0.05)
    const plane = sim.state.units.find((u) => u.role === 'plane')!
    const far = AIR_WING.biplane.patrol * 1.2
    const bomber = launch(sim, 'seabomber', base.x + far, base.z, 0.5)
    bomber.speed = 0
    bomber.landTimer = 1e9
    run(sim, 3)
    expect(plane.fighting).toBe(false)
    place(sim, cells[1]!.id, 'radar')
    run(sim, 10, () => plane.fighting)
    expect(plane.fighting).toBe(true)
  })

  it('直升机会咬我方飞机：打下来以后 30 秒补机，其间不在场', () => {
    const { sim, cells } = setup()
    const base = cells[0]!
    place(sim, base.id, 'airstrip')
    sim.step(0.05)
    const plane = sim.state.units.find((u) => u.role === 'plane')!
    plane.hp = 1
    plane.alt = 12
    const heli = launch(sim, 'gunheli', plane.x, plane.z, 3)
    heli.s = heli.route.length
    run(sim, 3, () => plane.down > 0)
    expect(plane.down).toBeGreaterThan(AIR_WING_TUNING.respawn - 3)
    const events = sim.drainEvents()
    expect(events.some((e) => e.type === 'unitDown' && e.role === 'plane')).toBe(true)
  })

  it('直升机坪的直升机用穿甲火箭打铁甲船（克重装）', () => {
    expect(AIR_WING.heli.damageType).toBe('ap')
    expect(AIR_WING.heli.targets).toContain('surface')
    expect(AIR_WING.heli.prefer[0]).toBe('plate')
    expect(TIERS.helipad.cost).toBeGreaterThan(TIERS.airstrip.cost)
  })
})

describe('音效', () => {
  it('飞机开火有枪炮声（机场本身不开火，按武器类别给声）；被击落有坠海声', () => {
    const ctx = {
      camera: { x: 0, z: 0 },
      right: { x: 1, z: 0 },
      range: 200,
      act: 3 as const,
      towers: { a: { tier: 'airstrip' as const, x: 0, z: 0 } },
    }
    expect(eventCue({ type: 'shot', padId: 'a', x: 0, y: 12, z: 0, weapon: 'bullet', plane: 1 }, ctx)).not.toBeNull()
    expect(eventCue({ type: 'shot', padId: 'a', x: 0, y: 12, z: 0, weapon: 'shell', plane: 2 }, ctx)).not.toBeNull()
    expect(eventCue({ type: 'unitDown', role: 'plane', x: 0, z: 0 }, ctx)).not.toBeNull()
    for (const kind of ['gunheli', 'seabomber'] as const)
      expect(eventCue({ type: 'kill', kind, x: 0, z: 0 } as never, ctx)).not.toBeNull()
  })
})

describe('渲染：独立旋翼 / 螺旋桨', () => {
  it('四种飞机都带旋转件；旋翼批次跟着机体数量走、会转、释放干净', () => {
    for (const id of ['gunheli', 'seabomber', 'ourbiplane', 'ourheli']) {
      const m = AIR_MODELS[id]!()
      expect(m.rotor, id).not.toBeNull()
      expect(m.rotorPivot, id).not.toBeNull()
      m.body.dispose()
      m.rotor!.dispose()
    }
    const { sim, cells } = setup()
    place(sim, cells[0]!.id, 'helipad')
    sim.step(0.05)
    launch(sim, 'gunheli', cells[3]!.x, cells[3]!.z)
    sim.step(0.05)
    const renderer = createDefenseRenderer()
    renderer.update(sim, 0, 0.05, null, null)
    const rotors = (name: string) => renderer.root.getObjectByName(name) as THREE.InstancedMesh
    expect(rotors('旋翼/gunheli').count).toBe(1)
    expect(rotors('旋翼/ourbiplane').count).toBe(1)
    expect(rotors('旋翼/ourheli').count).toBe(1)
    expect(rotors('旋翼/seabomber').visible).toBe(false)
    const a = new THREE.Matrix4()
    rotors('旋翼/gunheli').getMatrixAt(0, a)
    const spy = vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 250)
    renderer.update(sim, 0, 0.05, null, null)
    spy.mockRestore()
    const b = new THREE.Matrix4()
    rotors('旋翼/gunheli').getMatrixAt(0, b)
    expect(a.equals(b)).toBe(false)
    renderer.dispose()
  })
})

describe('整局：航空队与防空', () => {
  it('第三幕真的来了直升机和轰炸机，认真布防的机器人造了机场并打下一些', () => {
    const runs = playEnsemble('smart')
    let sent = 0
    let killed = 0
    let planeKills = 0
    for (const { sim } of runs)
      for (const r of sim.recorder.run.reports.filter((x) => x.act === 3)) {
        for (const k of ['gunheli', 'seabomber'] as const) {
          sent += r.pirates[k]?.sent ?? 0
          killed += r.pirates[k]?.killed ?? 0
        }
        for (const [src, d] of Object.entries(r.defense)) if (src.startsWith('plane:')) planeKills += d.kills
        expect(r.pirates.kite?.sent ?? 0).toBe(0)
      }
    expect(sent).toBeGreaterThan(20)
    expect(killed).toBeGreaterThan(sent * 0.2)
    expect(planeKills).toBeGreaterThan(0)
  })
})
