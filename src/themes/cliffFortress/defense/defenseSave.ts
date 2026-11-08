import { CORE, TOWERS, isTowerKind, towerStats, type ActId } from './defenseData'
import type { PadDef } from './defenseData'
import type { Tower } from './defenseSim'

/**
 * 海防检查点 v2（1.18.0 母船战役）：只存两次进攻之间的状态。
 * 这是海防自己的版本号，与全局存档版本无关；v1（按波次）存档读到时视为不兼容，从第一幕开始。
 */
export interface DefenseCheckpoint {
  version: 2
  act: ActId
  /** 本幕已打退的常规进攻次数。 */
  assault: number
  totalAssaults: number
  tension: number
  mothershipS: number
  coins: number
  coreHp: number
  best: number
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
    value.version !== 2 ||
    !integer(value.act, 1, 3) ||
    !integer(value.assault, 0, 20) ||
    !integer(value.totalAssaults, 0, 1000) ||
    !finite(value.tension, 0, 1) ||
    !finite(value.mothershipS, 0, 1e5) ||
    !integer(value.coins, 0, 1e9) ||
    !finite(value.coreHp, 1, CORE.maxHp) ||
    !integer(value.best, 0, 1000) ||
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
      TOWERS[t.kind].unlockAct > (value.act as number) ||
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
    version: 2,
    act: value.act as ActId,
    assault: value.assault,
    totalAssaults: value.totalAssaults,
    tension: value.tension,
    mothershipS: value.mothershipS,
    coins: value.coins,
    coreHp: value.coreHp,
    best: value.best,
    towers,
  }
}

export const defenseStorageKey = (saveSlotId: string): string => `cliff-defense:v2:${saveSlotId}`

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
