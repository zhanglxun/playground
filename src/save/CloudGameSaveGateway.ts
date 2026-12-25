import type { SupabaseClient } from '@supabase/supabase-js'

import { migrateGameSave } from './GameSaveMigration'
import type { GameSave } from './GameSave'
import type { SaveSlot } from './SaveSlot'

const LIST_COLUMNS =
  'id,user_id,theme_id,slot_name,payload_hash,save_version,summary,revision,saved_at,deleted_at,created_at,updated_at'
const FULL_COLUMNS = `${LIST_COLUMNS},payload`
/** Supabase（PostgREST）默认的单次返回行数上限。 */
const LIST_ROW_LIMIT = 1000
export const MAX_CLOUD_SAVE_BYTES = 1_000_000

export interface CloudSaveSummary {
  id: string
  userId: string
  themeId: string
  slotName: string
  payloadHash: string | null
  saveVersion: number | null
  summary: Record<string, unknown> | null
  revision: number
  savedAt: string | null
  deletedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface CloudSaveRecord extends CloudSaveSummary {
  payload: GameSave | null
  /** True when load() upgraded an older payload after validating its raw schema version. */
  payloadWasMigrated?: boolean
}

export interface CloudSaveWrite {
  slot: SaveSlot
  userId: string
  payload: GameSave | null
  payloadHash: string | null
}

export class CloudGameSaveGateway {
  constructor(private readonly client: SupabaseClient) {}

  async list(themeId: string): Promise<CloudSaveSummary[]> {
    const { data, error } = await this.client
      .from('game_saves')
      .select(LIST_COLUMNS)
      .eq('theme_id', themeId)
      .order('updated_at', { ascending: false })
    if (error) throw new CloudSaveError(error.code ?? 'cloud-list-failed', error.message)
    return (data ?? []).map(toSummary)
  }

  async listThemes(themeIds: readonly string[]): Promise<CloudSaveSummary[]> {
    if (themeIds.length === 0) return []
    const { data, error } = await this.client
      .from('game_saves')
      .select(LIST_COLUMNS)
      .in('theme_id', themeIds)
      .order('updated_at', { ascending: false })
    if (error) throw new CloudSaveError(error.code ?? 'cloud-list-failed', error.message)
    const rows = data ?? []
    // 服务端单次最多回这么多行；到顶说明可能被截断，退回逐个主题取，不漏乐园。
    if (rows.length >= LIST_ROW_LIMIT)
      return (await Promise.all(themeIds.map((themeId) => this.list(themeId)))).flat()
    return rows.map(toSummary)
  }

  async load(slotId: string): Promise<CloudSaveRecord | null> {
    const { data, error } = await this.client
      .from('game_saves')
      .select(FULL_COLUMNS)
      .eq('id', slotId)
      .maybeSingle()
    if (error) throw new CloudSaveError(error.code ?? 'cloud-load-failed', error.message)
    return data ? toRecord(data) : null
  }

  async insert(write: CloudSaveWrite): Promise<CloudSaveSummary> {
    const { data, error } = await this.client
      .from('game_saves')
      .insert(toWriteRow(write))
      .select(LIST_COLUMNS)
      .single()
    if (error) throw new CloudSaveError(error.code ?? 'cloud-insert-failed', error.message)
    return toSummary(data)
  }

  async conditionalUpdate(
    write: CloudSaveWrite,
    baseRevision: number,
  ): Promise<CloudSaveSummary | null> {
    const { data, error } = await this.client
      .from('game_saves')
      .update(toWriteRow(write))
      .eq('id', write.slot.id)
      .eq('revision', baseRevision)
      .select(LIST_COLUMNS)
      .maybeSingle()
    if (error) throw new CloudSaveError(error.code ?? 'cloud-update-failed', error.message)
    return data ? toSummary(data) : null
  }

