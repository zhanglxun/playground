import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDefenseSfx, eventCue, spatial, TIER_SFX, type SfxFrame } from './defenseSfx'
import {
  layerSeconds,
  makeSeamless,
  renderVoice,
  voiceSeconds,
  type LoopHandle,
} from './defenseSounds'
import { FIRE, IMPACT, LOOPS, STONE_IMPACT, TOWER_DOWN, towerHitVoice } from './defenseVoices'
import { TIER_LIST, TIERS, type TierId } from '../defenseData'
import type { DefenseEvent } from '../defenseSim'

const frame: SfxFrame = {
  camera: { x: 0, z: 0 },
  right: { x: 1, z: 0 },
  range: 100,
  act: 1,
  towers: {},
  units: [],
  combat: true,
}
const shot: DefenseEvent = { type: 'shot', padId: 'p', x: 0, y: 0, z: 0, weapon: 'arrow' }
const host = () => ({ playSynth: vi.fn(() => true), playEffect: vi.fn(() => true) })
const quiet: SfxFrame = { ...frame, ambience: false }

afterEach(() => vi.useRealTimers())

describe('defense sound bus', () => {
  it('covers every tier; every tier with a weapon has a firing sound', () => {
    // 1.18.3 R3：火攻链加了四级（30 → 34）。
    expect(Object.keys(TIER_SFX)).toHaveLength(TIER_LIST.length)
    for (const tier of Object.keys(TIER_SFX) as TierId[])
      expect(TIER_SFX[tier] !== null, tier).toBe(TIERS[tier].weapon !== null)
  })
  it('maps simulation events and chooses tier-specific fire', () => {
    const towerFrame: SfxFrame = { ...frame, towers: { p: { tier: 'musket', x: 1, z: 2 } } }
    expect(eventCue(shot, towerFrame)?.key).toBe('shot:musket')
    expect(eventCue(shot, frame)?.key).toBe('shot:arrow')
    const events: DefenseEvent[] = [
      shot,
      { type: 'splash', x: 0, z: 0, hit: false, weapon: 'shell', target: 'water' },
      { type: 'enemyShot', x: 0, z: 0, weapon: 'bullet' },
      { type: 'kill', x: 0, z: 0, kind: 'skiff', bounty: 1 },
      { type: 'landed', kind: 'skiff', x: 0, z: 0 },
      { type: 'raid', kind: 'skiff', x: 0, z: 0, damage: 1, stolen: 1 },
      { type: 'towerHit', padId: 'p', cause: 'shell' },
      { type: 'towerDown', padId: 'p' },
      { type: 'commander', phase: 'muster', gate: null, act: 1 },
      { type: 'launch', x: 0, z: 0, kind: 'skiff', role: 'scout' },
      { type: 'blast', x: 0, z: 0, padId: null, radius: 1 },
      { type: 'broadside', x: 0, z: 0, padId: 'p' },
      { type: 'scout', result: 'back', gate: null },
      { type: 'assaultClear', act: 1, climax: false, reward: 1 },
      { type: 'actClear', act: 1, reward: 1 },
      { type: 'victory' },
      { type: 'over', act: 1 },
      { type: 'income', source: 'pack', amount: 1 },
    ]
    expect(events.every((e) => eventCue(e, frame) !== null)).toBe(true)
    expect(eventCue({ type: 'tactic', tactics: [], act: 1 }, frame)).toBeNull()
    // 号角只在集结时吹
    expect(eventCue({ type: 'commander', phase: 'cruise', gate: null, act: 1 }, frame)).toBeNull()
  })
  it('picks the impact by target material, and stone shot never explodes', () => {
    const splash = (e: Partial<DefenseEvent & { type: 'splash' }>) =>
      eventCue(
        {
          type: 'splash',
          x: 0,
          z: 0,
          hit: true,
          weapon: 'shell',
          target: 'skiff',
          ...e,
        } as DefenseEvent,
        frame,
      )
    expect(splash({ target: 'skiff' })?.voice).toBe(IMPACT.shell.wood)
    expect(splash({ target: 'gunboat' })?.voice).toBe(IMPACT.shell.metal)
    expect(splash({ target: 'water', hit: false })?.voice).toBe(IMPACT.shell.water)
    expect(splash({ target: 'skiff', tier: 'trebuchet' })?.voice).toBe(STONE_IMPACT.wood)
    expect(splash({ target: 'marine', tier: 'trebuchet' })?.voice).toBe(STONE_IMPACT.ground)
    const tower = { ...frame, towers: { p: { tier: 'palisade' as const, x: 0, z: 0 } } }
    expect(eventCue({ type: 'towerHit', padId: 'p', cause: 'bullet' }, tower)?.key).toBe(
      'towerHit:wood:bullet',
    )
    expect(eventCue({ type: 'towerDown', padId: 'p' }, tower)?.voice).toBe(TOWER_DOWN.wood)
  })
  it('one projectile, one firing sound: repeat weapons fire exactly the rounds their cadence implies', () => {
    // 每发一个低频冲击（tone 层）。机枪 0.2 s 一个事件 × 2 发 = 连续 10 发/秒；重机枪 0.4 s × 3 发。
    const rounds = (v: (typeof FIRE)[TierId]) => v!.layers.filter((l) => l.kind === 'tone').length
    expect(rounds(FIRE.machinegun)).toBe(2)
    expect(rounds(FIRE.fortress)).toBe(3)
    // 连弩、高射炮每事件只有一个主音头
    expect(FIRE.repeater!.layers.filter((l) => l.kind === 'pluck')).toHaveLength(1)
    expect(FIRE.flak!.layers.filter((l) => l.kind === 'tone')).toHaveLength(1)
  })
  it('throttles each sound for 80ms and disposes queued events', () => {
    const h = host(),
      bus = createDefenseSfx(h)
    bus.update(quiet, 0)
    h.playSynth.mockClear()
    bus.onEvent(shot, frame)
    bus.onEvent(shot, frame)
    bus.update(quiet, 0.01)
    expect(h.playSynth).toHaveBeenCalledTimes(1)
    bus.onEvent(shot, frame)
    bus.update(quiet, 0.05)
    expect(h.playSynth).toHaveBeenCalledTimes(1)
    bus.onEvent(shot, frame)
    bus.update(quiet, 0.04)
    expect(h.playSynth).toHaveBeenCalledTimes(2)
    bus.onEvent(shot, frame)
    bus.dispose()
    bus.update(quiet, 1)
    expect(h.playSynth).toHaveBeenCalledTimes(2)
  })
  it('battle voices bypass the per-voice compressor', () => {
    const h = host(),
      bus = createDefenseSfx(h)
    bus.onEvent(shot, frame)
    bus.update(quiet, 0.01)
    for (const call of h.playSynth.mock.calls)
      expect((call as unknown[])[2]).toEqual({ compress: false })
  })
  it('attenuates monotonically, darkens with distance and pans according to camera right', () => {
    const near = spatial({ x: 0, z: 0 }, frame),
      mid = spatial({ x: 50, z: 0 }, frame),
      far = spatial({ x: 100, z: 0 }, frame)
    expect(near.gain).toBeGreaterThan(mid.gain)
    expect(mid.gain).toBeGreaterThan(far.gain)
    expect(near.lowpass).toBeGreaterThan(mid.lowpass)
    expect(spatial({ x: -50, z: 0 }, frame).pan).toBeLessThan(0)
    expect(mid.pan).toBeGreaterThan(0)
    // 镜头转 180°：同一位置的声像左右互换
    expect(spatial({ x: 50, z: 0 }, { ...frame, right: { x: -1, z: 0 } }).pan).toBeLessThan(0)
  })
  it('caps active voices and varies file pitch deterministically within bounds', () => {
    const h = host(),
      bus = createDefenseSfx(h)
    bus.update(quiet, 0)
    for (let i = 0; i < 40; i++)
      bus.onEvent(
        {
          type: 'kill',
          x: i,
          z: 0,
          kind: (['skiff', 'raider', 'gunboat', 'marine'] as const)[i % 4]!,
          bounty: 1,
        },
        frame,
      )
    for (const tier of Object.keys(TIER_SFX))
      bus.onEvent(shot, { ...frame, towers: { p: { tier: tier as TierId, x: 0, z: 0 } } })
    h.playSynth.mockClear()
    bus.update(quiet, 0.01)
    expect(h.playSynth.mock.calls.length + h.playEffect.mock.calls.length).toBeLessThanOrEqual(16)
    const h2 = host(),
      b2 = createDefenseSfx(h2)
    b2.update(quiet, 0)
    for (let i = 0; i < 5; i++) {
      b2.onEvent({ type: 'income', source: 'pack', amount: 1 }, frame)
      b2.update(quiet, 0.2)
    }
    const rates = h2.playEffect.mock.calls.map(
      (call) => (call as unknown as [string, number, number])[2],
    )
    expect(new Set(rates).size).toBeGreaterThan(1)
    expect(rates.every((r) => r >= 0.96 && r <= 1.04)).toBe(true)
  })
})

