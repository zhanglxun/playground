import type { ThemePack } from '../themes/types'
import type { GameSaveRepository } from './GameSaveRepository'
import { createSaveSlot, getSaveSlotStorageKey, type SaveSlot } from './SaveSlot'
import type { SaveSlotRepository } from './SaveSlotRepository'
import { getThemeAutosaveSlot, LEGACY_AUTOSAVE_SLOT, migrateSaveForTheme } from './ThemeSaveManager'

const migrationsInFlight = new WeakMap<SaveSlotRepository, Map<string, Promise<SaveSlot[]>>>()

export async function migrateLegacySaveSlots(input: {
  ownerScope: string
  themes: readonly ThemePack[]
  saveRepository: GameSaveRepository
  slotRepository: SaveSlotRepository
}): Promise<SaveSlot[]> {
  let repositoryMigrations = migrationsInFlight.get(input.slotRepository)
  if (!repositoryMigrations) {
    repositoryMigrations = new Map()
    migrationsInFlight.set(input.slotRepository, repositoryMigrations)
  }
  const existing = repositoryMigrations.get(input.ownerScope)
  if (existing) return existing
  const migration = runLegacySaveSlotMigration(input).finally(() => {
    repositoryMigrations?.delete(input.ownerScope)
  })
  repositoryMigrations.set(input.ownerScope, migration)
  return migration
}

async function runLegacySaveSlotMigration(input: {
  ownerScope: string
  themes: readonly ThemePack[]
  saveRepository: GameSaveRepository
  slotRepository: SaveSlotRepository
}): Promise<SaveSlot[]> {
  const migrated: SaveSlot[] = []
  for (const theme of input.themes) {
    const candidates = [
      { legacySlotId: getThemeAutosaveSlot(theme.id), name: '默认乐园' },
      ...(theme.id === 'sydney'
        ? [{ legacySlotId: LEGACY_AUTOSAVE_SLOT, name: '旧版悉尼乐园' }]
        : []),
    ]
    for (const candidate of candidates) {
      const slot = await migrateLegacySlot({ ...input, theme, ...candidate })
      if (slot) migrated.push(slot)
    }
  }
  return migrated
}

async function migrateLegacySlot(input: {
  ownerScope: string
  theme: ThemePack
  legacySlotId: string
  name: string
  saveRepository: GameSaveRepository
  slotRepository: SaveSlotRepository
}): Promise<SaveSlot | null> {
  const legacy = await input.saveRepository.load(input.legacySlotId)
  if (!legacy) return null

  let slot = await input.slotRepository.findByLegacySlot(input.ownerScope, input.legacySlotId)
  if (!slot) {
    slot = createSaveSlot({
      ownerScope: input.ownerScope,
      themeId: input.theme.id,
      name: input.name,
      legacySlotId: input.legacySlotId,
    })
    await input.slotRepository.save(slot)
  }

  const storageKey = getSaveSlotStorageKey(slot.ownerScope, slot.id)
  const migrated = migrateSaveForTheme(legacy, input.theme)
  await input.saveRepository.save(storageKey, migrated)
  const verified = await input.saveRepository.load(storageKey)
  if (!verified) throw new Error(`旧存档 ${input.legacySlotId} 迁移校验失败`)
  await input.saveRepository.delete(input.legacySlotId)
  return slot
}
