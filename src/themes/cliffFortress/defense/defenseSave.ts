import { CORE, TOWERS, isTowerKind, towerStats, WAVE } from './defenseData'
import type { PadDef } from './defenseData'
import type { Tower } from './defenseSim'

export interface DefenseCheckpoint {
  version: 1
  wave: number
  countdown: number
  coins: number
  coreHp: number
  wavesCleared: number
  towers: Tower[]
}
const finite = (n: unknown, lo: number, hi: number): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi
const integer = (n: unknown, lo: number, hi: number): n is number =>
  finite(n, lo, hi) && Number.isInteger(n)
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object'

/** Reject malformed or cross-era saves atomically; never partially overwrite a running game. */
export function parseCheckpoint(
  value: unknown,
  pads: ReadonlyMap<string, PadDef>,
): DefenseCheckpoint | null {
  if (
    !object(value) ||
    value.version !== 1 ||
    !integer(value.wave, 1, 10000) ||
    !finite(value.countdown, 0, Math.max(WAVE.firstPrep, WAVE.prep)) ||
    !integer(value.coins, 0, 1e9) ||
    !finite(value.coreHp, 1, CORE.maxHp) ||
    !integer(value.wavesCleared, 0, 10000) ||
    !Array.isArray(value.towers) ||
    value.towers.length > pads.size
  )
    return null
  const towers: Tower[] = []
  const seen = new Set<string>()
  for (const t of value.towers) {
    if (
      !object(t) ||
      typeof t.padId !== 'string' ||
      !pads.has(t.padId) ||
      seen.has(t.padId) ||
      !isTowerKind(t.kind) ||
      TOWERS[t.kind].unlockWave > value.wave ||
      !integer(t.level, 1, 3) ||
      (t.state !== 'ok' && t.state !== 'ruin') ||
      !finite(t.hp, 0, towerStats(t.kind, t.level).hp) ||
      (t.state === 'ok' ? t.hp <= 0 : t.hp !== 0)
    )
      return null
    seen.add(t.padId)
    towers.push({
      padId: t.padId,
      kind: t.kind,
      level: t.level,
      hp: t.hp,
      maxHp: towerStats(t.kind, t.level).hp,
      state: t.state,
      cooldown: 0.5,
      recoil: 0,
      angle: finite(t.angle, -Math.PI, Math.PI) ? t.angle : 0,
    })
  }
  return {
    version: 1,
    wave: value.wave,
    countdown: value.countdown,
    coins: value.coins,
    coreHp: value.coreHp,
    wavesCleared: value.wavesCleared,
    towers,
  }
}

export const defenseStorageKey = (saveSlotId: string): string => `cliff-defense:v1:${saveSlotId}`

/** Companion data follows local slot copy/delete without changing the global save schema. */
export function copyDefenseCheckpoint(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  sourceSlot: string,
  targetSlot: string,
): void {
  const raw = storage.getItem(defenseStorageKey(sourceSlot))
  if (raw !== null) storage.setItem(defenseStorageKey(targetSlot), raw)
}
export function deleteDefenseCheckpoint(storage: Pick<Storage, 'removeItem'>, slot: string): void {
  storage.removeItem(defenseStorageKey(slot))
}
