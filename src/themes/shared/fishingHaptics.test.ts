import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FishingSnapshot } from './boatFishing'
import {
  MAX_MAGNITUDE,
  STRUGGLE_REFRESH_MS,
  createFishingHaptics,
  playRumble,
  stopRumble,
} from './fishingHaptics'

const waiting = (extra: Partial<Extract<FishingSnapshot, { phase: 'waiting' }>> = {}) =>
  ({ phase: 'waiting', perfect: false, nibble: false, biting: false, ...extra }) as FishingSnapshot
const reeling = (extra: Partial<Extract<FishingSnapshot, { phase: 'reeling' }>> = {}) =>
  ({
    phase: 'reeling',
    progress: 0.3,
    tension: 0.5,
    struggling: true,
    run: 1,
    countering: false,
    strike: 'normal',
    ...extra,
  }) as FishingSnapshot

describe('钓鱼的手柄振动（规划 1.13.0 T9b/T9c）', () => {
  it('tells fish sizes apart on a nibble: a light tap, a dip, a heavy drag', () => {
    const tap = createFishingHaptics().step(waiting(), waiting({ nibble: true, nibbleKind: 'tap' }), 0)
    const dip = createFishingHaptics().step(waiting(), waiting({ nibble: true, nibbleKind: 'dip' }), 0)
    const drag = createFishingHaptics().step(
      waiting(),
      waiting({ nibble: true, nibbleKind: 'drag' }),
      0,
    )
    expect(tap.effects).toHaveLength(1)
    expect(tap.effects[0]!.duration).toBeLessThan(dip.effects[0]!.duration)
    expect(dip.effects[0]!.duration).toBeLessThan(drag.effects[0]!.duration)
    expect(drag.effects[0]!.strong).toBeGreaterThan(0)
    expect(tap.effects[0]!.strong).toBeLessThan(drag.effects[0]!.strong)
    // 太短太弱的效果手柄马达转不起来。
    expect(tap.effects[0]!.duration).toBeGreaterThanOrEqual(60)
    expect(tap.effects[0]!.weak + tap.effects[0]!.strong).toBeGreaterThanOrEqual(0.4)
    // 同一下假咬只震一次。
    const haptics = createFishingHaptics()
    const nibbling = waiting({ nibble: true, nibbleKind: 'dip' })
    expect(haptics.step(waiting(), nibbling, 0).effects).toHaveLength(1)
    expect(haptics.step(nibbling, nibbling, 16).effects).toHaveLength(0)
  })

  it('double-buzzes strongly when the real bite comes', () => {
    const { effects } = createFishingHaptics().step(waiting(), waiting({ biting: true }), 0)
    expect(effects).toHaveLength(2)
    expect(effects[1]!.delay).toBeGreaterThan(effects[0]!.duration)
    for (const effect of effects) expect(effect.strong).toBe(MAX_MAGNITUDE)
  })

  it('keeps the struggle effect longer than its refresh interval so the motor never restarts', () => {
    const { effects } = createFishingHaptics().step(reeling({ struggling: false, run: 0 }), reeling(), 0)
    expect(effects[0]!.duration).toBeGreaterThan(STRUGGLE_REFRESH_MS)
  })

  it('hums while the fish runs, harder with tension, softer when countered, at a limited rate', () => {
    const haptics = createFishingHaptics()
    const low = haptics.step(reeling({ struggling: false, run: 0 }), reeling({ tension: 0.1 }), 0)
    // 刷新间隔以内不再加一段。
    expect(haptics.step(reeling(), reeling(), STRUGGLE_REFRESH_MS / 2).effects).toHaveLength(0)
    const high = haptics.step(reeling(), reeling({ tension: 0.9 }), STRUGGLE_REFRESH_MS)
    const held = haptics.step(
      reeling(),
      reeling({ tension: 0.9, countering: true }),
      STRUGGLE_REFRESH_MS * 2,
    )
    expect(high.effects[0]!.weak).toBeGreaterThan(low.effects[0]!.weak)
    expect(held.effects[0]!.weak).toBeLessThan(high.effects[0]!.weak)
    // 冲完了：停掉。
    expect(haptics.step(reeling(), reeling({ struggling: false, run: 0 }), 999).stop).toBe(true)
  })

  it('thumps once on a snap and celebrates a catch by rarity', () => {
    const snap = createFishingHaptics().step(reeling(), {
      phase: 'result',
      outcome: 'snapped',
      catch: null,
    }, 0)
    expect(snap.stop).toBe(true)
    expect(snap.effects).toHaveLength(1)
    expect(snap.effects[0]!.duration).toBeGreaterThanOrEqual(300)
    for (const [rarity, beats] of [
      ['common', 1],
      ['uncommon', 2],
      ['rare', 3],
    ] as const) {
      const caught = createFishingHaptics().step(
        reeling(),
        {
          phase: 'result',
          outcome: 'caught',
          catch: {
            speciesId: 'x',
            name: 'x',
            rarity,
            sizeCm: 10,
            color: '#fff',
            look: { shape: 'fish', proportions: [1, 1, 1], color: '#fff', accent: '#000', pattern: 'none' },
          },
        },
        0,
      )
      expect(caught.effects).toHaveLength(beats)
    }
  })

  it('never goes past the strength cap', () => {
    const haptics = createFishingHaptics()
    const all = [
      haptics.step(waiting(), waiting({ nibble: true, nibbleKind: 'drag' }), 0),
      haptics.step(waiting(), waiting({ biting: true }), 10),
      haptics.step(reeling(), reeling({ tension: 5 }), 500),
      haptics.step(reeling(), { phase: 'result', outcome: 'snapped', catch: null }, 900),
    ].flatMap((step) => step.effects)
    for (const effect of all) {
      expect(effect.weak).toBeLessThanOrEqual(MAX_MAGNITUDE)
      expect(effect.strong).toBeLessThanOrEqual(MAX_MAGNITUDE)
    }
  })
})

