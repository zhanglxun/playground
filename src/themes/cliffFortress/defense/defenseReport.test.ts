import { describe, expect, it } from 'vitest'
import { DEFENSE_BALANCE_REVISION, ENEMIES } from './defenseData'
import { createDefenseController } from './defenseController'
import { REPORT_SCHEMA, type BattleRun } from './defenseReport'
import {
  MAX_RUNS,
  REPORTS_KEY,
  clearRuns,
  exportFileName,
  exportPayload,
  loadRuns,
  saveRun,
} from './defenseReportStore'
import { playCampaign, playEnsemble } from './defenseTestKit'

/** 战报（1.18.3 战报 v1）：每次进攻一份汇总 + 操作时间线；本地存储与导出。 */

class MemoryStorage {
  data = new Map<string, string>()
  getItem(k: string) {
    return this.data.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.data.set(k, v)
  }
  removeItem(k: string) {
    this.data.delete(k)
  }
}

describe('整局战报', () => {
  const { sim } = playCampaign('smart')
  const run = sim.recorder.run

  it('每次进攻一份，按顺序编号；带数值版本；最后一份的结局与整局一致', () => {
    expect(run.reports.length).toBeGreaterThan(5)
    run.reports.forEach((r, i) => {
      expect(r.schema).toBe(REPORT_SCHEMA)
      expect(r.revision).toBe(DEFENSE_BALANCE_REVISION)
      expect(r.runId).toBe(run.runId)
      expect(r.index).toBe(i)
      expect(r.duration).toBeGreaterThan(0)
    })
    for (const r of run.reports.slice(0, -1)) expect(r.outcome).toBe('cleared')
    expect(run.result).not.toBeNull()
    const last = run.reports.at(-1)!
    expect(last.outcome).toBe(run.result!.phase === 'victory' ? 'victory' : 'lost')
    if (run.result!.phase === 'over') expect(last.core.after).toBe(0)
    // 一份战报的体积：云端表一行的上限是 32KB。
    for (const r of run.reports) expect(JSON.stringify(r).length).toBeLessThan(32 * 1024)
  })

  it('海盗的派出 ≥ 击杀；我方各来源的击杀加起来等于海盗被击杀的总数；伤害记得进', () => {
    for (const r of run.reports) {
      let killed = 0
      for (const [kind, p] of Object.entries(r.pirates)) {
        // 侦察船不算进攻船（不进 sent），但被击沉会算 killed。
        if (kind !== 'skiff') expect(p!.sent, kind).toBeGreaterThanOrEqual(p!.killed)
        killed += p!.killed
      }
      const byDefense = Object.values(r.defense).reduce((n, d) => n + d.kills, 0)
      expect(byDefense).toBe(killed)
      if (killed > 0) expect(Object.values(r.defense).some((d) => d.damage > 0)).toBe(true)
    }
  })

  it('操作时间线：每一次建造 / 升级都记了时间、位置、级与花费，花费与战报的支出对得上', () => {
    const all = run.reports.flatMap((r) => r.commands)
    expect(all.some((c) => c.type === 'build')).toBe(true)
    expect(all.some((c) => c.type === 'upgrade')).toBe(true)
    for (const c of all) expect(c.t).toBeGreaterThanOrEqual(0)
    for (const r of run.reports) {
      const fromCommands = r.commands
        .filter((c) => c.type === 'build')
        .reduce((n, c) => n + c.cost, 0)
      // 战报的支出只算进攻进行中的那部分；时间线是上一份结束以来的全部。
      expect(fromCommands).toBeGreaterThanOrEqual(r.coins.spent.build ?? 0)
    }
  })

  it('工事挨的打与离失守多近（R6.5 追加）：每份都有；按级与按攻击者的掉血对得上；耐久比例在 0–1', () => {
    let hitAny = false
    for (const r of run.reports) {
      const st = r.structures
      for (const v of [st.hpBefore, st.hpAfter]) {
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThanOrEqual(1)
      }
      const byTier = Object.values(st.byTier).reduce((n, t) => n + t!.damage, 0)
      const byWho = Object.values(st.byAttacker).reduce((n, a) => n + a.damage, 0)
      expect(byTier).toBeCloseTo(byWho, 0)
      for (const t of Object.values(st.byTier)) {
        expect(t!.lowest).toBeGreaterThanOrEqual(0)
        expect(t!.lowest).toBeLessThanOrEqual(1)
      }
      if (byTier > 0) hitAny = true
      const p = r.pressure
      const sent = Object.values(r.pirates).reduce((n, x) => n + x!.sent, 0)
      if (sent > 0) {
        expect(p.peakAlive).toBeGreaterThan(0)
        expect(p.closestHq).not.toBeNull()
        expect(p.lastSeen!).toBeGreaterThanOrEqual(p.firstSpawn!)
      }
      // 总部挨打 = 有海盗走到了总部跟前。
      if (r.core.after < r.core.before) expect(p.closestHq!).toBeLessThan(12)
    }
    expect(hitAny).toBe(true)
    // 攻击者的键只有海盗种类或几个固定名字，没有记成 unknown 的。
    const who = new Set(run.reports.flatMap((r) => Object.keys(r.structures.byAttacker)))
    for (const k of who) expect(k in ENEMIES || ['mothership', 'escort', 'missile', 'fire'].includes(k), k).toBe(true)
  })

  it('登陆兵变种也按种类记（第三幕有登陆兵上岸就记得到）', () => {
    // 默认开局这一局可能整幕没有运兵船靠岸，所以看 10 种开局合起来的第三幕。
    const act3 = playEnsemble('smart').flatMap(({ sim }) => sim.recorder.run.reports.filter((r) => r.act === 3))
    const ground = new Set(act3.flatMap((r) => Object.keys(r.pirates)).filter((k) => ENEMIES[k as keyof typeof ENEMIES].ground))
    expect(ground.has('marine')).toBe(true)
  }, 120_000)
})

