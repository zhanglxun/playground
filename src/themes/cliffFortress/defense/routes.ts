import type { XZ } from './defenseData'

/**
 * 一条船的航线：折线 + 累计弧长。母船每次放船都会拼一条新的（母船所在处 → 沿环线 → 走廊 → 登陆口），
 * 所以航线是对象，不是固定的 id 表。
 */
export interface Route {
  id: string
  points: readonly XZ[]
  cumulative: readonly number[]
  length: number
}

export function buildRoute(id: string, points: readonly XZ[]): Route {
  const kept: XZ[] = []
  for (const p of points) {
    const last = kept.at(-1)
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-6) kept.push(p)
  }
  const cumulative = [0]
  for (let i = 1; i < kept.length; i++)
    cumulative.push(
      cumulative[i - 1]! + Math.hypot(kept[i]![0] - kept[i - 1]![0], kept[i]![1] - kept[i - 1]![1]),
    )
  return { id, points: kept, cumulative, length: cumulative.at(-1) ?? 0 }
}

/** 航线上走了 s 的位置与朝向（单位向量）。s 超出范围时夹到两端。 */
export function routePose(
  route: Route,
  s: number,
): { x: number; z: number; dx: number; dz: number } {
  const { points, cumulative, length } = route
  if (points.length < 2) {
    const p = points[0] ?? [0, 0]
    return { x: p[0], z: p[1], dx: 1, dz: 0 }
  }
  const d = Math.max(0, Math.min(length, s))
  let lo = 1,
    hi = cumulative.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (cumulative[mid]! < d) lo = mid + 1
    else hi = mid
  }
  const i = lo
  const a = points[i - 1]!,
    b = points[i]!
  const segment = cumulative[i]! - cumulative[i - 1]!
  const t = segment > 0 ? (d - cumulative[i - 1]!) / segment : 0
  const dx = segment > 0 ? (b[0] - a[0]) / segment : 1,
    dz = segment > 0 ? (b[1] - a[1]) / segment : 0
  return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx, dz }
}