describe('真的去震', () => {
  afterEach(() => {
    stopRumble(null)
    vi.useRealTimers()
  })

  it('plays dual-rumble effects and resets on stop', () => {
    const playEffect = vi.fn(() => Promise.resolve('complete'))
    const reset = vi.fn(() => Promise.resolve('complete'))
    const pad = { vibrationActuator: { playEffect, reset } } as unknown as Gamepad
    playRumble(pad, [{ delay: 0, duration: 100, weak: 0.2, strong: 0.5 }], false)
    expect(playEffect).toHaveBeenCalledWith('dual-rumble', {
      startDelay: 0,
      duration: 100,
      weakMagnitude: 0.2,
      strongMagnitude: 0.5,
    })
    stopRumble(pad)
    expect(reset).toHaveBeenCalled()
  })

  it('quietly skips pads without vibration, or whose vibration throws or rejects', () => {
    expect(() => playRumble(null, [{ delay: 0, duration: 1, weak: 1, strong: 1 }], true)).not.toThrow()
    expect(() =>
      playRumble({ vibrationActuator: null } as unknown as Gamepad, [], true),
    ).not.toThrow()
    const throwing = {
      vibrationActuator: {
        playEffect: () => {
          throw new Error('nope')
        },
      },
    } as unknown as Gamepad
    expect(() =>
      playRumble(throwing, [{ delay: 0, duration: 1, weak: 0, strong: 0 }], false),
    ).not.toThrow()
    const rejecting = {
      vibrationActuator: { playEffect: () => Promise.reject(new Error('busy')) },
    } as unknown as Gamepad
    expect(() =>
      playRumble(rejecting, [{ delay: 0, duration: 1, weak: 0, strong: 0 }], false),
    ).not.toThrow()
  })

  it('plays a multi-pulse sequence one pulse at a time, because a new playEffect preempts the old one', () => {
    vi.useFakeTimers()
    const playEffect = vi.fn(() => Promise.resolve('complete'))
    const pad = { vibrationActuator: { playEffect, reset: vi.fn() } } as unknown as Gamepad
    const beats = [0, 200, 400].map((delay) => ({ delay, duration: 110, weak: 0.2, strong: 0.5 }))
    playRumble(pad, beats, false)
    // 第一下立刻播，其余的还没发——不能一次全丢给浏览器（只有最后一段会响）。
    expect(playEffect).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(200)
    expect(playEffect).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(200)
    expect(playEffect).toHaveBeenCalledTimes(3)
    for (const call of playEffect.mock.calls as unknown as [string, { startDelay: number }][])
      expect(call[1].startDelay).toBe(0)
  })

  it('drops the pulses not yet fired when stopped or when a new sequence starts', () => {
    vi.useFakeTimers()
    const playEffect = vi.fn(() => Promise.resolve('complete'))
    const pad = { vibrationActuator: { playEffect, reset: vi.fn() } } as unknown as Gamepad
    const beats = [0, 200, 400].map((delay) => ({ delay, duration: 110, weak: 0.2, strong: 0.5 }))
    playRumble(pad, beats, false)
    stopRumble(pad)
    vi.advanceTimersByTime(1000)
    expect(playEffect).toHaveBeenCalledTimes(1)
    playRumble(pad, beats, false)
    playRumble(pad, [{ delay: 0, duration: 50, weak: 0.5, strong: 0 }], true)
    vi.advanceTimersByTime(1000)
    expect(playEffect).toHaveBeenCalledTimes(3)
  })
})
