import {
  DEFAULT_SAVE_DATABASE_NAME,
  openSaveDatabase,
  RECOVERY_CANDIDATES_BY_OWNER_SLOT_INDEX,
  RECOVERY_CANDIDATES_STORE,
} from './SaveDatabase'
import type { RecoveryCandidate } from './RecoveryCandidate'

export interface RecoveryCandidateRepository {
  save(candidate: RecoveryCandidate): Promise<void>
  list(ownerScope: string, slotId: string): Promise<RecoveryCandidate[]>
  clear(ownerScope: string, slotId: string): Promise<void>
}

const cloneCandidate = (candidate: RecoveryCandidate): RecoveryCandidate =>
  structuredClone(candidate)

export class MemoryRecoveryCandidateRepository implements RecoveryCandidateRepository {
  private readonly candidates = new Map<string, RecoveryCandidate>()

  async save(candidate: RecoveryCandidate): Promise<void> {
    this.candidates.set(candidate.id, cloneCandidate(candidate))
  }

  async list(ownerScope: string, slotId: string): Promise<RecoveryCandidate[]> {
    return [...this.candidates.values()]
      .filter((candidate) => candidate.ownerScope === ownerScope && candidate.slotId === slotId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .map(cloneCandidate)
  }

  async clear(ownerScope: string, slotId: string): Promise<void> {
    for (const candidate of await this.list(ownerScope, slotId)) {
      this.candidates.delete(candidate.id)
    }
  }
}

export interface IndexedDbRecoveryCandidateRepositoryOptions {
  databaseName?: string
  indexedDB?: IDBFactory
}

export class IndexedDbRecoveryCandidateRepository implements RecoveryCandidateRepository {
  private readonly databaseName: string
  private readonly factory: IDBFactory
  private databasePromise?: Promise<IDBDatabase>

  constructor(options: IndexedDbRecoveryCandidateRepositoryOptions = {}) {
    this.databaseName = options.databaseName ?? DEFAULT_SAVE_DATABASE_NAME
    const factory = options.indexedDB ?? globalThis.indexedDB
    if (!factory) throw new Error('当前环境不支持 IndexedDB')
    this.factory = factory
  }

  async save(candidate: RecoveryCandidate): Promise<void> {
    await this.request('readwrite', (store) => store.put(cloneCandidate(candidate)))
  }

  async list(ownerScope: string, slotId: string): Promise<RecoveryCandidate[]> {
    const candidates = await this.request<RecoveryCandidate[]>('readonly', (store) =>
      store.index(RECOVERY_CANDIDATES_BY_OWNER_SLOT_INDEX).getAll([ownerScope, slotId]),
    )
    return candidates
      .map(cloneCandidate)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
  }

  async clear(ownerScope: string, slotId: string): Promise<void> {
    const database = await this.open()
    const ids = await this.request<RecoveryCandidate[]>('readonly', (store) =>
      store.index(RECOVERY_CANDIDATES_BY_OWNER_SLOT_INDEX).getAll([ownerScope, slotId]),
    )
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(RECOVERY_CANDIDATES_STORE, 'readwrite')
      const store = transaction.objectStore(RECOVERY_CANDIDATES_STORE)
      for (const candidate of ids) store.delete(candidate.id)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error ?? new Error('清理恢复候选失败'))
      transaction.onabort = () => reject(transaction.error ?? new Error('清理恢复候选事务已中止'))
    })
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
      const transaction = database.transaction(RECOVERY_CANDIDATES_STORE, mode)
      const request = operation(transaction.objectStore(RECOVERY_CANDIDATES_STORE))
      let result: T
      request.onsuccess = () => {
        result = request.result
      }
      request.onerror = () => reject(request.error ?? new Error('恢复候选操作失败'))
      transaction.oncomplete = () => resolve(result)
      transaction.onerror = () => reject(transaction.error ?? new Error('恢复候选事务失败'))
      transaction.onabort = () => reject(transaction.error ?? new Error('恢复候选事务已中止'))
    })
  }
}
