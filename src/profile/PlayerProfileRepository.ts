import {
  createDefaultPlayerProfile,
  validatePlayerProfile,
  type PlayerProfile,
} from './PlayerProfile'

export interface PlayerProfileRepository {
  load(): Promise<PlayerProfile>
  save(profile: PlayerProfile): Promise<void>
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
    private readonly key = 'theme-park:player-profile',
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
