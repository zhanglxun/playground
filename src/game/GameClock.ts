export const GAME_SPEEDS = [1, 2, 4] as const

export type GameSpeed = (typeof GAME_SPEEDS)[number]

export interface ClockSnapshot {
  elapsedGameSeconds: number
  isPaused: boolean
  speed: GameSpeed
}

export class GameClock {
  private elapsedGameSeconds = 0
  private paused = false
  private speed: GameSpeed = 1

  advance(realDeltaSeconds: number): number {
    if (!Number.isFinite(realDeltaSeconds) || realDeltaSeconds < 0) {
      throw new RangeError('realDeltaSeconds 必须是非负有限数')
    }

    const gameDeltaSeconds = this.paused ? 0 : realDeltaSeconds * this.speed
    this.elapsedGameSeconds += gameDeltaSeconds
    return gameDeltaSeconds
  }

  setPaused(paused: boolean): void {
    this.paused = paused
  }

  togglePaused(): boolean {
    this.paused = !this.paused
    return this.paused
  }

  setSpeed(speed: GameSpeed): void {
    this.speed = speed
  }

  restoreElapsedGameSeconds(elapsedGameSeconds: number): void {
    if (!Number.isFinite(elapsedGameSeconds) || elapsedGameSeconds < 0) {
      throw new RangeError('恢复的游戏时间必须是非负有限数')
    }
    this.elapsedGameSeconds = elapsedGameSeconds
  }

  getSnapshot(): ClockSnapshot {
    return {
      elapsedGameSeconds: this.elapsedGameSeconds,
      isPaused: this.paused,
      speed: this.speed,
    }
  }
}
