import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  createDefaultSaveSlotName,
  createCopiedSaveSlotName,
  createSaveSlot,
  getGuestOwnerScope,
  getSaveSlotStorageKey,
  renameSaveSlot,
} from './SaveSlot'
import { MemorySaveSlotRepository } from './SaveSlotRepository'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

describe('SaveSlot', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('falls back to getRandomValues when crypto.randomUUID is unavailable (insecure-context HTTP deploys)', () => {
    vi.stubGlobal('crypto', {
      getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto),
    })
    const slot = createSaveSlot({ ownerScope: 'guest:test', themeId: 'sydney', name: '海港乐园' })
    expect(slot.id).toMatch(UUID_PATTERN)
  })

  it('uses the theme id and local month/day for new archive names', () => {
    expect(createDefaultSaveSlotName('sydney', new Date(2026, 8, 1, 9, 30))).toBe('sydney0901')
    expect(createDefaultSaveSlotName('guangzhou', new Date(2026, 7, 27, 9, 30))).toBe(
      'guangzhou0827',
    )
  })

  it('names park copies without colliding with existing archives', () => {
    expect(createCopiedSaveSlotName('环礁潟湖乐园', [])).toBe('环礁潟湖乐园 副本')
    expect(createCopiedSaveSlotName('环礁潟湖乐园', ['环礁潟湖乐园 副本'])).toBe(
      '环礁潟湖乐园 副本 2',
    )
  })

  it('creates a stable UUID identity and renames without changing it', () => {
    const slot = createSaveSlot({
      ownerScope: 'guest:test',
      themeId: 'sydney',
      name: '海港乐园',
      id: 'f273f611-a326-481b-ae7d-38179052c5f0',
      now: '2026-07-22T01:00:00.000Z',
    })
    const renamed = renameSaveSlot(slot, '海港乐园二号', '2026-07-22T02:00:00.000Z')
    expect(renamed).toMatchObject({
      id: slot.id,
      themeId: 'sydney',
      name: '海港乐园二号',
      createdAt: slot.createdAt,
      updatedAt: '2026-07-22T02:00:00.000Z',
    })
    expect(getSaveSlotStorageKey(slot.ownerScope, slot.id)).toContain(slot.id)
  })

  it('persists one guest installation scope', () => {
    const values = new Map<string, string>()
    const storage: Storage = {
      get length() {
        return values.size
      },
      clear: () => values.clear(),
      getItem: (key: string) => values.get(key) ?? null,
      key: (index: number) => [...values.keys()][index] ?? null,
      removeItem: (key: string) => {
        values.delete(key)
      },
      setItem: (key: string, value: string) => {
        values.set(key, value)
      },
    }
    expect(getGuestOwnerScope(storage, () => 'installation-1')).toBe('guest:installation-1')
    expect(getGuestOwnerScope(storage, () => 'installation-2')).toBe('guest:installation-1')
  })

  it('lists slots by owner and theme without leaking another scope', async () => {
    const repository = new MemorySaveSlotRepository()
    const first = createSaveSlot({
      ownerScope: 'guest:a',
      themeId: 'sydney',
      name: 'A',
      id: 'a',
      now: '2026-07-22T01:00:00.000Z',
    })
    const second = createSaveSlot({
      ownerScope: 'guest:b',
      themeId: 'sydney',
      name: 'B',
      id: 'b',
      now: '2026-07-22T02:00:00.000Z',
    })
    await repository.save(first)
    await repository.save(second)
    expect(await repository.list('guest:a', 'sydney')).toEqual([first])
  })

  it('updates from the latest stored slot instead of overwriting newer sync metadata', async () => {
    const repository = new MemorySaveSlotRepository()
    const slot = createSaveSlot({
      ownerScope: 'guest:a',
      themeId: 'sydney',
      name: 'A',
      id: 'a',
    })
    await repository.save({ ...slot, cloudRevision: 4, dirty: false, syncState: 'synced' })

    await repository.update(slot.ownerScope, slot.id, (current) => ({
      ...current,
      dirty: true,
      localRevision: current.localRevision + 1,
      syncState: 'syncing',
    }))

    expect(await repository.get(slot.ownerScope, slot.id)).toMatchObject({
      cloudRevision: 4,
      dirty: true,
      localRevision: 1,
      syncState: 'syncing',
    })
  })
})
