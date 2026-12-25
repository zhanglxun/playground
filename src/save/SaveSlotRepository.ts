import {
  DEFAULT_SAVE_DATABASE_NAME,
  openSaveDatabase,
  SAVE_SLOTS_BY_OWNER_LEGACY_INDEX,
  SAVE_SLOTS_BY_OWNER_THEME_INDEX,
  SAVE_SLOTS_STORE,
} from './SaveDatabase'
import type { SaveSlot } from './SaveSlot'

export interface SaveSlotRepository {
  list(ownerScope: string, themeId: string): Promise<SaveSlot[]>
  /** 这位玩家的全部槽位，一次查完；每个主题内的顺序与 `list` 相同。 */
  listByOwner(ownerScope: string): Promise<SaveSlot[]>
  get(ownerScope: string, slotId: string): Promise<SaveSlot | null>
  findByLegacySlot(ownerScope: string, legacySlotId: string): Promise<SaveSlot | null>
  save(slot: SaveSlot): Promise<void>
  update(
    ownerScope: string,
    slotId: string,
    updater: (slot: SaveSlot) => SaveSlot,
  ): Promise<SaveSlot | null>
  delete(ownerScope: string, slotId: string): Promise<void>
}

const cloneSlot = (slot: SaveSlot): SaveSlot => ({
  ...structuredClone(slot),
  localRevision: slot.localRevision ?? 0,
})

export class MemorySaveSlotRepository implements SaveSlotRepository {
  private readonly slots = new Map<string, SaveSlot>()

  async list(ownerScope: string, themeId: string): Promise<SaveSlot[]> {
    return [...this.slots.values()]
      .filter((slot) => slot.ownerScope === ownerScope && slot.themeId === themeId)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .map(cloneSlot)
  }

  async listByOwner(ownerScope: string): Promise<SaveSlot[]> {
    return [...this.slots.values()]
      .filter((slot) => slot.ownerScope === ownerScope)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .map(cloneSlot)
  }

  async get(ownerScope: string, slotId: string): Promise<SaveSlot | null> {
    const slot = this.slots.get(this.key(ownerScope, slotId))
    return slot ? cloneSlot(slot) : null
  }

  async findByLegacySlot(ownerScope: string, legacySlotId: string): Promise<SaveSlot | null> {
    const slot = [...this.slots.values()].find(
      (candidate) => candidate.ownerScope === ownerScope && candidate.legacySlotId === legacySlotId,
    )
    return slot ? cloneSlot(slot) : null
  }

  async save(slot: SaveSlot): Promise<void> {
    this.slots.set(this.key(slot.ownerScope, slot.id), cloneSlot(slot))
  }

  async update(
    ownerScope: string,
    slotId: string,
    updater: (slot: SaveSlot) => SaveSlot,
  ): Promise<SaveSlot | null> {
    const key = this.key(ownerScope, slotId)
    const current = this.slots.get(key)
    if (!current) return null
    const updated = cloneSlot(updater(cloneSlot(current)))
    this.slots.set(key, updated)
    return cloneSlot(updated)
  }

  async delete(ownerScope: string, slotId: string): Promise<void> {
    this.slots.delete(this.key(ownerScope, slotId))
  }

  private key(ownerScope: string, slotId: string): string {
    return `${ownerScope}\u0000${slotId}`
  }
}

export interface IndexedDbSaveSlotRepositoryOptions {
  databaseName?: string
  indexedDB?: IDBFactory
}

export class IndexedDbSaveSlotRepository implements SaveSlotRepository {
  private readonly databaseName: string
  private readonly factory: IDBFactory
  private databasePromise?: Promise<IDBDatabase>

  constructor(options: IndexedDbSaveSlotRepositoryOptions = {}) {
    this.databaseName = options.databaseName ?? DEFAULT_SAVE_DATABASE_NAME
    const factory = options.indexedDB ?? globalThis.indexedDB
    if (!factory) throw new Error('当前环境不支持 IndexedDB')
    this.factory = factory
  }

  async list(ownerScope: string, themeId: string): Promise<SaveSlot[]> {
    const slots = await this.request<SaveSlot[]>('readonly', (store) =>
      store.index(SAVE_SLOTS_BY_OWNER_THEME_INDEX).getAll([ownerScope, themeId]),
    )
    return slots.map(cloneSlot).sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
  }

  async listByOwner(ownerScope: string): Promise<SaveSlot[]> {
    // 复合键里数组排在任何字符串之后，`[owner, []]` 正好是这位玩家所有主题的上界。
    const slots = await this.request<SaveSlot[]>('readonly', (store) =>
      store
        .index(SAVE_SLOTS_BY_OWNER_THEME_INDEX)
        .getAll(IDBKeyRange.bound([ownerScope], [ownerScope, []])),
    )
    return slots.map(cloneSlot).sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
  }

  async get(ownerScope: string, slotId: string): Promise<SaveSlot | null> {
    const slot = await this.request<SaveSlot | undefined>('readonly', (store) =>
      store.get([ownerScope, slotId]),
    )
    return slot ? cloneSlot(slot) : null
  }

  async findByLegacySlot(ownerScope: string, legacySlotId: string): Promise<SaveSlot | null> {
    const slot = await this.request<SaveSlot | undefined>('readonly', (store) =>
      store.index(SAVE_SLOTS_BY_OWNER_LEGACY_INDEX).get([ownerScope, legacySlotId]),
    )
    return slot ? cloneSlot(slot) : null
  }

  async save(slot: SaveSlot): Promise<void> {
    await this.request('readwrite', (store) => store.put(cloneSlot(slot)))
  }

  async update(
    ownerScope: string,
    slotId: string,
    updater: (slot: SaveSlot) => SaveSlot,
  ): Promise<SaveSlot | null> {
    const database = await this.open()
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(SAVE_SLOTS_STORE, 'readwrite')
      const store = transaction.objectStore(SAVE_SLOTS_STORE)
      const request = store.get([ownerScope, slotId])
      let result: SaveSlot | null = null
      request.onsuccess = () => {
        const current = request.result as SaveSlot | undefined
        if (!current) return
        try {
          result = cloneSlot(updater(cloneSlot(current)))
          store.put(result)
        } catch (error) {
          transaction.abort()
          reject(error)
        }
      }
      request.onerror = () => reject(request.error ?? new Error('乐园槽位读取失败'))
      transaction.oncomplete = () => resolve(result ? cloneSlot(result) : null)
      transaction.onerror = () => reject(transaction.error ?? new Error('乐园槽位更新失败'))
      transaction.onabort = () => reject(transaction.error ?? new Error('乐园槽位事务已中止'))
    })
  }

  async delete(ownerScope: string, slotId: string): Promise<void> {
    await this.request('readwrite', (store) => store.delete([ownerScope, slotId]))
  }

  private open(): Promise<IDBDatabase> {
    this.databasePromise ??= openSaveDatabase({
      databaseName: this.databaseName,
      indexedDB: this.factory,
    })
    return this.databasePromise
  }

  private async request<T = undefined>(
    mode: IDBTransactionMode,
    operation: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    const database = await this.open()
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(SAVE_SLOTS_STORE, mode)
      const request = operation(transaction.objectStore(SAVE_SLOTS_STORE))
      let result: T
      request.onsuccess = () => {
        result = request.result
      }
      request.onerror = () => reject(request.error ?? new Error('乐园槽位操作失败'))
      transaction.oncomplete = () => resolve(result)
      transaction.onerror = () => reject(transaction.error ?? new Error('乐园槽位事务失败'))
      transaction.onabort = () => reject(transaction.error ?? new Error('乐园槽位事务已中止'))
    })
  }
}
