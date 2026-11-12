import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createDefenseController } from './defenseController'
import type { DefenseCloudPort } from './defenseCloud'
import type { BattleReport, ReportStart } from './defenseReport'
import {
  DETAIL_LIMIT,
  isUuid,
  reportDetail,
  toReportRow,
  type ReportUpload,
} from './defenseReportCloud'
import { playCampaign } from './defenseTestKit'

/** 战报上云（表 `defense_battle_reports`）：表行满足迁移里的每条约束；队列、重试、丢弃。 */

const USER = '11111111-1111-4111-8111-111111111111'
const SAVE = '22222222-2222-4222-8222-222222222222'

/** 迁移 `20261111140235_create_defense_battle_reports.sql` 的检查约束，逐条照抄。 */
function violations(row: Record<string, unknown>): string[] {
  const n = (k: string) => row[k] as number
  const bad: string[] = []
  const need = (ok: boolean, name: string) => ok || bad.push(name)
  need(isUuid(row.id) && isUuid(row.user_id) && isUuid(row.save_id) && isUuid(row.run_id), 'uuid')
  need(Number.isInteger(n('report_index')) && n('report_index') >= 0 && n('report_index') <= 500, 'index')
  need(!Number.isNaN(Date.parse(row.reported_at as string)), 'reported_at')
  need(n('schema_version') > 0, 'schema')
  const rev = (row.revision as string).trim()
  need(rev.length >= 1 && rev.length <= 64, 'revision')
  need(row.player === 'human', 'player')
  need(typeof row.resumed === 'boolean' && typeof row.climax === 'boolean' && typeof row.decisive === 'boolean', 'bool')
  need((row.test_tools as string[]).length <= 8, 'test_tools')
  need([1, 2, 3].includes(n('act')), 'act')
  need(Number.isInteger(n('assault')) && n('assault') >= 0 && n('assault') <= 20, 'assault')
  need(n('total_assaults') >= 0 && n('total_assaults') <= 1000, 'total')
  const tactics = row.tactics as string[]
  need(tactics.length >= 1 && tactics.length <= 8, 'tactics')
  need(row.reason === null || ((row.reason as string).length >= 1 && (row.reason as string).length <= 32), 'reason')
  need(n('prongs') >= 0 && n('prongs') <= 4, 'prongs')
  need(n('intel') >= 0 && n('intel') <= 3, 'intel')
  need(['cleared', 'lost', 'victory', 'abandoned'].includes(row.outcome as string), 'outcome')
  need(Number.isFinite(n('started_at_sec')) && n('started_at_sec') >= 0, 'started')
  need(n('duration_sec') > 0 && n('duration_sec') < 7200, 'duration')
  for (const k of ['core_before', 'core_after', 'hull_before', 'hull_after'])
    need(n(k) >= 0 && n(k) <= 100000, k)
  need(n('core_max') >= 1 && n('core_max') <= 100000, 'core_max')
  for (const k of ['coins_before', 'coins_after'])
    need(Number.isInteger(n(k)) && n(k) >= 0 && n(k) <= 1e9, k)
  for (const k of ['enemies_sent', 'enemies_killed', 'towers_lost'])
    need(Number.isInteger(n(k)) && n(k) >= 0, k)
  need(n('hq_damage') >= 0, 'hq_damage')
  const detail = row.detail
  need(!!detail && typeof detail === 'object' && !Array.isArray(detail), 'detail object')
  need(new TextEncoder().encode(JSON.stringify(detail)).length <= DETAIL_LIMIT, 'detail size')
  return bad
}

const upload = (report: BattleReport, over: Partial<ReportUpload> = {}): ReportUpload => ({
  saveId: SAVE,
  reportedAt: '2026-11-11T12:00:00.000Z',
  resumed: false,
  testTools: [],
  report,
  ...over,
})

describe('战报 → 表行', () => {
  const { sim } = playCampaign('smart')
  const reports = sim.recorder.run.reports

  it('整局每一份都满足表的全部约束；汇总列与明细一致；明细原样', () => {
    expect(reports.length).toBeGreaterThan(5)
    for (const r of reports) {
      const row = toReportRow(upload(r), USER)
      expect(violations(row), `第 ${r.index} 份`).toEqual([])
      const pirates = Object.values(r.pirates)
      expect(row.enemies_killed).toBe(pirates.reduce((s, p) => s + p!.killed, 0))
      expect(row.detail).toBe(r)
      expect(row).toMatchObject({ id: r.id, run_id: r.runId, report_index: r.index, act: r.act })
    }
  })

  it('坏数字被收进范围，不让整批被拒', () => {
    const r = structuredClone(reports[0]!)
    Object.assign(r, { duration: 0, assault: 99, prongs: 9, intel: -1, tactics: [], reason: 'x'.repeat(50) })
    r.core.before = Number.NaN
    r.coins.after = 2e10
    const row = toReportRow(upload(r, { testTools: Array(12).fill('coins') }), USER)
    expect(violations(row)).toEqual([])
  })

  it('明细超过 32KB：从最早的操作开始裁，记下裁了几条', () => {
    const r = structuredClone(reports[0]!)
    r.commands = Array.from({ length: 2000 }, (_, i) => ({
      t: i,
      type: 'build' as const,
      pad: `pad-${i}`,
      tier: 'arrow',
      cost: 60,
    })) as never
    const detail = reportDetail(r) as { commands: { t: number }[]; commandsDropped: number }
    expect(new TextEncoder().encode(JSON.stringify(detail)).length).toBeLessThanOrEqual(DETAIL_LIMIT)
    expect(detail.commandsDropped).toBeGreaterThan(0)
    expect(detail.commands.at(-1)!.t).toBe(1999)
  })
})

