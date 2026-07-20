import { describe, expect, it, vi } from 'vitest'

import { GameClock } from './GameClock'
import { GameLoop } from './GameLoop'

describe('GameLoop', () => {
  it('runs simulation with a fixed step and renders once per frame', () => {
    const fixedUpdate = vi.fn()
    const render = vi.fn()
    const loop = new GameLoop(new GameClock(), { fixedUpdate, render }, { fixedStepSeconds: 0.05 })

    loop.step(0.12)

    expect(fixedUpdate).toHaveBeenCalledTimes(2)
    expect(fixedUpdate).toHaveBeenNthCalledWith(1, 0.05)
    expect(render).toHaveBeenCalledOnce()
    expect(render.mock.calls[0]?.[0]).toBeCloseTo(0.4)
  })

  it('stops simulation updates while paused but still renders', () => {
    const clock = new GameClock()
    const fixedUpdate = vi.fn()
    const render = vi.fn()
    const loop = new GameLoop(clock, { fixedUpdate, render })

    clock.setPaused(true)
    loop.step(0.2)

    expect(fixedUpdate).not.toHaveBeenCalled()
    expect(render).toHaveBeenCalledOnce()
  })

  it('caps long frames to avoid a simulation spiral', () => {
    const fixedUpdate = vi.fn()
    const loop = new GameLoop(
      new GameClock(),
      { fixedUpdate, render: vi.fn() },
      { fixedStepSeconds: 0.05, maxFrameDeltaSeconds: 0.25 },
    )

    loop.step(10)

    expect(fixedUpdate).toHaveBeenCalledTimes(5)
  })

  it('limits fixed updates per frame and drops excess backlog', () => {
    const fixedUpdate = vi.fn()
    const loop = new GameLoop(
      new GameClock(),
      { fixedUpdate, render: vi.fn() },
      { fixedStepSeconds: 0.01, maxFrameDeltaSeconds: 1, maxFixedUpdatesPerFrame: 4 },
    )

    loop.step(1)
    loop.step(0)

    expect(fixedUpdate).toHaveBeenCalledTimes(4)
  })

  it('reports a failed update and continues rendering', () => {
    const error = new Error('test failure')
    const onError = vi.fn()
    const render = vi.fn()
    const loop = new GameLoop(
      new GameClock(),
      {
        fixedUpdate: () => {
          throw error
        },
        render,
      },
      { fixedStepSeconds: 0.05, onError },
    )

    loop.step(0.1)

    expect(onError).toHaveBeenCalledWith(error)
    expect(render).toHaveBeenCalledOnce()
  })
})
