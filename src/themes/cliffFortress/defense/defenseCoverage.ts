import { CHAINS, TIER_LIST, type SiteKind } from './defenseData'
import type { Corridor, LandingGate, SeaMap } from './map/seaMap'

/**
 * 登陆口的火力覆盖度：编辑器里摆位时的实时读数，也是 `defenseCoverage.test.ts` 的守底依据。
 * 纯几何（射程圆，不看崖高与视线）——它回答「这个口有没有可能被守住」，不是「守得有多好」。
 */

export interface CoveragePad {
  id: string
  site: SiteKind
  x: number
  z: number
}

/** 某类位置上能装的、非防空武器的最远射程（取全链顶级）。拦截位用工事链顶级的火力。 */
export function maxGunRange(site: SiteKind): number {
  let best = 0
  for (const t of TIER_LIST)
    if (CHAINS[t.chain].sites.includes(site) && t.weapon && !t.airOnly) best = Math.max(best, t.range)
  return best
}

/** 判断「这个登陆口算被守住」用的射程：取炮位里常规的上限，避免把导弹的 40 当成日常。 */
export const COVERAGE_RANGE = 28
/** 拦截位（木栅 / 石墙）离登陆口多远内才真能拖住船（工事链顶级半径 13 + 余量）。 */
export const BLOCK_REACH = 14
/** 走廊末段按多少米算「最后一段」。 */
export const TAIL_LENGTH = 40

export interface CorridorCoverage {
  id: string
  length: number
  /** 末 40 米上（每 2 米一采样点）至少被一座炮位覆盖的比例，0 到 1。 */
  tailCovered: number
  /** 末 40 米上平均有几座炮位同时覆盖。 */
  tailAverage: number
}

export interface GateCoverage {
  gate: string
  /** 登陆口本身 `COVERAGE_RANGE` 内的炮位数（塔位 + 高地位）。 */
  guns: number
  /** `BLOCK_REACH` 内的拦截位数。 */
  blocks: number
  corridors: CorridorCoverage[]
}

function densify(points: Corridor['points']): { x: number; z: number; s: number }[] {
  const out: { x: number; z: number; s: number }[] = []
  let acc = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!,
      b = points[i]!
    const l = Math.hypot(b[0] - a[0], b[1] - a[1])
    for (let t = 0; t < l; t += 2)
      out.push({ x: a[0] + ((b[0] - a[0]) * t) / l, z: a[1] + ((b[1] - a[1]) * t) / l, s: acc + t })
    acc += l
  }
  const last = points.at(-1)
  if (last) out.push({ x: last[0], z: last[1], s: acc })
  return out
}

export function gateCoverage(
  map: SeaMap,
  gate: LandingGate,
  pads: readonly CoveragePad[],
): GateCoverage {
  const guns = pads.filter((p) => p.site !== 'block')
  const within = (x: number, z: number, p: CoveragePad) => Math.hypot(p.x - x, p.z - z)
  return {
    gate: gate.id,
    guns: guns.filter((p) => within(gate.x, gate.z, p) <= COVERAGE_RANGE).length,
    blocks: pads.filter((p) => p.site === 'block' && within(gate.x, gate.z, p) <= BLOCK_REACH).length,
    corridors: map.corridors
      .filter((c) => c.gate === gate.id)
      .map((c) => {
        const dense = densify(c.points)
        const total = dense.at(-1)?.s ?? 0
        const tail = dense.filter((d) => d.s >= total - TAIL_LENGTH)
        let covered = 0,
          sum = 0
        for (const d of tail) {
          const n = guns.filter((p) => within(d.x, d.z, p) <= COVERAGE_RANGE).length
          if (n > 0) covered++
          sum += n
        }
        return {
          id: c.id,
          length: total,
          tailCovered: tail.length ? covered / tail.length : 0,
          tailAverage: tail.length ? sum / tail.length : 0,
        }
      }),
  }
}