describe('本地存储与导出', () => {
  const run = (id: string, reports = 1): BattleRun => ({
    schema: REPORT_SCHEMA,
    runId: id,
    revision: DEFENSE_BALANCE_REVISION,
    player: 'human',
    startedAt: '2026-11-11T00:00:00.000Z',
    resumed: false,
    reports: Array.from({ length: reports }, () => ({}) as never),
    testTools: [],
    result: null,
  })

  it('按局覆盖写入，只留最近 30 局；坏数据读成空；清空', () => {
    const s = new MemoryStorage()
    expect(loadRuns(s)).toEqual([])
    saveRun(s, run('a', 1))
    saveRun(s, run('a', 3))
    expect(loadRuns(s)).toHaveLength(1)
    expect(loadRuns(s)[0]!.reports).toHaveLength(3)
    for (let i = 0; i < MAX_RUNS + 5; i++) saveRun(s, run(`r${i}`))
    const runs = loadRuns(s)
    expect(runs).toHaveLength(MAX_RUNS)
    expect(runs.at(-1)!.runId).toBe(`r${MAX_RUNS + 4}`)
    s.setItem(REPORTS_KEY, '{oops')
    expect(loadRuns(s)).toEqual([])
    clearRuns(s)
    expect(s.getItem(REPORTS_KEY)).toBeNull()
  })

  it('导出文件带种类、版本与时间，能原样读回；文件名带日期', () => {
    const text = exportPayload([run('x', 2)], new Date('2026-11-11T10:30:00'))
    const data = JSON.parse(text)
    expect(data).toMatchObject({ kind: 'cliff-defense-battle-reports', schema: REPORT_SCHEMA, revision: DEFENSE_BALANCE_REVISION })
    expect(data.runs[0].runId).toBe('x')
    expect(exportFileName(new Date('2026-11-11T10:30:00'))).toBe('崖岛海防战报-20261111-1030.json')
  })

  it('用了跳幕、加金币、无敌的局会被标出来；倍速与导出不算', () => {
    const c = createDefenseController()
    c.command({ type: 'test', action: { kind: 'speed', speed: 3 } })
    c.command({ type: 'test', action: { kind: 'exportReports' } })
    expect(c.sim.recorder.run.testTools).toEqual([])
    c.command({ type: 'test', action: { kind: 'coins', amount: 500 } })
    c.command({ type: 'test', action: { kind: 'invincible' } })
    expect(c.sim.recorder.run.testTools).toEqual(['coins', 'invincible'])
    expect(c.getView().test).toMatchObject({ reports: expect.any(Number), runs: expect.any(Number) })
    c.dispose()
  })
})
