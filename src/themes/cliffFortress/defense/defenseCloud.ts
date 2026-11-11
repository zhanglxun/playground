import type { SupabaseClient } from '@supabase/supabase-js'

import type { DefenseCheckpoint } from './defenseSave'
import { toReportRow, type DefenseReportPort, type ReportUpload } from './defenseReportCloud'

/**
 * 海防检查点的云同步（表 `public.defense_checkpoints` 与 RPC `upsert_defense_checkpoint`，
 * 迁移 `20261109120000_create_defense_checkpoints.sql`；设计稿见
 * `docs/planning/1.18.0-崖岛海防-云存档数据结构.md`）。
 *
 * 这个文件只放：线上格式的转换、"谁更新"的比较规则、网关。什么时候推、什么时候拉、
 * 拉回来怎么套用，在 `defenseController.ts`。
 */

/** 同步元数据：一局的标识、开始时间、本局内的写入序号。随本机存档一起存。 */
export interface DefenseSyncMeta {
  runId: string
  /** ISO 时间。「重新开始」会换新 runId 与更晚的开始时间。 */
  runStartedAt: string
  seq: number
  /** 这次写入的客户端时间（ISO）。 */
  updatedAt: string
}

/** 一份完整的可同步记录：检查点 + 引导是否完成 + 同步元数据。 */
export interface DefenseCloudRecord {
  checkpoint: DefenseCheckpoint
  tutorialDone: boolean
  sync: DefenseSyncMeta
}

/** 云端读回来的原始记录：检查点内容还没校验（要用炮位表校验后才能用）。 */
export interface DefenseCloudRaw {
  checkpoint: unknown
  tutorialDone: boolean
  sync: DefenseSyncMeta
}

export interface DefenseCloudPort extends Partial<DefenseReportPort> {
  /** 这份乐园存档对应的云端海防存档；没有返回 null。 */
  load(saveId: string): Promise<DefenseCloudRaw | null>
  /** 条件写入：云端更新时不覆盖，`applied=false` 并把云端当前行返回。 */
  push(
    saveId: string,
    record: DefenseCloudRecord,
  ): Promise<{ remote: DefenseCloudRaw; applied: boolean }>
}

export const newRunMeta = (now: Date = new Date()): DefenseSyncMeta => ({
  runId: crypto.randomUUID(),
  runStartedAt: now.toISOString(),
  seq: 0,
  updatedAt: now.toISOString(),
})

/**
 * 谁更新（与服务端 RPC 同一规则）：不同局比 (开始时间, runId)；同一局比 (seq, 写入时间)。
 * 返回正数 = a 更新，负数 = b 更新，0 = 相同。
 */
export function compareSync(a: DefenseSyncMeta, b: DefenseSyncMeta): number {
  if (a.runId !== b.runId) {
    const t = Date.parse(a.runStartedAt) - Date.parse(b.runStartedAt)
    if (t !== 0) return Math.sign(t)
    return a.runId > b.runId ? 1 : -1
  }
  if (a.seq !== b.seq) return Math.sign(a.seq - b.seq)
  return Math.sign(Date.parse(a.updatedAt) - Date.parse(b.updatedAt))
}

/** 检查点里除标量列以外的内容（进 `payload`）。 */
export function toPayload(
  checkpoint: DefenseCheckpoint,
  tutorialDone: boolean,
): Record<string, unknown> {
  return {
    tension: checkpoint.tension,
    mothershipS: checkpoint.mothershipS,
    towers: checkpoint.towers.map((t) => ({
      padId: t.padId,
      kind: t.kind,
      state: t.state,
      hp: t.hp,
      angle: t.angle,
    })),
    salvaged: checkpoint.salvaged ?? [],
    // 1.18.3 R3：海障进 payload（jsonb），不动表结构；旧客户端读到多出来的键会忽略。
    ...(checkpoint.obstacles?.length ? { obstacles: checkpoint.obstacles } : {}),
    // 1.18.3 R4：母船伤损、被击沉的护卫舰、决战中——也只进 payload。
    ...(checkpoint.mothership ? { mothership: checkpoint.mothership } : {}),
    ...(checkpoint.escortsSunk ? { escortsSunk: checkpoint.escortsSunk } : {}),
    ...(checkpoint.decisive ? { decisive: true } : {}),
    ...(checkpoint.commander ? { commander: checkpoint.commander } : {}),
    ...(checkpoint.income ? { income: checkpoint.income } : {}),
    flags: { tutorialDone },
  }
}

