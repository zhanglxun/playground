import { GameClock } from './GameClock'

export interface GameLoopCallbacks {
  fixedUpdate: (gameDeltaSeconds: number) => void
  render: (interpolationAlpha: number, realDeltaSeconds: number) => void
}

export interface GameLoopOptions {
  fixedStepSeconds?: number
  maxFrameDeltaSeconds?: number
}

export class GameLoop {
  private readonly fixedStepSeconds: number
  private readonly maxFrameDeltaSeconds: number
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

    if (this.fixedStepSeconds <= 0 || this.maxFrameDeltaSeconds <= 0) {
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

    while (this.accumulatorSeconds >= this.fixedStepSeconds) {
      this.callbacks.fixedUpdate(this.fixedStepSeconds)
      this.accumulatorSeconds -= this.fixedStepSeconds
    }

    this.callbacks.render(this.accumulatorSeconds / this.fixedStepSeconds, safeRealDeltaSeconds)
  }

  private readonly onAnimationFrame = (timestampMs: number): void => {
    if (this.animationFrameId === null) return

    const realDeltaSeconds =
      this.lastTimestampMs === null ? 0 : (timestampMs - this.lastTimestampMs) / 1000

    this.lastTimestampMs = timestampMs
    this.step(realDeltaSeconds)
    this.animationFrameId = requestAnimationFrame(this.onAnimationFrame)
  }
}
