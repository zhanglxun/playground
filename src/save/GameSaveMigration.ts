import { CURRENT_GAME_SAVE_VERSION, validateGameSave, type GameSave } from './GameSave'

/**
 * Normalizes persisted data before it enters the game. Future schema upgrades are
 * intentionally centralized here so repository callers never branch on versions.
 */
export function migrateGameSave(value: unknown): GameSave {
  if (!isRecord(value)) throw new TypeError('存档必须是对象')
  const version = value.version
  if (version === 0) return migrateV0(value)
  if (version !== CURRENT_GAME_SAVE_VERSION) {
    throw new Error(
      typeof version === 'number' && version > CURRENT_GAME_SAVE_VERSION
        ? `存档版本 ${version} 高于当前支持版本 ${CURRENT_GAME_SAVE_VERSION}`
        : `无法迁移存档版本：${String(version)}`,
    )
  }
  validateGameSave(value)
  return structuredClone(value)
}

/** V0 was the pre-release flat resource shape. */
function migrateV0(value: Record<string, unknown>): GameSave {
  const { coins, happyStars, ...rest } = value
  const migrated = {
    ...rest,
    version: CURRENT_GAME_SAVE_VERSION,
    resources: { coins, happyStars: happyStars ?? 0 },
  }
  validateGameSave(migrated)
  return structuredClone(migrated)
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null