describe('continuous sounds', () => {
  /** 一个会真的"启动"循环的宿主：调用 effect 拿到 LoopHandle。 */
  function loopHost(level = 0.5) {
    const handles: (LoopHandle & { calls: number[][]; stopped: boolean })[] = []
    const h = {
      volume: level,
      playEffect: vi.fn(() => true),
      effectsLevel: () => h.volume,
      playSynth: vi.fn((effect: (ctx: AudioContext, out: AudioNode) => void) => {
        const name = effect.name
        void name
        return true
      }),
    }
    return { h, handles }
  }
  it('starts one loop per unit class, follows pause, and stops on silence/dispose', async () => {
    const { loopEffect } = await import('./defenseSounds')
    void loopEffect
    const started: {
      key: string
      stop: ReturnType<typeof vi.fn>
      set: ReturnType<typeof vi.fn>
    }[] = []
    vi.doMock('./defenseSounds', async (orig) => ({
      ...(await orig<typeof import('./defenseSounds')>()),
      loopEffect: (key: string, _src: unknown, onStart: (h: LoopHandle) => void) => () => {
        const handle = { key, stop: vi.fn(), set: vi.fn() }
        started.push(handle)
        onStart(handle)
      },
    }))
    vi.resetModules()
    const { createDefenseSfx: create } = await import('./defenseSfx')
    const { h } = loopHost()
    h.playSynth.mockImplementation(((effect: (ctx: AudioContext, out: AudioNode) => void) => {
      effect({} as AudioContext, {} as AudioNode)
      return true
    }) as never)
    const bus = create(h)
    const units: SfxFrame['units'] = [
      { id: 'a', kind: 'rowboat', x: 5, z: 0, speed: 4 },
      { id: 'b', kind: 'rowboat', x: -5, z: 0, speed: 4 },
      { id: 'm', kind: 'mothership', x: 0, z: 30, speed: 2 },
      { id: 's', kind: 'marine', x: 0, z: 0, speed: 0 },
    ]
    bus.update({ ...quiet, units }, 0.016)
    const keys = started.map((s) => s.key.split(':')[0])
    expect(keys.sort()).toEqual(['hull', 'mothership'])
    const hull = started.find((s) => s.key.startsWith('hull'))!
    expect(hull.set.mock.calls.at(-1)![0]).toBeGreaterThan(0)
    // 暂停：音量目标归零
    bus.update({ ...quiet, units, paused: true }, 0.016)
    expect(hull.set.mock.calls.at(-1)![0]).toBe(0)
    // 关掉音效：音量目标归零
    h.volume = 0
    bus.update({ ...quiet, units }, 0.016)
    expect(hull.set.mock.calls.at(-1)![0]).toBe(0)
    bus.silence()
    expect(started.every((s) => s.stop.mock.calls.length === 1)).toBe(true)
    bus.dispose()
    vi.doUnmock('./defenseSounds')
    vi.resetModules()
  })
})

