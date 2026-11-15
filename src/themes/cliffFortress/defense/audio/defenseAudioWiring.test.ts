import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { createDefenseController } from '../defenseController'
import { DefenseSim } from '../defenseSim'
import { PADS, buildableCells } from '../defensePads'
import { place, playCampaign } from '../defenseTestKit'
import { marchRoute } from '../defenseMarch'
import { routePose } from '../routes'
import { TIERS, type TierId } from '../defenseData'
import type { PatrolBoat } from '../defenseLogistics'
import { setDefenseAudioSink } from './defenseAudioBus'
import { eventCue, TIER_SFX, type DefenseSfx, type SfxAction, type SfxContext, type SfxFrame } from './defenseSfx'

/**
 * 接线测试：复审台里听过的声音，在真实游戏里由正确的事件 / 操作触发。
 * - 控制器层：镜头 → 听者、暂停、玩家操作、巡逻艇捞货、离场静音（假的音效出口记录调用）。
 * - 模拟器层：真实的第三幕战斗跑 10 分钟，所有事件经 eventCue 映射，检查各类声音都出现过。
 */

function recorder() {
  const log = { events: [] as string[], actions: [] as SfxAction[], frames: [] as SfxFrame[], silenced: 0 }
  const sink: DefenseSfx = {
    onEvent: (e) => void log.events.push(e.type),
    update: (frame) => void log.frames.push(frame),
    onAction: (a) => void log.actions.push(a),
    silence: () => void log.silenced++,
    dispose: () => undefined,
  }
  return { sink, log }
}

afterEach(() => setDefenseAudioSink(null))

describe('controller → sound bus wiring', () => {
  it('listens at the camera focus, pans by camera right, and flags pause', () => {
    const { sink, log } = recorder()
    setDefenseAudioSink(sink)
    const c = createDefenseController()
    const camera = new THREE.OrthographicCamera(-50, 50, 30, -30, 0.1, 1000)
    camera.position.set(40, 80, 40)
    camera.lookAt(10, 0, 10)
    camera.updateMatrixWorld()
    c.frame(0.016, camera)
    const f = log.frames.at(-1)!
    // 视线与海面的交点在 (10, 10) 附近（海面高度不是 0，允许几米误差）
    expect(Math.hypot(f.camera.x - 10, f.camera.z - 10)).toBeLessThan(15)
    // 屏幕向右 = 相机矩阵第一列在水平面上的投影
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
    expect(f.right.x * right.x + f.right.z * right.z).toBeGreaterThan(0.99)
    expect(f.paused).toBe(false)
    c.frame(0, camera)
    expect(log.frames.at(-1)!.paused).toBe(true)
    c.dispose()
    expect(log.silenced).toBe(1)
  })

  it('plays build / select / sell / start-act sounds only when the command succeeds', () => {
    const { sink, log } = recorder()
    setDefenseAudioSink(sink)
    const c = createDefenseController()
    const pad = PADS.find((p) => p.site === 'tower')!
    c.command({ type: 'arm', chain: 'shot' })
    c.select(pad.id)
    expect(log.actions).toContain('build')
    c.command({ type: 'arm', chain: null })
    c.select(null)
    c.select(pad.id)
    expect(log.actions.at(-1)).toBe('select')
    c.command({ type: 'sell' })
    expect(log.actions.at(-1)).toBe('demolish')
    c.command({ type: 'startAct' })
    expect(log.actions.at(-1)).toBe('sail')
    const before = log.actions.length
    c.command({ type: 'upgrade' }) // 已经拆了：失败，不该响
    expect(log.actions.length).toBe(before)
    c.dispose()
  })

  it('a patrol boat picking up loot at sea plays the pickup sound once per item', () => {
    const { sink, log } = recorder()
    setDefenseAudioSink(sink)
    const c = createDefenseController()
    const boat = { id: 'b1', padId: 'dock', k: 0, mode: 'collect', x: 5, z: 60, dx: 0, dz: 1, route: null, s: 0, target: null, timer: 0, cargo: [] } as PatrolBoat
    c.sim.state.logistics.boats.push(boat)
    c.frame(0.016)
    boat.cargo.push(10)
    c.frame(0.016)
    c.frame(0.016)
    expect(log.actions.filter((a) => a === 'boatCollect')).toHaveLength(1)
    c.dispose()
  })

  it('classifies moving units: boats by hull, marines march, stationary units are silent', () => {
    const { sink, log } = recorder()
    setDefenseAudioSink(sink)
    const c = createDefenseController()
    c.command({ type: 'test', action: { kind: 'jump', act: 3 } })
    c.command({ type: 'startAct' })
    for (let t = 0; t < 240; t++) {
      c.step(0.5)
      c.frame(0.016)
    }
    const kinds = new Set(log.frames.flatMap((f) => f.units.filter((u) => u.speed > 0).map((u) => u.kind)))
    expect(kinds.has('mothership')).toBe(true)
    expect(['rowboat', 'motorboat', 'steamship'].some((k) => kinds.has(k as never))).toBe(true)
    for (const f of log.frames) for (const u of f.units) expect(u.kind).not.toBe('enemy' as never)
    c.dispose()
  })
})

