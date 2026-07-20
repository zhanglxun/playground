import type { ClockSnapshot } from './GameClock'

export interface GameEvents {
  'clock:changed': ClockSnapshot
  'game:resized': { width: number; height: number; pixelRatio: number }
  'game:started': undefined
  'game:stopped': undefined
}