describe('sound engine', () => {
  it('renders deterministic, finite, bounded voices whose length matches the spec', () => {
    const voices = [
      ...Object.values(FIRE),
      ...Object.values(IMPACT).flatMap((t) => Object.values(t)),
      towerHitVoice('stone', 'shell'),
    ]
    for (const v of voices) {
      const a = renderVoice(v!, 22050, 7),
        b = renderVoice(v!, 22050, 7)
      expect(a).toEqual(b)
      const procedural = v!.layers.filter((l) => l.kind !== 'sample')
      const budget = procedural.reduce((s, l) => s + l.gain, 0)
      let peak = 0
      for (const x of a) {
        expect(Number.isFinite(x)).toBe(true)
        peak = Math.max(peak, Math.abs(x))
      }
      expect(peak).toBeLessThanOrEqual(budget + 1e-6)
      if (procedural.length)
        expect(a.length / 22050).toBeCloseTo(Math.max(...procedural.map(layerSeconds)), 1)
      expect(voiceSeconds(v!)).toBeGreaterThan(0)
    }
  })
  it('makes loops seamless and every procedural loop renders', () => {
    const x = new Float32Array(1000).map((_, i) => Math.sin(i / 7))
    const y = makeSeamless(x, 100, 1)
    expect(Math.abs(y[0]! - x[y.length]!)).toBeLessThan(1e-6)
    for (const def of Object.values(LOOPS))
      if ('pcm' in def.source) {
        const pcm = def.source.pcm(8000)
        expect(pcm.length).toBeGreaterThan(8000 * 2)
        expect(pcm.reduce((peak, v) => Math.max(peak, Math.abs(v)), 0)).toBeCloseTo(1, 5)
        // 首尾衔接：循环点的跳变不大于典型相邻采样差的数倍
        const steps = pcm
          .slice(1)
          .map((v, i) => Math.abs(v - pcm[i]!))
          .sort()
        expect(Math.abs(pcm[0]! - pcm[pcm.length - 1]!)).toBeLessThan(
          steps[Math.floor(steps.length * 0.999)]! + 1e-6,
        )
      }
  })
})
