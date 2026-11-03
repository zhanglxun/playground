import type { SupabaseClient } from '@supabase/supabase-js'

import type { FishingCastRecord } from '../themes/shared/boatFishing'

/** 一条待上传的挥杆日志：客户端生成 `id`，重发靠 `on conflict do nothing` 幂等。 */
export interface FishingCastUpload {
  id: string
  userId: string
  saveId: string
  appVersion: string
  record: FishingCastRecord
}

export interface FishingCastPort {
  insert(rows: readonly FishingCastUpload[]): Promise<void>
}

/** 挥杆日志的云端表 `public.fishing_casts`（迁移 `20261103100837_create_fishing_casts.sql`）。 */
export class CloudFishingCastGateway implements FishingCastPort {
  constructor(private readonly client: SupabaseClient) {}

  async insert(rows: readonly FishingCastUpload[]): Promise<void> {
    if (rows.length === 0) return
    const { error } = await this.client
      .from('fishing_casts')
      .upsert(rows.map(toRow), { onConflict: 'id', ignoreDuplicates: true })
    if (error) throw new Error(`${error.code ?? 'fishing-cast-insert-failed'}: ${error.message}`)
  }
}

/** 数字一律收进表约束的范围：坏数据宁可记 null，也别让整批被拒。 */
export function toRow(upload: FishingCastUpload): Record<string, unknown> {
  const r = upload.record
  return {
    id: upload.id,
    user_id: upload.userId,
    save_id: upload.saveId,
    cast_at: r.castAt,
    app_version: upload.appVersion,
    outcome: r.outcome,
    zone: r.zone,
    species_id: r.speciesId,
    size_class: r.sizeClass,
    size_cm: positive(r.sizeCm),
    unseen: r.unseen,
    cast_power: unit(r.castPower) ?? 0,
    perfect_cast: r.perfectCast,
    strike: r.strike,
    wait_sec: seconds(r.waitSec) ?? 0,
    reel_sec: seconds(r.reelSec),
    progress_end: unit(r.progressEnd),
    max_tension: seconds(r.maxTension),
    struggles: r.struggles === null ? null : Math.max(0, Math.round(r.struggles)),
    countered_ratio: unit(r.counteredRatio),
    wrong_way_sec: seconds(r.wrongWaySec),
    assist: r.assist,
    // 本机队列里更早记下的行没有这个字段：当普通钓点。
    frenzy: r.frenzy ?? false,
    behavior: r.behavior,
    night: r.night,
    rain: r.rain,
    input: r.input,
  }
}

const round = (value: number) => Math.round(value * 1000) / 1000
const finite = (value: number | null): value is number =>
  value !== null && Number.isFinite(value)
const unit = (value: number | null) =>
  finite(value) ? round(Math.min(1, Math.max(0, value))) : null
const seconds = (value: number | null) => (finite(value) ? round(Math.max(0, value)) : null)
const positive = (value: number | null) => (finite(value) && value > 0 ? round(value) : null)
