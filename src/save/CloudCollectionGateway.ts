import type { SupabaseClient } from '@supabase/supabase-js'

import type { CollectionEntry } from './CollectionEntry'

/** 云端一行图鉴（`public.collection_entries`）里客户端关心的部分。 */
export interface CloudCollectionEntry {
  saveId: string
  collectionId: string
  entryId: string
  catchCount: number
  bestSizeCm: number
  firstCaughtAt: string
  lastCaughtAt: string
  schemaVersion: number
}

export interface CloudCollectionPort {
  list(saveId: string): Promise<CloudCollectionEntry[]>
  /** 按条目合并上传，返回云端合并后的行（规则见迁移里的 `merge_collection_entries`）。 */
  merge(entries: readonly CollectionEntry[]): Promise<CloudCollectionEntry[]>
}

const COLUMNS =
  'save_id,collection_id,entry_id,catch_count,best_size_cm,first_caught_at,last_caught_at,schema_version'

/**
 * 云端表或合并函数还没建（迁移没跑）时 PostgREST 回的错误码：图鉴照样存本机，
 * 同步安静地跳过，不当作乐园同步失败。
 */
const MISSING_SCHEMA_CODES = new Set(['PGRST202', 'PGRST205', '42P01', '42883'])

export class CloudCollectionGateway implements CloudCollectionPort {
  constructor(private readonly client: SupabaseClient) {}

  async list(saveId: string): Promise<CloudCollectionEntry[]> {
    const { data, error } = await this.client
      .from('collection_entries')
      .select(COLUMNS)
      .eq('save_id', saveId)
    if (error) throw new CloudCollectionError(error.code ?? 'collection-list-failed', error.message)
    return (data ?? []).map(toEntry)
  }

  async merge(entries: readonly CollectionEntry[]): Promise<CloudCollectionEntry[]> {
    if (entries.length === 0) return []
    const { data, error } = await this.client.rpc('merge_collection_entries', {
      entries: entries.map((entry) => ({
        save_id: entry.slotId,
        collection_id: entry.collectionId,
        entry_id: entry.entryId,
        catch_count: entry.catchCount,
        best_size_cm: entry.bestSizeCm,
        first_caught_at: entry.firstCaughtAt,
        last_caught_at: entry.lastCaughtAt,
      })),
    })
    if (error)
      throw new CloudCollectionError(error.code ?? 'collection-merge-failed', error.message)
    return ((data ?? []) as Record<string, unknown>[]).map(toEntry)
  }
}

export class CloudCollectionError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
  }

  /** 云端还没建表：不是故障，只是这一步还不能同步。 */
  get schemaMissing(): boolean {
    return MISSING_SCHEMA_CODES.has(this.code)
  }
}

function toEntry(row: Record<string, unknown>): CloudCollectionEntry {
  return {
    saveId: String(row.save_id),
    collectionId: String(row.collection_id),
    entryId: String(row.entry_id),
    catchCount: Number(row.catch_count),
    bestSizeCm: Number(row.best_size_cm),
    firstCaughtAt: String(row.first_caught_at),
    lastCaughtAt: String(row.last_caught_at),
    schemaVersion: Number(row.schema_version ?? 1),
  }
}
