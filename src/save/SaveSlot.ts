import type { GameSave } from './GameSave'

export const GUEST_INSTALLATION_ID_KEY = 'theme-park:guest-installation-id'

/**
 * `crypto.randomUUID` is only exposed in secure contexts (HTTPS/localhost),
 * so plain-HTTP deployments need a fallback built on `getRandomValues`, which
 * has no such restriction.
 */
export function createUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID()
  const bytes = new Uint8Array(16)
  globalThis.crypto.getRandomValues(bytes)
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export interface SaveSlot {
  ownerScope: string
  id: string
  themeId: string
  name: string
  createdAt: string
  updatedAt: string
  legacySlotId?: string
  dirty: boolean
  /** Monotonic local generation used to keep an older sync from clearing a newer local write. */
  localRevision: number
  cloudRevision?: number
  cloudPayloadHash?: string
  /** Semantic payload baseline; unlike cloudPayloadHash it excludes savedAt. */
  cloudContentHash?: string
  cloudSlotName?: string
  cloudDeletedAt?: string | null
  lastSyncedAt?: string
  lastSyncErrorCode?: string
  deletedAt?: string
  syncState: 'local-only' | 'syncing' | 'synced' | 'pending-delete' | 'conflict' | 'error'
  /** Lightweight list data, persisted with the payload in the same transaction. */
  summary?: { coins: number; savedAt: string }
  /** Distinguishes a missing payload from an old slot whose summary has not been backfilled. */
  hasPayload?: boolean
}

export interface SaveSlotSummary extends SaveSlot {
  save: GameSave | null
  error?: string
}

/** Creates the concise default shown for a newly created theme archive, e.g. sydney0901. */
export function createDefaultSaveSlotName(themeId: string, now = new Date()): string {
  const normalizedThemeId = themeId.trim()
  if (!normalizedThemeId) throw new Error('主题 id 不能为空')
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${normalizedThemeId}${month}${day}`
}

/**
 * Produces a readable, non-destructive archive name when a player branches an
 * existing park. Names are only presentation metadata; slot UUIDs remain the
 * actual identity, so a duplicate can never overwrite its source park.
 */
export function createCopiedSaveSlotName(
  sourceName: string,
  existingNames: Iterable<string>,
): string {
  const trimmedSourceName = sourceName.trim()
  if (!trimmedSourceName) throw new Error('乐园名称不能为空')

  const names = new Set([...existingNames].map((name) => name.trim()))
  const suffix = ' 副本'
  const base = trimmedSourceName.slice(0, 80 - suffix.length)
  const firstCandidate = `${base}${suffix}`
  if (!names.has(firstCandidate)) return firstCandidate

  for (let index = 2; index < 10_000; index += 1) {
    const numberedSuffix = `${suffix} ${index}`
    const candidate = `${trimmedSourceName.slice(0, 80 - numberedSuffix.length)}${numberedSuffix}`
    if (!names.has(candidate)) return candidate
  }
  throw new Error('无法生成新的乐园副本名称')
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
    id: input.id ?? createUuid(),
    themeId,
    name,
    createdAt: now,
    updatedAt: now,
    dirty: true,
    localRevision: 0,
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
    localRevision: slot.localRevision + 1,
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
  createId: () => string = createUuid,
): string {
  let installationId = storage.getItem(GUEST_INSTALLATION_ID_KEY)
  if (!installationId) {
    installationId = createId()
    storage.setItem(GUEST_INSTALLATION_ID_KEY, installationId)
  }
  return `guest:${installationId}`
}