  /**
   * Renaming is metadata-only: never resend or rewrite the potentially large
   * gameplay payload when only the archive label has changed.
   */
  async conditionalRename(
    slotId: string,
    name: string,
    baseRevision: number,
  ): Promise<CloudSaveSummary | null> {
    const { data, error } = await this.client
      .from('game_saves')
      .update({ slot_name: name })
      .eq('id', slotId)
      .eq('revision', baseRevision)
      .select(LIST_COLUMNS)
      .maybeSingle()
    if (error) throw new CloudSaveError(error.code ?? 'cloud-rename-failed', error.message)
    return data ? toSummary(data) : null
  }
}

export class CloudSaveError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

function toWriteRow(write: CloudSaveWrite): Record<string, unknown> {
  const deleted = Boolean(write.slot.deletedAt)
  if (!deleted && write.payload) {
    const payloadBytes = new TextEncoder().encode(JSON.stringify(write.payload)).byteLength
    if (payloadBytes > MAX_CLOUD_SAVE_BYTES) {
      throw new CloudSaveError(
        'cloud-payload-too-large',
        `存档大小 ${payloadBytes} 字节超过云同步上限 ${MAX_CLOUD_SAVE_BYTES} 字节`,
      )
    }
  }
  return {
    id: write.slot.id,
    user_id: write.userId,
    theme_id: write.slot.themeId,
    slot_name: write.slot.name,
    payload: deleted ? null : write.payload,
    payload_hash: deleted ? null : write.payloadHash,
    save_version: deleted ? null : write.payload?.version,
    summary: deleted || !write.payload ? null : createSummary(write.payload),
    saved_at: deleted ? null : write.payload?.savedAt,
    deleted_at: write.slot.deletedAt ?? null,
  }
}

function createSummary(save: GameSave): Record<string, unknown> {
  return {
    coins: save.resources.coins,
    facilities: save.facilities.length,
    elapsedGameSeconds: save.statistics.elapsedGameSeconds,
  }
}

function toSummary(row: Record<string, unknown>): CloudSaveSummary {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    themeId: String(row.theme_id),
    slotName: String(row.slot_name),
    payloadHash: typeof row.payload_hash === 'string' ? row.payload_hash : null,
    saveVersion: typeof row.save_version === 'number' ? row.save_version : null,
    summary: isRecord(row.summary) ? row.summary : null,
    revision: Number(row.revision),
    savedAt: typeof row.saved_at === 'string' ? row.saved_at : null,
    deletedAt: typeof row.deleted_at === 'string' ? row.deleted_at : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }
}

function toRecord(row: Record<string, unknown>): CloudSaveRecord {
  const summary = toSummary(row)
  if (summary.deletedAt) return { ...summary, payload: null }
  if (row.payload === null || row.payload === undefined) {
    throw new CloudSaveError('cloud-payload-missing', '云端乐园缺少存档内容')
  }
  if (!isRecord(row.payload)) {
    throw new CloudSaveError('cloud-payload-missing', '云端乐园存档内容格式无效')
  }
  // Checked against the version actually stored in the payload blob, before
  // migration runs. migrateGameSave() always advances a loaded save's
  // `version` field to whatever this client currently supports, so any save
  // last written by an older client version would otherwise fail this check
  // on every load — and since the failure is thrown here, before the synced
  // client ever gets a chance to write the corrected version back, it can
  // never heal itself. The park is stuck permanently reporting a sync error.
  // Comparing the raw, un-migrated version still catches genuine corruption
  // (the metadata column disagreeing with what's actually in the blob).
  if (row.payload.version !== summary.saveVersion) {
    throw new CloudSaveError('cloud-version-mismatch', '云端存档版本元数据不一致')
  }
  const rawVersion = row.payload.version
  const payload = migrateGameSave(row.payload)
  if (payload.themeId !== summary.themeId) {
    throw new CloudSaveError('cloud-theme-mismatch', '云端乐园主题与存档内容不一致')
  }
  return { ...summary, payload, payloadWasMigrated: rawVersion !== payload.version }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
