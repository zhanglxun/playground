import { describe, expect, it, vi } from 'vitest'
import { createDefenseSfx, eventCue, spatial, TIER_SFX, type SfxFrame } from './defenseSfx'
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

describe('defense sound bus', () => {
  it('covers every tier including explicit silent support models', () => {
    expect(Object.keys(TIER_SFX)).toHaveLength(29)
    expect(TIER_SFX.arrow).not.toBeNull()
    expect(TIER_SFX.asm).not.toBeNull()
    expect(TIER_SFX.radar).toBeNull()
  })
  it('maps simulation events and chooses tier-specific fire', () => {
    const towerFrame: SfxFrame = { ...frame, towers: { p: { tier: 'musket', x: 1, z: 2 } } }
    expect(eventCue(shot, towerFrame)?.key).toBe('shot:musket')
    expect(eventCue(shot, frame)?.key).toBe('shot:arrow')
    const events: DefenseEvent[] = [
      shot,
      { type: 'splash', x: 0, z: 0, hit: false, weapon: 'shell' },
      { type: 'enemyShot', x: 0, z: 0, weapon: 'bullet' },
      { type: 'kill', x: 0, z: 0, kind: 'skiff', bounty: 1 },
      { type: 'landed', kind: 'skiff', x: 0, z: 0 },
      { type: 'raid', kind: 'skiff', x: 0, z: 0, damage: 1, stolen: 1 },
      { type: 'towerHit', padId: 'p' },
      { type: 'towerDown', padId: 'p' },
      { type: 'commander', phase: 'cruise', gate: null, act: 1 },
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
  })
  it('throttles each sound for 80ms and disposes queued events', () => {
    const h = host(),
      bus = createDefenseSfx(h)
    bus.update(frame, 0)
    h.playSynth.mockClear()
    bus.onEvent(shot, frame)
    bus.onEvent(shot, frame)
    bus.update(frame, 0.01)
    expect(h.playSynth).toHaveBeenCalledTimes(1)
    bus.onEvent(shot, frame)
    bus.update(frame, 0.05)
    expect(h.playSynth).toHaveBeenCalledTimes(1)
    bus.onEvent(shot, frame)
    bus.update(frame, 0.04)
    expect(h.playSynth).toHaveBeenCalledTimes(2)
    bus.onEvent(shot, frame)
    bus.dispose()
    bus.update(frame, 1)
    expect(h.playSynth).toHaveBeenCalledTimes(2)
  })
  it('attenuates monotonically and pans according to camera right', () => {
    expect(spatial({ x: 0, z: 0 }, frame).gain).toBeGreaterThan(
      spatial({ x: 50, z: 0 }, frame).gain,
    )
    expect(spatial({ x: 50, z: 0 }, frame).gain).toBeGreaterThan(
      spatial({ x: 100, z: 0 }, frame).gain,
    )
    expect(spatial({ x: -50, z: 0 }, frame).pan).toBeLessThan(0)
    expect(spatial({ x: 50, z: 0 }, frame).pan).toBeGreaterThan(0)
  })
  it('caps active voices and varies file pitch deterministically within bounds', () => {
    const h = host(),
      bus = createDefenseSfx(h)
    bus.update(frame, 0)
    for (const tier of Object.keys(TIER_SFX)) {
      bus.onEvent(shot, {
        ...frame,
        towers: { p: { tier: tier as keyof typeof TIER_SFX, x: 0, z: 0 } },
      })
    }
    bus.update(frame, 0.01)
    expect(h.playSynth.mock.calls.length + h.playEffect.mock.calls.length).toBeLessThanOrEqual(12)
    const h2 = host(),
      b2 = createDefenseSfx(h2)
    b2.update(frame, 0)
    for (let i = 0; i < 5; i++) {
      b2.onEvent({ type: 'income', source: 'pack', amount: 1 }, frame)
      b2.update(frame, 0.2)
    }
    const rates = h2.playEffect.mock.calls.map(
      (call) => (call as unknown as [string, number, number])[2],
    )
    expect(new Set(rates).size).toBeGreaterThan(1)
    expect(rates.every((r) => r >= 0.94 && r <= 1.06)).toBe(true)
  })
})
