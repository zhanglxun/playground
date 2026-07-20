import { GameClock } from './GameClock'

export interface GameLoopCallbacks {
  fixedUpdate: (gameDeltaSeconds: number) => void
  render: (interpolationAlpha: number, realDeltaSeconds: number) => void
}

export interface GameLoopOptions {
  fixedStepSeconds?: number
  maxFrameDeltaSeconds?: number
  maxFixedUpdatesPerFrame?: number
  onError?: (error: unknown) => void
}

export class GameLoop {
  private readonly fixedStepSeconds: number
  private readonly maxFrameDeltaSeconds: number
  private readonly maxFixedUpdatesPerFrame: number
  private readonly onError: (error: unknown) => void
  private accumulatorSeconds = 0
  private animationFrameId: number | null = null
  private lastTimestampMs: number | null = null

  constructor(
    private readonly clock: GameClock,
    private readonly callbacks: GameLoopCallbacks,
    options: GameLoopOptions = {},
  ) {
    this.fixedStepSeconds = options.fixedStepSeconds ?? 1 / 20
    this.maxFrameDeltaSeconds = options.maxFrameDeltaSeconds ?? 0.25
    this.maxFixedUpdatesPerFrame = options.maxFixedUpdatesPerFrame ?? 8
    this.onError = options.onError ?? ((error) => console.error('Game loop update failed', error))

    if (
      this.fixedStepSeconds <= 0 ||
      this.maxFrameDeltaSeconds <= 0 ||
      !Number.isInteger(this.maxFixedUpdatesPerFrame) ||
      this.maxFixedUpdatesPerFrame < 1
    ) {
      throw new RangeError('游戏循环时间步必须大于 0')
    }
  }

  start(): void {
    if (this.animationFrameId !== null) return

    this.lastTimestampMs = null
    this.animationFrameId = requestAnimationFrame(this.onAnimationFrame)
  }

  stop(): void {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId)
    }

    this.animationFrameId = null
    this.lastTimestampMs = null
    this.accumulatorSeconds = 0
  }

  step(realDeltaSeconds: number): void {
    const safeRealDeltaSeconds = Math.min(Math.max(realDeltaSeconds, 0), this.maxFrameDeltaSeconds)
    const gameDeltaSeconds = this.clock.advance(safeRealDeltaSeconds)
    this.accumulatorSeconds += gameDeltaSeconds

    let fixedUpdateCount = 0
    while (
      this.accumulatorSeconds >= this.fixedStepSeconds &&
      fixedUpdateCount < this.maxFixedUpdatesPerFrame
    ) {
      try {
        this.callbacks.fixedUpdate(this.fixedStepSeconds)
      } catch (error) {
        this.accumulatorSeconds = 0
        this.onError(error)
        break
      }
      this.accumulatorSeconds -= this.fixedStepSeconds
      fixedUpdateCount += 1
    }

    // When a tab resumes after throttling, discard excess backlog instead of
    // blocking the main thread while trying to simulate every missed tick.
    if (this.accumulatorSeconds >= this.fixedStepSeconds) {
      this.accumulatorSeconds %= this.fixedStepSeconds
    }

    try {
      this.callbacks.render(this.accumulatorSeconds / this.fixedStepSeconds, safeRealDeltaSeconds)
    } catch (error) {
      this.onError(error)
    }
  }

  private readonly onAnimationFrame = (timestampMs: number): void => {
    if (this.animationFrameId === null) return

    const realDeltaSeconds =
      this.lastTimestampMs === null ? 0 : (timestampMs - this.lastTimestampMs) / 1000

    this.lastTimestampMs = timestampMs
    // Schedule first so an exception in one subsystem cannot permanently kill
    // requestAnimationFrame for the rest of the session.
    this.animationFrameId = requestAnimationFrame(this.onAnimationFrame)
    this.step(realDeltaSeconds)
  }
}
