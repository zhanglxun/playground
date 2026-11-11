import type { BattleReport, BattleRun } from './defenseReport'

/**
 * 战报上云（表 `public.defense_battle_reports`，迁移
 * `20261111140235_create_defense_battle_reports.sql`；设计见
 * `docs/planning/1.18.3-崖岛海防-战报表-建表说明.md`）。
 *
 * 一份战报一行，只追加。客户端生成 `id`，重传靠 `on conflict (id) do nothing` 幂等。
 * 这里只放：待传队列的格式、转成表行、本机待传队列。什么时候传在 `defenseController.ts`。
 */

/** 一份待传战报：战报本身 + 写完那一刻这一局的标记 + 所在存档位。 */
export interface ReportUpload {
  saveId: string
  /** 客户端写完这份战报的现实时间（ISO）。 */
  reportedAt: string
  resumed: boolean
  testTools: string[]
  report: BattleReport
}

export interface DefenseReportPort {
  /** 插入一批战报（同一个存档位）。重复的 id 静默跳过。 */
  insertReports(saveId: string, uploads: readonly ReportUpload[]): Promise<void>
}

/** 表约束拒绝、行级权限拒绝：这类错误重传也不会好，直接丢掉，不卡住后面的。 */
export const PERMANENT_ERRORS = new Set(['42501', '23514', '23502', '22P02', '23503'])

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)

/** 表里 `detail` 的上限（字节）。超了就从最早的操作开始删，并记下删了几条。 */
export const DETAIL_LIMIT = 32 * 1024

const clamp = (v: number, lo: number, hi: number) =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo
const num = (v: number, lo: number, hi: number) => Math.round(clamp(v, lo, hi) * 1000) / 1000
const int = (v: number, lo: number, hi: number) => Math.round(clamp(v, lo, hi))
const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length

/** 战报 → `detail`：原样；超限时裁掉最早的操作。 */
export function reportDetail(report: BattleReport): Record<string, unknown> {
  if (bytes(report) <= DETAIL_LIMIT) return report as unknown as Record<string, unknown>
  const commands = [...report.commands]
  let dropped = 0
  let detail: Record<string, unknown> = { ...report, commands, commandsDropped: dropped }
  while (commands.length && bytes(detail) > DETAIL_LIMIT) {
    const cut = Math.max(1, Math.ceil(commands.length / 4))
    commands.splice(0, cut)
    dropped += cut
    detail = { ...report, commands, commandsDropped: dropped }
  }
  return detail
}

/** 一份战报 → 表的一行。数字一律收进表约束的范围：坏数据宁可截断，也别让整批被拒。 */
export function toReportRow(upload: ReportUpload, userId: string): Record<string, unknown> {
  const r = upload.report
  const pirates = Object.values(r.pirates)
  const sum = (pick: (p: (typeof pirates)[number]) => number) =>
    pirates.reduce((n, p) => n + (p ? pick(p) : 0), 0)
  const tactics = r.tactics.filter((t) => typeof t === 'string' && t.length > 0).slice(0, 8)
  return {
    id: r.id,
    user_id: userId,
    save_id: upload.saveId,
    run_id: r.runId,
    report_index: int(r.index, 0, 500),
    reported_at: upload.reportedAt,
    schema_version: r.schema,
    revision: r.revision.trim().slice(0, 64) || 'unknown',
    player: 'human',
    resumed: upload.resumed,
    test_tools: upload.testTools.slice(0, 8),
    act: int(r.act, 1, 3),
    assault: int(r.assault, 0, 20),
    total_assaults: int(r.totalAssaults, 0, 1000),
    climax: r.climax,
    decisive: r.decisive,
    tactics: tactics.length ? tactics : ['unknown'],
    reason: r.reason ? r.reason.slice(0, 32) : null,
    prongs: int(r.prongs, 0, 4),
    intel: int(r.intel, 0, 3),
    outcome: r.outcome,
    started_at_sec: num(r.startedAt, 0, 1e7),
    duration_sec: num(Math.max(r.duration, 0.05), 0.05, 7199),
    core_before: num(r.core.before, 0, 100000),
    core_after: num(r.core.after, 0, 100000),
    core_max: num(r.core.max, 1, 100000),
    coins_before: int(r.coins.before, 0, 1e9),
    coins_after: int(r.coins.after, 0, 1e9),
    hull_before: num(r.mothership.hullBefore, 0, 100000),
    hull_after: num(r.mothership.hullAfter, 0, 100000),
    enemies_sent: int(sum((p) => p.sent), 0, 1e6),
    enemies_killed: int(sum((p) => p.killed), 0, 1e6),
    hq_damage: num(sum((p) => p.hqDamage), 0, 1e7),
    towers_lost: int(r.losses.towersLost, 0, 1e6),
    detail: reportDetail(r),
  }
}

/** 能不能上云：真人、id 与这一局都是 UUID（老格式、机器人的不传）。 */
export const uploadable = (run: BattleRun, report: BattleReport) =>
  run.player === 'human' && isUuid(report.id) && isUuid(report.runId)

export const UPLOAD_KEY = 'cliffDefense:reportUploads:v1'
/** 本机待传最多留几份（约 3–4 局）；超了丢最旧的。 */
export const MAX_PENDING = 120

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function loadPending(storage: Store | null): ReportUpload[] {
  if (!storage) return []
  try {
    const data: unknown = JSON.parse(storage.getItem(UPLOAD_KEY) ?? '[]')
    return Array.isArray(data)
      ? data.filter(
          (u): u is ReportUpload =>
            !!u && typeof u === 'object' && typeof u.saveId === 'string' && !!u.report && isUuid(u.report.id),
        )
      : []
  } catch {
    return []
  }
}

export function savePending(storage: Store | null, queue: readonly ReportUpload[]): void {
  if (!storage) return
  try {
    if (queue.length) storage.setItem(UPLOAD_KEY, JSON.stringify(queue.slice(-MAX_PENDING)))
    else storage.removeItem(UPLOAD_KEY)
  } catch {
    // 本机存储满了：这一批只留在内存里，不影响游戏。
  }
}