/** 第三幕真实战斗：按登陆口把 `kinds` 摆在行军路线 / 泊位旁，跑 `seconds` 秒，返回触发过的声音族。 */
function fight(kinds: readonly TierId[], seconds: number, lowHpEvery = 0, shore = false) {
  const sim = new DefenseSim(PADS)
  // 总部不会被打掉：弱防线也能把一整幕打完
  sim.debugInvincible = true
  sim.debugJump(3)
  if (sim.state.commander.phase === 'prep') sim.startAct()
  const cells = buildableCells()
  const used = new Set<string>()
  for (const gate of sim.map.gates) {
    const r = marchRoute(gate)
    const pts = Array.from({ length: Math.ceil(r.length / 3) }, (_, k) => routePose(r, k * 3))
    // shore：只按离泊位的距离（敌船炮火够得着）；否则行军路线与泊位都算。
    const near = (p: { x: number; z: number }) =>
      shore
        ? Math.hypot(gate.x - p.x, gate.z - p.z)
        : Math.min(...pts.map((q) => Math.hypot(q.x - p.x, q.z - p.z)), Math.hypot(gate.x - p.x, gate.z - p.z))
    const sorted = [...cells].filter((p) => !used.has(p.id)).sort((x, y) => near(x) - near(y))
    const picked: (typeof cells)[number][] = []
    for (const p of sorted) {
      if (picked.length >= kinds.length) break
      if (picked.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > 3)) picked.push(p)
    }
    picked.forEach((p, i) => {
      used.add(p.id)
      place(sim, p.id, kinds[i]!)
      if (lowHpEvery && i % lowHpEvery === 0) sim.state.towers.get(p.id)!.hp = 1
    })
  }
  const keys = new Set<string>()
  const unmapped = new Set<string>()
  for (let t = 0; t < seconds; t++) {
    sim.step(1)
    const towers: Record<string, { tier: TierId; x: number; z: number }> = {}
    for (const tw of sim.state.towers.values()) {
      const p = sim.getPad(tw.padId)
      if (p) towers[tw.padId] = { tier: tw.kind, x: p.x, z: p.z }
    }
    const ctx: SfxContext = { camera: { x: 0, z: 0 }, right: { x: 1, z: 0 }, range: 160, act: sim.act, towers }
    for (const e of sim.drainEvents()) {
      const cue = eventCue(e, ctx)
      if (cue) keys.add(cue.key.split(':').slice(0, 2).join(':'))
      else if (!(e.type === 'tactic' || (e.type === 'commander' && e.phase !== 'muster'))) unmapped.add(e.type)
    }
  }
  return { keys, unmapped }
}

describe('simulation events → sounds (real act-3 fights)', () => {
  it('every reviewed battle sound family is triggered by the real fight', () => {
    // 强防线：我方各种武器都开火；弱防线：敌方开火、舷炮、工事受击与倒塌。
    // 岸防炮排在前面（离航线近的位）：1.18.3 R3 后整局机器人把钱分给了火攻链，不再升到岸防炮，这一声只能靠固定摆法覆盖。
    const strong = fight(['fortress', 'cannon', 'bunker', 'machinegun', 'musket', 'arrow', 'repeater', 'ballista', 'trebuchet', 'bronze', 'mortar', 'coastal', 'rocket', 'asm'], 600)
    // 碉堡、混凝土堡垒射程短：混在长摆法里会被挤到够不着的远位，各自单独摆在最近的位上才打得到登陆兵；岸防炮要靠泊位（敌船停靠处）摆三门才打得到船。
    const near = [fight(['bunker'], 600), fight(['fortress'], 600), fight(['cannon', 'cannon', 'cannon'], 600, 0, true)]
    const weak = fight(['bunker', 'palisade', 'stonewall', 'arrow', 'palisade', 'stonewall'], 600, 2, true)
    // 整局机器人战役（smart：三条炮链 + 后勤）：第一、二幕的敌方弓箭、母船舷炮、石砌工事受击。
    const campaign = new Set<string>()
    playCampaign('smart', 3600, (sim) => {
      const towers: Record<string, { tier: TierId; x: number; z: number }> = {}
      for (const tw of sim.state.towers.values()) {
        const p = sim.getPad(tw.padId)
        if (p) towers[tw.padId] = { tier: tw.kind, x: p.x, z: p.z }
      }
      const ctx: SfxContext = { camera: { x: 0, z: 0 }, right: { x: 1, z: 0 }, range: 160, act: sim.act, towers }
      for (const e of sim.drainEvents()) {
        const cue = eventCue(e, ctx)
        if (cue) campaign.add(cue.key.split(':').slice(0, 2).join(':'))
      }
    })
    const keys = new Set([...strong.keys, ...near.flatMap((r) => [...r.keys]), ...weak.keys, ...campaign])
    // 除了战术（内部消息）与非集结的指挥阶段，所有事件都有声音。
    expect([...strong.unmapped, ...near.flatMap((r) => [...r.unmapped]), ...weak.unmapped]).toEqual([])
    // 火箭炮、青铜炮、重弩、连弩在这种摆法里够不着敌人；石砌工事很少被打塌。它们走同一段开火 / 倒塌代码，
    // 音色映射另有单测（defenseSfx.test.ts）。
    for (const family of ['shot:fortress', 'shot:bunker', 'shot:machinegun', 'shot:musket', 'shot:arrow', 'shot:coastal', 'shot:mortar', 'shot:cannon', 'shot:trebuchet', 'shot:asm', 'impact:shell', 'impact:bullet', 'impact:arrow', 'stone:ground', 'enemy:shell', 'enemy:arrow', 'sink:small', 'sink:large', 'sink:marine', 'towerHit:wood', 'towerHit:stone', 'towerHit:concrete', 'towerDown:wood', 'towerDown:concrete', 'launch:assault', 'landed', 'raidHq', 'broadside', 'horn:3'])
      expect(keys, family).toContain(family)
    // 里面跑了一整局机器人（§0 第 6 条：整局测试给 120 秒），全仓并行时 5 秒默认超时会偶发超时。
  }, 120_000)

  it('anti-air towers have a sound but cannot fire until air units exist', () => {
    for (const tier of ['flak', 'sam'] as const) {
      expect(TIERS[tier].airOnly).toBe(true)
      expect(TIER_SFX[tier]).not.toBeNull()
    }
  })
})
