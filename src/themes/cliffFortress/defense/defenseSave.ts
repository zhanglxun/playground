import {
  CORE,
  INCOME_SOURCES,
  TACTICS,
  LIMITS,
  MOTHERSHIP,
  OBSTACLES,
  TIERS,
  canBuildOn,
  isTierId,
  migrateLegacyTower,
  prevTier,
  type ActId,
  type IncomeSource,
  type ObstacleKind,
  type TacticId,
} from './defenseData'
import type { PadDef } from './defenseData'
import type { Tower } from './defenseSim'

/**
 * 海防检查点 v4（1.18.0）：只存两次进攻之间的状态。
 * 这是海防自己的版本号，与全局存档版本无关；v1（按波次）存档读到时视为不兼容，从第一幕开始；
 * v2（同塔 1–3 级）读到时按「链上走几级」迁移成链级，不丢进度；
 * v3 没有指挥官战术记忆与累计收入，读到时这两项取默认。
 * v4 新增 `commander` / `income`；云同步用的运行标识与序号不在这里，见 `defenseCloud.ts`。
 */
export interface DefenseCheckpoint {
  version: 4
  /** 海盗指挥官的"记忆"：本幕用过的主战术、上一次的主战术与是否得手（读档后战术变化不重置）。 */
  commander?: { actTactics: TacticId[]; lastTactic: TacticId | null; lastHurt: boolean }
  /** 本局各来源累计进账（统计与后台看板）。 */
  income?: Record<IncomeSource, number>
  /** 存档时在整备期（开局 / 过幕后）：读回来仍回整备期。缺省 = 两次进攻之间，从短巡航重开。 */
  prep?: true
  /** 本幕已打捞过的沉船点 id（包、车、艇、箱子不存，读档后重新生成）。 */
  salvaged?: number[]
  /** 1.18.3 R3：海位上的海障（可选字段，旧存档没有 = 没建海障；不提版本号）。 */
  obstacles?: SavedObstacle[]
  /** 1.18.3 R4：母船伤损（船体耐久、帆的完好度 0–1）；缺省 = 完好。 */
  mothership?: { hp: number; sails: number }
  /** 1.18.3 R4：本幕被击沉的护卫舰数（下一幕补回）。 */
  escortsSunk?: number
  /** 1.18.3 R4：存档时在第三幕决战里（读回来从决战开头重来）。 */
  decisive?: true
  act: ActId
  /** 本幕已打退的常规进攻次数。 */
  assault: number
  totalAssaults: number
  tension: number
  mothershipS: number
  coins: number
  coreHp: number
  best: number
  towers: Tower[]
}
export interface SavedObstacle {
  padId: string
  kind: ObstacleKind
  hp: number
  /** 被砸坏（hp 为 0）。 */
  broken: boolean
}

const finite = (n: unknown, lo: number, hi: number): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi
const integer = (n: unknown, lo: number, hi: number): n is number =>
  finite(n, lo, hi) && Number.isInteger(n)
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object'

const isTactic = (v: unknown): v is TacticId => typeof v === 'string' && Object.hasOwn(TACTICS, v)

function parseCommanderMemory(v: unknown): DefenseCheckpoint['commander'] | undefined {
  if (!object(v) || !Array.isArray(v.actTactics) || v.actTactics.length > 8) return undefined
  if (!v.actTactics.every(isTactic)) return undefined
  if (v.lastTactic !== null && !isTactic(v.lastTactic)) return undefined
  return {
    actTactics: v.actTactics as TacticId[],
    lastTactic: v.lastTactic as TacticId | null,
    lastHurt: v.lastHurt === true,
  }
}

/**
 * 海障：任一项不对就整项丢掉（可选字段，丢了只是少了海障，不让整份存档作废）。
 * 位必须是海位、种类必须当幕已解锁、耐久与是否砸坏要对得上。
 */
function parseObstacles(
  v: unknown,
  act: number,
  padOf: (id: string) => PadDef | undefined,
): SavedObstacle[] | undefined {
  if (!Array.isArray(v) || v.length > 32) return undefined
  const out: SavedObstacle[] = []
  const seen = new Set<string>()
  for (const o of v) {
    if (!object(o) || typeof o.padId !== 'string' || seen.has(o.padId)) return undefined
    if (padOf(o.padId)?.site !== 'sea') return undefined
    if (typeof o.kind !== 'string' || !Object.hasOwn(OBSTACLES, o.kind)) return undefined
    const def = OBSTACLES[o.kind as ObstacleKind]
    if (def.unlockAct > act || !finite(o.hp, 0, def.hp)) return undefined
    const broken = o.broken === true
    if (broken ? o.hp !== 0 : o.hp <= 0) return undefined
    seen.add(o.padId)
    out.push({ padId: o.padId, kind: def.id, hp: o.hp, broken })
  }
  return out
}