/** RPC 参数（`p_` 前缀）。 */
export function toRpcParams(saveId: string, record: DefenseCloudRecord): Record<string, unknown> {
  const c = record.checkpoint
  return {
    p_save_id: saveId,
    p_run_id: record.sync.runId,
    p_run_started_at: record.sync.runStartedAt,
    p_seq: record.sync.seq,
    p_schema_version: c.version,
    p_act: c.act,
    p_assault: c.assault,
    p_total_assaults: c.totalAssaults,
    p_in_prep: c.prep === true,
    p_coins: Math.round(c.coins),
    p_core_hp: c.coreHp,
    p_best: c.best,
    p_payload: toPayload(c, record.tutorialDone),
    p_client_updated_at: record.sync.updatedAt,
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object'

/** 把数据库的一行还原成"待校验的检查点 + 元数据"；形状不对返回 null。 */
export function fromRow(row: unknown): DefenseCloudRaw | null {
  if (!isObject(row) || !isObject(row.payload)) return null
  const p = row.payload
  if (
    typeof row.run_id !== 'string' ||
    typeof row.run_started_at !== 'string' ||
    typeof row.client_updated_at !== 'string' ||
    typeof row.seq !== 'number' ||
    Number.isNaN(Date.parse(row.run_started_at)) ||
    Number.isNaN(Date.parse(row.client_updated_at))
  )
    return null
  const flags = isObject(p.flags) ? p.flags : {}
  return {
    checkpoint: {
      version: row.schema_version,
      act: row.act,
      assault: row.assault,
      totalAssaults: row.total_assaults,
      ...(row.in_prep === true ? { prep: true } : {}),
      coins: row.coins,
      coreHp: row.core_hp,
      best: row.best,
      tension: p.tension,
      mothershipS: p.mothershipS,
      towers: p.towers,
      salvaged: Array.isArray(p.salvaged) && p.salvaged.length > 0 ? p.salvaged : undefined,
      commander: p.commander,
      income: p.income,
      obstacles: p.obstacles,
      mothership: p.mothership,
      escortsSunk: p.escortsSunk,
      decisive: p.decisive,
    },
    tutorialDone: flags.tutorialDone === true,
    sync: {
      runId: row.run_id,
      runStartedAt: new Date(row.run_started_at).toISOString(),
      seq: row.seq,
      updatedAt: new Date(row.client_updated_at).toISOString(),
    },
  }
}

export class CloudDefenseCheckpointGateway implements DefenseCloudPort {
  constructor(private readonly client: SupabaseClient) {}

  async load(saveId: string): Promise<DefenseCloudRaw | null> {
    const { data, error } = await this.client
      .from('defense_checkpoints')
      .select('*')
      .eq('save_id', saveId)
      .maybeSingle()
    if (error) throw new Error(`${error.code ?? 'defense-load-failed'}: ${error.message}`)
    return data ? fromRow(data) : null
  }

  async push(
    saveId: string,
    record: DefenseCloudRecord,
  ): Promise<{ remote: DefenseCloudRaw; applied: boolean }> {
    const { data, error } = await this.client.rpc(
      'upsert_defense_checkpoint',
      toRpcParams(saveId, record),
    )
    if (error) throw new Error(`${error.code ?? 'defense-push-failed'}: ${error.message}`)
    const first: unknown = Array.isArray(data) ? data[0] : data
    const remote = isObject(first) ? fromRow(first.checkpoint) : null
    if (!remote || !isObject(first)) throw new Error('defense-push-failed: 云端返回格式不对')
    return { remote, applied: first.applied === true }
  }

  /** 战报（表 `defense_battle_reports`）：一份一行，只追加；重复的 id 跳过。 */
  async insertReports(saveId: string, uploads: readonly ReportUpload[]): Promise<void> {
    if (uploads.length === 0) return
    const { data, error: authError } = await this.client.auth.getSession()
    const userId = data.session?.user.id
    if (authError || !userId) throw new Error('auth: 未登录，战报留在本机')
    const { error } = await this.client
      .from('defense_battle_reports')
      .upsert(
        uploads.map((u) => toReportRow({ ...u, saveId }, userId)),
        { onConflict: 'id', ignoreDuplicates: true },
      )
    if (error) throw new Error(`${error.code ?? 'defense-report-insert-failed'}: ${error.message}`)
  }
}
