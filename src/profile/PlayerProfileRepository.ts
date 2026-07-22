import {
  createDefaultPlayerProfile,
  validatePlayerProfile,
  type PlayerProfile,
} from './PlayerProfile'

export interface PlayerProfileRepository {
  load(): Promise<PlayerProfile>
  save(profile: PlayerProfile): Promise<void>
}

export const LEGACY_PLAYER_PROFILE_KEY = 'theme-park:player-profile'

export function getScopedPlayerProfileKey(ownerScope: string): string {
  if (!ownerScope.trim()) throw new Error('玩家档案所属范围不能为空')
  return `${LEGACY_PLAYER_PROFILE_KEY}:${encodeURIComponent(ownerScope)}`
}

export function migrateLegacyPlayerProfile(storage: Storage, guestOwnerScope: string): void {
  const scopedKey = getScopedPlayerProfileKey(guestOwnerScope)
  if (storage.getItem(scopedKey) || !storage.getItem(LEGACY_PLAYER_PROFILE_KEY)) return
  storage.setItem(scopedKey, storage.getItem(LEGACY_PLAYER_PROFILE_KEY)!)
}

export class MemoryPlayerProfileRepository implements PlayerProfileRepository {
  private value: unknown

  constructor(initialValue?: unknown) {
    this.value = initialValue
  }

  async load(): Promise<PlayerProfile> {
    if (this.value === undefined) return createDefaultPlayerProfile()
    validatePlayerProfile(this.value)
    return structuredClone(this.value)
  }

  async save(profile: PlayerProfile): Promise<void> {
    validatePlayerProfile(profile)
    this.value = structuredClone(profile)
  }
}

export class LocalStoragePlayerProfileRepository implements PlayerProfileRepository {
  constructor(
    private readonly storage: Storage = globalThis.localStorage,
    private readonly key = LEGACY_PLAYER_PROFILE_KEY,
  ) {}

  async load(): Promise<PlayerProfile> {
    const serialized = this.storage.getItem(this.key)
    if (!serialized) return createDefaultPlayerProfile()
    const value: unknown = JSON.parse(serialized)
    validatePlayerProfile(value)
    return structuredClone(value)
  }

  async save(profile: PlayerProfile): Promise<void> {
    validatePlayerProfile(profile)
    this.storage.setItem(this.key, JSON.stringify(profile))
  }
}
