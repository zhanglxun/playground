import type { GameSave } from './GameSave'
import { migrateGameSave } from './GameSaveMigration'
import type { CloudSaveRecord } from './CloudGameSaveGateway'
import {
  DEFAULT_SAVE_DATABASE_NAME,
  GAME_SAVES_STORE,
  openSaveDatabase,
  SAVE_SLOTS_STORE,
} from './SaveDatabase'
import type { SaveSlot } from './SaveSlot'

interface StoredSave {
  slotId: string
  save: GameSave
}

export interface LocalSavePersistencePort {
  loadSnapshot(
    ownerScope: string,
    slotId: string,
    storageKey: string,
  ): Promise<{
    slot: SaveSlot
    save: GameSave | null
  } | null>
  commitGameSave(input: {
    ownerScope: string
    slotId: string
    storageKey: string
    save: GameSave
  }): Promise<SaveSlot>
  applyRemoteContent(input: {
    ownerScope: string
    slotId: string
    storageKey: string
    expectedLocalRevision: number
    remote: CloudSaveRecord
    remoteContentHash: string | null
  }): Promise<SaveSlot | null>
}

export class IndexedDbLocalSavePersistence implements LocalSavePersistencePort {
  private readonly databaseName: string
  private readonly factory: IDBFactory
  private databasePromise?: Promise<IDBDatabase>

  constructor(options: { databaseName?: string; indexedDB?: IDBFactory } = {}) {
    this.databaseName = options.databaseName ?? DEFAULT_SAVE_DATABASE_NAME
    const factory = options.indexedDB ?? globalThis.indexedDB
    if (!factory) throw new Error('当前环境不支持 IndexedDB')
    this.factory = factory
  }

  async loadSnapshot(ownerScope: string, slotId: string, storageKey: string) {
    const database = await this.open()
    return new Promise<{ slot: SaveSlot; save: GameSave | null } | null>((resolve, reject) => {
      const transaction = database.transaction([GAME_SAVES_STORE, SAVE_SLOTS_STORE], 'readonly')
      const slotRequest = transaction.objectStore(SAVE_SLOTS_STORE).get([ownerScope, slotId])
      const saveRequest = transaction.objectStore(GAME_SAVES_STORE).get(storageKey)
      let slot: SaveSlot | undefined
      let stored: StoredSave | undefined
      slotRequest.onsuccess = () => {
        slot = slotRequest.result as SaveSlot | undefined
      }
      saveRequest.onsuccess = () => {
        stored = saveRequest.result as StoredSave | undefined
      }
      transaction.oncomplete = () => {
        try {
          resolve(slot ? { slot, save: stored ? migrateGameSave(stored.save) : null } : null)
        } catch (error) {
          reject(error)
        }
      }
      transaction.onerror = () => reject(transaction.error ?? new Error('无法读取本机存档快照'))
      transaction.onabort = () => reject(transaction.error ?? new Error('本机存档快照事务已中止'))
    })
  }

  async commitGameSave(input: {
    ownerScope: string
    slotId: string
    storageKey: string
    save: GameSave
  }): Promise<SaveSlot> {
    const save = migrateGameSave(input.save)
    return this.transaction(async ({ saves, slots, fail }) => {
      const current = await request<SaveSlot | undefined>(
        slots.get([input.ownerScope, input.slotId]),
        fail,
      )
      if (!current) throw new Error('找不到需要保存的乐园')
      const updated: SaveSlot = {
        ...current,
        updatedAt: save.savedAt,
        dirty: true,
        localRevision: (current.localRevision ?? 0) + 1,
        syncState: current.cloudRevision === undefined ? 'local-only' : 'syncing',
        lastSyncErrorCode: undefined,
        summary: { coins: save.resources.coins, savedAt: save.savedAt },
        hasPayload: true,
      }
      await request(saves.put({ slotId: input.storageKey, save } satisfies StoredSave), fail)
      await request(slots.put(updated), fail)
      return updated
    })
  }

  async applyRemoteContent(input: {
    ownerScope: string
    slotId: string
    storageKey: string
    expectedLocalRevision: number
    remote: CloudSaveRecord
    remoteContentHash: string | null
  }): Promise<SaveSlot | null> {
    return this.transaction(async ({ saves, slots, fail }) => {
      const current = await request<SaveSlot | undefined>(
        slots.get([input.ownerScope, input.slotId]),
        fail,
      )
      if (!current) throw new Error('本机乐园在同步过程中消失')
      if ((current.localRevision ?? 0) !== input.expectedLocalRevision) return null
      if ((current.cloudRevision ?? -1) > input.remote.revision) return null
      if (input.remote.deletedAt) await request(saves.delete(input.storageKey), fail)
      else if (input.remote.payload) {
        await request(
          saves.put({
            slotId: input.storageKey,
            save: migrateGameSave(input.remote.payload),
          } satisfies StoredSave),
          fail,
        )
      } else throw new Error('云端乐园缺少存档内容')
      const updated: SaveSlot = {
        ...current,
        name: input.remote.slotName,
        updatedAt: input.remote.updatedAt,
        dirty: false,
        localRevision: (current.localRevision ?? 0) + 1,
        cloudRevision: input.remote.revision,
        cloudPayloadHash: input.remote.payloadHash ?? undefined,
        cloudContentHash: input.remoteContentHash ?? undefined,
        cloudSlotName: input.remote.slotName,
        cloudDeletedAt: input.remote.deletedAt,
        lastSyncedAt: new Date().toISOString(),
        lastSyncErrorCode: undefined,
        deletedAt: input.remote.deletedAt ?? undefined,
        syncState: 'synced',
        hasPayload: Boolean(input.remote.payload && !input.remote.deletedAt),
        summary: input.remote.payload
          ? { coins: input.remote.payload.resources.coins, savedAt: input.remote.payload.savedAt }
          : current.summary,
      }
      await request(slots.put(updated), fail)
      return updated
    })
  }

  private open() {
    this.databasePromise ??= openSaveDatabase({
      databaseName: this.databaseName,
      indexedDB: this.factory,
    })
    return this.databasePromise
  }

  private async transaction<T>(
    work: (stores: {
      saves: IDBObjectStore
      slots: IDBObjectStore
      fail: (error: unknown) => void
    }) => Promise<T>,
  ): Promise<T> {
    const database = await this.open()
    return new Promise<T>((resolve, reject) => {
      const transaction = database.transaction([GAME_SAVES_STORE, SAVE_SLOTS_STORE], 'readwrite')
      let value: T
      let workError: unknown
      const fail = (error: unknown) => {
        workError = error
        try {
          transaction.abort()
        } catch {
          /* already inactive */
        }
      }
      void work({
        saves: transaction.objectStore(GAME_SAVES_STORE),
        slots: transaction.objectStore(SAVE_SLOTS_STORE),
        fail,
      }).then((result) => {
        value = result
      }, fail)
      transaction.oncomplete = () => resolve(value)
      transaction.onerror = () =>
        reject(workError ?? transaction.error ?? new Error('本机存档事务失败'))
      transaction.onabort = () =>
        reject(workError ?? transaction.error ?? new Error('本机存档事务已中止'))
    })
  }
}

function request<T>(operation: IDBRequest<T>, fail: (error: unknown) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    operation.onsuccess = () => resolve(operation.result)
    operation.onerror = () => {
      const error = operation.error ?? new Error('本机存档操作失败')
      fail(error)
      reject(error)
    }
  })
}
