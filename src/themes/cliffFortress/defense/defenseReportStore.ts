import { REPORT_SCHEMA, type BattleRun } from './defenseReport'
import { DEFENSE_BALANCE_REVISION } from './defenseData'

/**
 * 战报的本地存储（1.18.3 战报 v1）：存在浏览器的 localStorage 里，按局保存，只留最近 `MAX_RUNS` 局。
 * 不跟存档位走、不上云（云端表建好以后另接）；测试台「导出战报」把它们下载成一个 JSON 文件。
 */
export const REPORTS_KEY = 'cliffDefense:battleReports:v1'
export const MAX_RUNS = 30

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function loadRuns(storage: Store): BattleRun[] {
  try {
    const raw = storage.getItem(REPORTS_KEY)
    if (!raw) return []
    const data: unknown = JSON.parse(raw)
    return Array.isArray(data) ? (data.filter((r) => r && typeof r === 'object' && 'runId' in r) as BattleRun[]) : []
  } catch {
    return []
  }
}

/** 写入（按 `runId` 覆盖这一局）；超出上限丢最早的；存不下（配额满）就再丢一半旧的重试。 */
export function saveRun(storage: Store, run: BattleRun): void {
  const runs = loadRuns(storage).filter((r) => r.runId !== run.runId)
  runs.push(structuredClone(run))
  let keep = runs.slice(-MAX_RUNS)
  for (let attempt = 0; attempt < 4 && keep.length; attempt++) {
    try {
      storage.setItem(REPORTS_KEY, JSON.stringify(keep))
      return
    } catch {
      keep = keep.slice(Math.ceil(keep.length / 2))
    }
  }
}

export function clearRuns(storage: Store): void {
  try {
    storage.removeItem(REPORTS_KEY)
  } catch {
    // 存储不可用就算了。
  }
}

/** 导出文件的内容：外面包一层版本信息，分析脚本先看它。 */
export function exportPayload(runs: readonly BattleRun[], now = new Date()): string {
  return JSON.stringify(
    {
      kind: 'cliff-defense-battle-reports',
      schema: REPORT_SCHEMA,
      revision: DEFENSE_BALANCE_REVISION,
      exportedAt: now.toISOString(),
      runs,
    },
    null,
    1,
  )
}

/** 导出文件名：崖岛海防战报-20261111-1830.json。 */
export function exportFileName(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `崖岛海防战报-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}.json`
}

export const reportCount = (runs: readonly BattleRun[]): number =>
  runs.reduce((n, r) => n + r.reports.length, 0)
