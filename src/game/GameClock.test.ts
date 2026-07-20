import { describe, expect, it } from 'vitest'

import { GameClock } from './GameClock'

describe('GameClock', () => {
  it('applies the configured game speed', () => {
    const clock = new GameClock()

    clock.setSpeed(4)

    expect(clock.advance(0.5)).toBe(2)
    expect(clock.getSnapshot().elapsedGameSeconds).toBe(2)
  })

  it('does not advance while paused', () => {
    const clock = new GameClock()

    clock.setPaused(true)

    expect(clock.advance(1)).toBe(0)
    expect(clock.getSnapshot().elapsedGameSeconds).toBe(0)
  })

  it('rejects invalid real time deltas', () => {
    const clock = new GameClock()

    expect(() => clock.advance(-1)).toThrow(RangeError)
    expect(() => clock.advance(Number.NaN)).toThrow(RangeError)
  })
})
