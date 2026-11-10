import type { Corridor, LandingGate, SeaMap } from './map/seaMap'

/**
 * 登陆口的「可建覆盖」：编辑器里摆登陆口 / 行军路线时的实时读数，也是 `defenseCoverage.test.ts` 的守底依据。
 * 全图可建格都能建塔，所以问题变成「这个口附近有没有足够的可建地面」——纯几何（射程圈，不看崖高与视线）。
 */

export interface CoverageCell {
  x: number
  z: number
}

/** 判断「够得着」用的射程：取常规炮位的上限，避免把导弹的 40 当成日常。 */
export const COVERAGE_RANGE = 28
/** 走廊末段按多少米算「最后一段」。 */
export const TAIL_LENGTH = 40

export interface CorridorCoverage {
  id: string
  length: number
  /** 末 40 米上（每 2 米一采样点）至少有一块可建格够得着的比例，0 到 1。 */
  tailCovered: number
  /** 末 40 米上平均有几块可建格够得着。 */
  tailAverage: number
}

export interface GateCoverage {
  gate: string
  /** 登陆口泊位 `COVERAGE_RANGE` 内的可建格数。 */
  cells: number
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
  cells: readonly CoverageCell[],
): GateCoverage {
  const within = (x: number, z: number, c: CoverageCell) => Math.hypot(c.x - x, c.z - z)
  return {
    gate: gate.id,
    cells: cells.filter((c) => within(gate.x, gate.z, c) <= COVERAGE_RANGE).length,
    corridors: map.corridors
      .filter((c) => c.gate === gate.id)
      .map((c) => {
        const dense = densify(c.points)
        const total = dense.at(-1)?.s ?? 0
        const tail = dense.filter((d) => d.s >= total - TAIL_LENGTH)
        let covered = 0,
          sum = 0
        for (const d of tail) {
          const n = cells.filter((cell) => within(d.x, d.z, cell) <= COVERAGE_RANGE).length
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