const start: ReportStart = {
  act: 1,
  assault: 0,
  totalAssaults: 0,
  climax: false,
  decisive: false,
  tactics: ['swarm'],
  reason: null,
  prongs: 1,
  gates: ['east'],
  intel: 0,
  core: 100,
  coreMax: 100,
  coins: 300,
  hull: 3600,
  hullMax: 3600,
  structure: 1,
  build: {},
  counts: {},
}

/** 内存里的「云端」：只实现战报；检查点什么都没有。 */
function fakeReports() {
  const state = { rows: new Map<string, ReportUpload>(), calls: 0, fail: null as string | null }
  const port: DefenseCloudPort = {
    load: async () => null,
    push: async () => {
      throw new Error('offline')
    },
    insertReports: async (saveId, uploads) => {
      state.calls++
      if (state.fail) throw new Error(state.fail)
      for (const u of uploads) {
        expect(u.saveId).toBe(saveId)
        if (!state.rows.has(u.report.id)) state.rows.set(u.report.id, u)
      }
    },
  }
  return { state, port }
}
const settle = () => new Promise((r) => setTimeout(r, 0))

/** 让控制器的记录器写完一份战报。 */
function writeReport(c: ReturnType<typeof createDefenseController>) {
  c.sim.recorder.begin(start, 0)
  c.sim.recorder.end('cleared', 30, { core: 100, coins: 320, hull: 3600, sails: 1 })
}

describe('控制器：登录后写完的战报自动上传', () => {
  // 测试环境没有 localStorage：换成内存里的一份，每条用例重新开始。
  beforeEach(() => {
    const m = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('写完一份就传；传过的不再传；状态显示在测试台', async () => {
    const cloud = fakeReports()
    const c = createDefenseController()
    c.configureCloud(cloud.port, SAVE)
    await settle()
    writeReport(c)
    expect(c.getView().test.upload).toMatchObject({ pending: 1, sent: 0 })
    c.step(0.05)
    await settle()
    expect(cloud.state.rows.size).toBe(1)
    expect(c.getView().test.upload).toMatchObject({ pending: 0, sent: 1, error: null })
    const sent = [...cloud.state.rows.values()][0]!
    expect(sent.report.runId).toBe(c.sim.recorder.run.runId)
    c.step(0.05)
    await settle()
    expect(cloud.state.calls).toBe(1)
    c.dispose()
  })

  it('没网：留在本机队列，30 秒后重试成功；关掉重开也还在', async () => {
    const cloud = fakeReports()
    cloud.state.fail = 'fetch failed'
    const c = createDefenseController()
    c.configureCloud(cloud.port, SAVE)
    writeReport(c)
    c.step(0.05)
    await settle()
    expect(c.getView().test.upload).toMatchObject({ pending: 1, error: 'fetch failed' })
    c.dispose()
    // 重开：队列从本机读回。
    cloud.state.fail = null
    const d = createDefenseController()
    d.configureCloud(cloud.port, SAVE)
    expect(d.getView().test.upload!.pending).toBe(1)
    d.step(0.05)
    await settle()
    expect(cloud.state.rows.size).toBe(1)
    d.dispose()
  })

  it('约束 / 权限拒绝的直接丢掉，不卡住后面的', async () => {
    const cloud = fakeReports()
    cloud.state.fail = '42501: new row violates row-level security policy'
    const c = createDefenseController()
    c.configureCloud(cloud.port, SAVE)
    writeReport(c)
    c.step(0.05)
    await settle()
    expect(c.getView().test.upload!.pending).toBe(0)
    c.dispose()
  })

  it('游客（没配云端）写的战报不进队列，登录后也不补传', async () => {
    const c = createDefenseController()
    writeReport(c)
    expect(c.getView().test.upload).toBeNull()
    const cloud = fakeReports()
    c.configureCloud(cloud.port, SAVE)
    c.step(0.05)
    await settle()
    expect(cloud.state.calls).toBe(0)
    expect(c.getView().test.upload!.pending).toBe(0)
    c.dispose()
  })
})
