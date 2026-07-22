import type { GameSave } from './GameSave'

export const GUEST_INSTALLATION_ID_KEY = 'theme-park:guest-installation-id'

export interface SaveSlot {
  ownerScope: string
  id: string
  themeId: string
  name: string
  createdAt: string
  updatedAt: string
  legacySlotId?: string
  dirty: boolean
  cloudRevision?: number
  cloudPayloadHash?: string
  lastSyncedAt?: string
  lastSyncErrorCode?: string
  deletedAt?: string
  syncState: 'local-only' | 'syncing' | 'synced' | 'pending-delete' | 'conflict' | 'error'
}

export interface SaveSlotSummary extends SaveSlot {
  save: GameSave | null
  error?: string
}

export function createSaveSlot(input: {
  ownerScope: string
  themeId: string
  name: string
  id?: string
  now?: string
  legacySlotId?: string
}): SaveSlot {
  const ownerScope = input.ownerScope.trim()
  const themeId = input.themeId.trim()
  const name = input.name.trim()
  if (!ownerScope) throw new Error('存档所属范围不能为空')
  if (!themeId) throw new Error('主题 id 不能为空')
  if (!name) throw new Error('乐园名称不能为空')
  if (name.length > 80) throw new Error('乐园名称不能超过 80 个字符')
  const now = input.now ?? new Date().toISOString()
  return {
    ownerScope,
    id: input.id ?? globalThis.crypto.randomUUID(),
    themeId,
    name,
    createdAt: now,
    updatedAt: now,
    dirty: true,
    syncState: 'local-only',
    ...(input.legacySlotId ? { legacySlotId: input.legacySlotId } : {}),
  }
}

export function renameSaveSlot(
  slot: SaveSlot,
  name: string,
  now = new Date().toISOString(),
): SaveSlot {
  const trimmedName = name.trim()
  if (!trimmedName) throw new Error('乐园名称不能为空')
  if (trimmedName.length > 80) throw new Error('乐园名称不能超过 80 个字符')
  return {
    ...slot,
    name: trimmedName,
    updatedAt: now,
    dirty: true,
    syncState: slot.cloudRevision === undefined ? 'local-only' : 'syncing',
    lastSyncErrorCode: undefined,
  }
}

export function getSaveSlotStorageKey(ownerScope: string, slotId: string): string {
  if (!ownerScope.trim() || !slotId.trim()) throw new Error('乐园槽位标识无效')
  return `park-slot:${encodeURIComponent(ownerScope)}:${slotId}`
}

export function getGuestOwnerScope(
  storage: Storage = globalThis.localStorage,
  createId: () => string = () => globalThis.crypto.randomUUID(),
): string {
  let installationId = storage.getItem(GUEST_INSTALLATION_ID_KEY)
  if (!installationId) {
    installationId = createId()
    storage.setItem(GUEST_INSTALLATION_ID_KEY, installationId)
  }
  return `guest:${installationId}`
}
