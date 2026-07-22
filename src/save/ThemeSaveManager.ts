import type { ThemePack } from '../themes/types'
import type { GameSave } from './GameSave'
import type { GameSaveRepository } from './GameSaveRepository'

export const LEGACY_AUTOSAVE_SLOT = 'autosave'

export function getThemeAutosaveSlot(themeId: string): string {
  if (!themeId.trim()) throw new Error('主题 id 不能为空')
  return `park:${themeId}:autosave`
}

export async function loadSaveForTheme(
  repository: GameSaveRepository,
  slotId: string,
  theme: ThemePack,
): Promise<GameSave | null> {
  const save = await repository.load(slotId)
  if (!save) return null
  const migrated = migrateSaveForTheme(save, theme)
  if (
    migrated.themeVersion !== save.themeVersion ||
    migrated.initialSceneVersion !== save.initialSceneVersion
  ) {
    await repository.save(slotId, migrated)
  }
  return migrated
}

export async function loadThemeSave(
  repository: GameSaveRepository,
  theme: ThemePack,
): Promise<GameSave | null> {
  const slotId = getThemeAutosaveSlot(theme.id)
  let save = await repository.load(slotId)

  if (!save && theme.id === 'sydney') {
    const legacy = await repository.load(LEGACY_AUTOSAVE_SLOT)
    if (legacy) {
      save = migrateSaveForTheme(legacy, theme)
      await repository.save(slotId, save)
      await repository.delete(LEGACY_AUTOSAVE_SLOT)
    }
  }

  return save ? loadSaveForTheme(repository, slotId, theme) : null
}

export async function deleteThemeSave(
  repository: GameSaveRepository,
  themeId: string,
): Promise<void> {
  await repository.delete(getThemeAutosaveSlot(themeId))
  if (themeId === 'sydney') await repository.delete(LEGACY_AUTOSAVE_SLOT)
}

export function migrateSaveForTheme(save: GameSave, theme: ThemePack): GameSave {
  if (save.themeId !== theme.id) {
    throw new Error(`存档主题 ${save.themeId} 与当前主题 ${theme.id} 不一致`)
  }
  if (save.themeVersion > theme.version) {
    throw new Error(`存档的主题版本 ${save.themeVersion} 高于当前版本 ${theme.version}`)
  }
  if (save.initialSceneVersion > theme.initialState.layoutVersion) {
    throw new Error('存档的初始场景版本高于当前主题')
  }

  let migrated = structuredClone(save)
  while (migrated.themeVersion < theme.version) {
    const migration = theme.saveMigrations?.find(
      ({ fromVersion }) => fromVersion === migrated.themeVersion,
    )
    if (!migration || migration.toVersion <= migration.fromVersion) {
      throw new Error(`主题 ${theme.id} 缺少从版本 ${migrated.themeVersion} 开始的存档迁移`)
    }
    migrated = migration.migrate(migrated)
    migrated.themeId = theme.id
    migrated.themeVersion = migration.toVersion
  }

  // Existing park state is preserved. A newer default layout only applies to new parks.
  return migrated
}
