import type { CloudCollectionEntry, CloudCollectionPort } from './CloudCollectionGateway'
import { CloudCollectionError } from './CloudCollectionGateway'
import {
  COLLECTION_ENTRY_SCHEMA_VERSION,
  mergeCollectionEntries,
  recordCollectionCatch,
  sameCollectionContent,
  type CollectionCatch,
  type CollectionEntry,
  type CollectionRecordResult,
} from './CollectionEntry'
import type { CollectionEntryRepository } from './CollectionEntryRepository'

export type CollectionSyncResult =
  | { status: 'synced'; pulled: number; pushed: number }
  /** 云端还没建表（迁移没跑）：图鉴只存本机，下次再试。 */
  | { status: 'unavailable' }
  | { status: 'error'; error: Error }

/**
 * 图鉴的读写与同步。本机先写（钓到就算数，离线也算），登录后按条目和云端合并：
 * 拉云端 → 合进本机 → 把本机有改动的条目推上去 → 用云端返回的合并结果回写。
 *
 * 和乐园存档同步互不影响：图鉴同步失败不会让乐园显示同步错误，反过来也一样。
 * 条目挂在云端乐园（`game_saves.id` = 存档槽 id）上，乐园还没上云时推送会被
 * RLS 拒绝——那就留着 `dirty`，下次再推。
 */
export class CollectionService {
  private readonly queues = new Map<string, Promise<unknown>>()

  constructor(
    private readonly repository: CollectionEntryRepository,
    private readonly cloud: CloudCollectionPort | null,
  ) {}

  list(ownerScope: string, slotId: string): Promise<CollectionEntry[]> {
    return this.repository.list(ownerScope, slotId)
  }

  /** 记一次钓获。同一本图鉴里的写入排队执行，连钓两条不会互相覆盖。 */
  record(caught: CollectionCatch): Promise<CollectionRecordResult> {
    return this.serial(caught.ownerScope, caught.slotId, async () => {
      const existing = await this.repository.get(
        caught.ownerScope,
        caught.slotId,
        caught.collectionId,
        caught.entryId,
      )
      const result = recordCollectionCatch(existing, caught)
      await this.repository.put([result.entry])
      return result
    })
  }

  /** 复制乐园：图鉴跟着复制一本（新乐园的条目都要重新上云）。 */
  copy(ownerScope: string, fromSlotId: string, toOwnerScope: string, toSlotId: string) {
    return this.serial(toOwnerScope, toSlotId, async () => {
      const entries = await this.repository.list(ownerScope, fromSlotId)
      await this.repository.put(
        entries.map((entry) => ({
          ...entry,
          ownerScope: toOwnerScope,
          slotId: toSlotId,
          dirty: true,
          localRevision: 1,
        })),
      )
    })
  }

  /** 删除乐园：本机这一本清掉；云端由 `game_saves.deleted_at` 的触发器一起删。 */
  clear(ownerScope: string, slotId: string): Promise<void> {
    return this.serial(ownerScope, slotId, () => this.repository.clear(ownerScope, slotId))
  }

  sync(ownerScope: string, slotId: string): Promise<CollectionSyncResult> {
    const cloud = this.cloud
    if (!cloud) return Promise.resolve({ status: 'unavailable' })
    return this.serial(ownerScope, slotId, async () => {
      try {
        const remote = await cloud.list(slotId)
        const local = await this.repository.list(ownerScope, slotId)
        const byKey = new Map(local.map((entry) => [entryKey(entry), entry]))
        const pulled: CollectionEntry[] = []
        for (const row of remote) {
          const current = byKey.get(entryKey(row))
          const merged = current
            ? mergeCollectionEntries(current, row)
            : fromCloud(ownerScope, slotId, row)
          if (!current || !sameCollectionContent(current, merged)) {
            // 云端比本机多出来的部分：合进来；本机原有的改动（`dirty`）保留待推。
            pulled.push(merged)
            byKey.set(entryKey(merged), merged)
          }
        }
        await this.repository.put(pulled)

        const dirty = [...byKey.values()].filter((entry) => entry.dirty)
        if (dirty.length > 0) {
          const confirmed = await cloud.merge(dirty)
          // 推送期间本机又记了新的钓获：那条的 `localRevision` 变了，保留 `dirty`。
          const now = await this.repository.list(ownerScope, slotId)
          const latest = new Map(now.map((entry) => [entryKey(entry), entry]))
          const sent = new Map(dirty.map((entry) => [entryKey(entry), entry]))
          const settled: CollectionEntry[] = []
          for (const row of confirmed) {
            const current = latest.get(entryKey(row))
            const pushed = sent.get(entryKey(row))
            if (!current || !pushed) continue
            const merged = mergeCollectionEntries(current, row)
            settled.push(
              current.localRevision === pushed.localRevision ? { ...merged, dirty: false } : merged,
            )
          }
          await this.repository.put(settled)
        }
        return { status: 'synced', pulled: pulled.length, pushed: dirty.length }
      } catch (error) {
        if (error instanceof CloudCollectionError && error.schemaMissing)
          return { status: 'unavailable' }
        return { status: 'error', error: error instanceof Error ? error : new Error(String(error)) }
      }
    })
  }

  private serial<T>(ownerScope: string, slotId: string, task: () => Promise<T>): Promise<T> {
    const key = JSON.stringify([ownerScope, slotId])
    const previous = this.queues.get(key) ?? Promise.resolve()
    const next = previous.then(task, task)
    const settled = next.catch(() => undefined)
    this.queues.set(key, settled)
    void settled.then(() => {
      if (this.queues.get(key) === settled) this.queues.delete(key)
    })
    return next
  }
}

const entryKey = (entry: { collectionId: string; entryId: string }) =>
  `${entry.collectionId}\u0000${entry.entryId}`

function fromCloud(ownerScope: string, slotId: string, row: CloudCollectionEntry): CollectionEntry {
  return {
    ownerScope,
    slotId,
    collectionId: row.collectionId,
    entryId: row.entryId,
    catchCount: row.catchCount,
    bestSizeCm: row.bestSizeCm,
    firstCaughtAt: row.firstCaughtAt,
    lastCaughtAt: row.lastCaughtAt,
    schemaVersion: Math.max(row.schemaVersion, COLLECTION_ENTRY_SCHEMA_VERSION),
    dirty: false,
    localRevision: 0,
  }
}