function parseIncome(v: unknown): Record<IncomeSource, number> | undefined {
  if (!object(v)) return undefined
  const out = {} as Record<IncomeSource, number>
  for (const key of INCOME_SOURCES) {
    const n = v[key]
    if (!finite(n, 0, 1e9)) return undefined
    out[key] = n
  }
  return out
}

/** Reject malformed or cross-era saves atomically; never partially overwrite a running game. */
export function parseCheckpoint(
  value: unknown,
  /** 按 id 取位（固定位 + 地面位）；取不到说明存档里有不存在的位。 */
  padOf: (id: string) => PadDef | undefined,
): DefenseCheckpoint | null {
  if (
    !object(value) ||
    (value.version !== 2 && value.version !== 3 && value.version !== 4) ||
    !integer(value.act, 1, 3) ||
    !integer(value.assault, 0, 20) ||
    !integer(value.totalAssaults, 0, 1000) ||
    !finite(value.tension, 0, 1) ||
    !finite(value.mothershipS, 0, 1e5) ||
    !integer(value.coins, 0, 1e9) ||
    !finite(value.coreHp, 1, CORE.maxHp) ||
    !integer(value.best, 0, 1000) ||
    !Array.isArray(value.towers) ||
    value.towers.length > LIMITS.towers
  )
    return null
  const towers: Tower[] = []
  const seen = new Set<string>()
  for (const t of value.towers) {
    if (!object(t) || typeof t.padId !== 'string' || !padOf(t.padId) || seen.has(t.padId))
      return null
    let kind = value.version === 2 ? migrateLegacyTower(t.kind, t.level) : t.kind
    // 旧存档的三级塔可能迁到当幕还没解锁的级：退回到当幕允许的最高级。
    if (value.version === 2)
      while (isTierId(kind) && TIERS[kind].unlockAct > (value.act as number)) {
        const prev = prevTier(kind)
        if (!prev) break
        kind = prev.id
      }
    if (
      !isTierId(kind) ||
      // 位类型要对得上这条链（旧存档的塔都在塔位 / 高地位上，天然满足）。
      !canBuildOn(TIERS[kind].chain, padOf(t.padId)!.site) ||
      TIERS[kind].unlockAct > (value.act as number) ||
      (t.state !== 'ok' && t.state !== 'ruin') ||
      !finite(t.hp, 0, 1e5) ||
      (t.state === 'ok' ? t.hp <= 0 : t.hp !== 0)
    )
      return null
    seen.add(t.padId)
    towers.push({
      padId: t.padId,
      kind,
      // 迁移后的链级耐久可能比旧塔低：夹到新上限。
      hp: Math.min(t.hp, TIERS[kind].hp),
      maxHp: TIERS[kind].hp,
      state: t.state,
      cooldown: 0.5,
      recoil: 0,
      angle: finite(t.angle, -Math.PI, Math.PI) ? t.angle : 0,
    })
  }
  const salvaged =
    Array.isArray(value.salvaged) &&
    value.salvaged.length <= 64 &&
    value.salvaged.every((n) => integer(n, 0, 1000))
      ? (value.salvaged as number[])
      : undefined
  const commander = parseCommanderMemory(value.commander)
  const income = parseIncome(value.income)
  const obstacles = parseObstacles(value.obstacles, value.act as number, padOf)
  // 可选字段：不对就当没有（不让整份存档作废）。
  const ms = object(value.mothership) ? value.mothership : null
  const mothership =
    ms && finite(ms.hp, 1, MOTHERSHIP.hull) && finite(ms.sails, 0, 1)
      ? { hp: ms.hp, sails: ms.sails }
      : undefined
  const escortsSunk = integer(value.escortsSunk, 1, 3) ? value.escortsSunk : undefined
  const decisive = value.decisive === true && value.act === 3
  return {
    version: 4,
    ...(commander ? { commander } : {}),
    ...(income ? { income } : {}),
    ...(value.prep === true ? { prep: true as const } : {}),
    ...(salvaged?.length ? { salvaged } : {}),
    ...(obstacles?.length ? { obstacles } : {}),
    ...(mothership ? { mothership } : {}),
    ...(escortsSunk ? { escortsSunk } : {}),
    ...(decisive ? { decisive: true as const } : {}),
    act: value.act as ActId,
    assault: value.assault,
    totalAssaults: value.totalAssaults,
    tension: value.tension,
    mothershipS: value.mothershipS,
    coins: value.coins,
    coreHp: value.coreHp,
    best: value.best,
    towers,
  }
}

export const defenseStorageKey = (saveSlotId: string): string => `cliff-defense:v2:${saveSlotId}`

/** Companion data follows local slot copy/delete without changing the global save schema. */
export function copyDefenseCheckpoint(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  sourceSlot: string,
  targetSlot: string,
): void {
  const raw = storage.getItem(defenseStorageKey(sourceSlot))
  if (raw !== null) storage.setItem(defenseStorageKey(targetSlot), raw)
}
export function deleteDefenseCheckpoint(storage: Pick<Storage, 'removeItem'>, slot: string): void {
  storage.removeItem(defenseStorageKey(slot))
}
