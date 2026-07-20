import { migrateGameSave } from './GameSaveMigration'
import type { GameSave } from './GameSave'

export interface GameSaveRepository {
  save(slotId: string, save: GameSave): Promise<void>
  load(slotId: string): Promise<GameSave | null>
  delete(slotId: string): Promise<void>
}

interface StoredSave {
  slotId: string
  save: GameSave
}

const validateSlotId = (slotId: string): void => {
  if (!slotId.trim()) throw new Error('存档槽位不能为空')
}

export class MemoryGameSaveRepository implements GameSaveRepository {
  private readonly slots = new Map<string, unknown>()

  async save(slotId: string, save: GameSave): Promise<void> {
    validateSlotId(slotId)
    this.slots.set(slotId, structuredClone(save))
  }

  async load(slotId: string): Promise<GameSave | null> {
    validateSlotId(slotId)
    const value = this.slots.get(slotId)
    return value === undefined ? null : migrateGameSave(value)
  }

  async delete(slotId: string): Promise<void> {
    validateSlotId(slotId)
    this.slots.delete(slotId)
  }
}

export interface IndexedDbGameSaveRepositoryOptions {
  databaseName?: string
  indexedDB?: IDBFactory
}

export class IndexedDbGameSaveRepository implements GameSaveRepository {
  private readonly databaseName: string
  private readonly factory: IDBFactory
  private databasePromise?: Promise<IDBDatabase>

  constructor(options: IndexedDbGameSaveRepositoryOptions = {}) {
    this.databaseName = options.databaseName ?? 'sydney-junior-park-manager'
    const factory = options.indexedDB ?? globalThis.indexedDB
    if (!factory) throw new Error('当前环境不支持 IndexedDB')
    this.factory = factory
  }

  async save(slotId: string, save: GameSave): Promise<void> {
    validateSlotId(slotId)
    await this.request('readwrite', (store) =>
      store.put({ slotId, save: migrateGameSave(save) } satisfies StoredSave),
    )
  }

  async load(slotId: string): Promise<GameSave | null> {
    validateSlotId(slotId)
    const result = await this.request<StoredSave | undefined>('readonly', (store) =>
      store.get(slotId),
    )
    return result ? migrateGameSave(result.save) : null
  }

  async delete(slotId: string): Promise<void> {
    validateSlotId(slotId)
    await this.request('readwrite', (store) => store.delete(slotId))
  }

  private open(): Promise<IDBDatabase> {
    this.databasePromise ??= new Promise((resolve, reject) => {
      const request = this.factory.open(this.databaseName, 1)
      request.onupgradeneeded = () => {
        const database = request.result
        if (!database.objectStoreNames.contains('game-saves'))
          database.createObjectStore('game-saves', { keyPath: 'slotId' })
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('无法打开存档数据库'))
      request.onblocked = () => reject(new Error('存档数据库升级被其他页面阻塞'))
    })
    return this.databasePromise
  }

  private async request<T = undefined>(
    mode: IDBTransactionMode,
    operation: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    const database = await this.open()
    return new Promise((resolve, reject) => {
      const transaction = database.transaction('game-saves', mode)
      const request = operation(transaction.objectStore('game-saves'))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('存档操作失败'))
      transaction.onabort = () => reject(transaction.error ?? new Error('存档事务已中止'))
    })
  }
}
