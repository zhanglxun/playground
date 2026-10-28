import type { CollectionEntry } from './CollectionEntry'
import {
  COLLECTION_ENTRIES_BY_OWNER_SLOT_INDEX,
  COLLECTION_ENTRIES_STORE,
  DEFAULT_SAVE_DATABASE_NAME,
  openSaveDatabase,
} from './SaveDatabase'

/** 本机图鉴：主键 `[ownerScope, slotId, collectionId, entryId]`，按乐园存档槽列出。 */
export interface CollectionEntryRepository {
  get(
    ownerScope: string,
    slotId: string,
    collectionId: string,
    entryId: string,
  ): Promise<CollectionEntry | null>
  list(ownerScope: string, slotId: string): Promise<CollectionEntry[]>
  put(entries: readonly CollectionEntry[]): Promise<void>
  /** 删除乐园、或云端已删除这个乐园时：清掉这一本。 */
  clear(ownerScope: string, slotId: string): Promise<void>
}

const clone = (entry: CollectionEntry): CollectionEntry => structuredClone(entry)
const key = (entry: Pick<CollectionEntry, 'ownerScope' | 'slotId' | 'collectionId' | 'entryId'>) =>
  JSON.stringify([entry.ownerScope, entry.slotId, entry.collectionId, entry.entryId])

export class MemoryCollectionEntryRepository implements CollectionEntryRepository {
  private readonly entries = new Map<string, CollectionEntry>()

  async get(ownerScope: string, slotId: string, collectionId: string, entryId: string) {
    const entry = this.entries.get(key({ ownerScope, slotId, collectionId, entryId }))
    return entry ? clone(entry) : null
  }

  async list(ownerScope: string, slotId: string): Promise<CollectionEntry[]> {
    return [...this.entries.values()]
      .filter((entry) => entry.ownerScope === ownerScope && entry.slotId === slotId)
      .map(clone)
  }

  async put(entries: readonly CollectionEntry[]): Promise<void> {
    for (const entry of entries) this.entries.set(key(entry), clone(entry))
  }

  async clear(ownerScope: string, slotId: string): Promise<void> {
    for (const entry of await this.list(ownerScope, slotId)) this.entries.delete(key(entry))
  }
}

export interface IndexedDbCollectionEntryRepositoryOptions {
  databaseName?: string
  indexedDB?: IDBFactory
}

export class IndexedDbCollectionEntryRepository implements CollectionEntryRepository {
  private readonly databaseName: string
  private readonly factory: IDBFactory
  private databasePromise?: Promise<IDBDatabase>

  constructor(options: IndexedDbCollectionEntryRepositoryOptions = {}) {
    this.databaseName = options.databaseName ?? DEFAULT_SAVE_DATABASE_NAME
    const factory = options.indexedDB ?? globalThis.indexedDB
    if (!factory) throw new Error('当前环境不支持 IndexedDB')
    this.factory = factory
  }

  async get(ownerScope: string, slotId: string, collectionId: string, entryId: string) {
    const entry = await this.request<CollectionEntry | undefined>('readonly', (store) =>
      store.get([ownerScope, slotId, collectionId, entryId]),
    )
    return entry ? clone(entry) : null
  }

  async list(ownerScope: string, slotId: string): Promise<CollectionEntry[]> {
    const entries = await this.request<CollectionEntry[]>('readonly', (store) =>
      store.index(COLLECTION_ENTRIES_BY_OWNER_SLOT_INDEX).getAll([ownerScope, slotId]),
    )
    return entries.map(clone)
  }

  async put(entries: readonly CollectionEntry[]): Promise<void> {
    if (entries.length === 0) return
    await this.transaction((store) => {
      for (const entry of entries) store.put(clone(entry))
    })
  }

  async clear(ownerScope: string, slotId: string): Promise<void> {
    const entries = await this.list(ownerScope, slotId)
    if (entries.length === 0) return
    await this.transaction((store) => {
      for (const entry of entries)
        store.delete([entry.ownerScope, entry.slotId, entry.collectionId, entry.entryId])
    })
  }

  private open(): Promise<IDBDatabase> {
    this.databasePromise ??= openSaveDatabase({
      databaseName: this.databaseName,
      indexedDB: this.factory,
    })
    return this.databasePromise
  }

  private async transaction(write: (store: IDBObjectStore) => void): Promise<void> {
    const database = await this.open()
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(COLLECTION_ENTRIES_STORE, 'readwrite')
      write(transaction.objectStore(COLLECTION_ENTRIES_STORE))
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error ?? new Error('图鉴写入失败'))
      transaction.onabort = () => reject(transaction.error ?? new Error('图鉴写入事务已中止'))
    })
  }

  private async request<T>(
    mode: IDBTransactionMode,
    operation: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    const database = await this.open()
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(COLLECTION_ENTRIES_STORE, mode)
      const request = operation(transaction.objectStore(COLLECTION_ENTRIES_STORE))
      let result: T
      request.onsuccess = () => {
        result = request.result
      }
      request.onerror = () => reject(request.error ?? new Error('图鉴读取失败'))
      transaction.oncomplete = () => resolve(result)
      transaction.onerror = () => reject(transaction.error ?? new Error('图鉴事务失败'))
      transaction.onabort = () => reject(transaction.error ?? new Error('图鉴事务已中止'))
    })
  }
}
