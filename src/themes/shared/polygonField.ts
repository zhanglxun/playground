/**
 * 平面多边形工具：点在多边形内、到线段/多边形的距离、有符号距离、外法线。
 *
 * 多边形一律是世界 XZ 平面上的 `[x, z]` 点列，首尾不重复。原本崖岛要塞（岛轮廓）和
 * 新西兰（湖岸线）各写了一份逐字相同的射线法；抽到这里后两边共用，公式不变。
 */

export type PolygonPoint = readonly number[]
export type Polygon = readonly PolygonPoint[]

/** 射线法判断点是否在多边形内。 */
export function containsPoint(x: number, z: number, points: Polygon): boolean {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, az] = points[i]!,
      [bx, bz] = points[j]!
    if (az! > z !== bz! > z && x < ((bx! - ax!) * (z - az!)) / (bz! - az!) + ax!) inside = !inside
  }
  return inside
}

/** 点到线段 `a→b` 的距离。 */
export function distanceToSegment(x: number, z: number, a: PolygonPoint, b: PolygonPoint): number {
  const dx = b[0]! - a[0]!,
    dz = b[1]! - a[1]!
  const t = Math.max(0, Math.min(1, ((x - a[0]!) * dx + (z - a[1]!) * dz) / (dx * dx + dz * dz)))
  return Math.hypot(x - a[0]! - t * dx, z - a[1]! - t * dz)
}

/** 点到多边形边界的距离（不分内外）。 */
export function distanceToPolygon(x: number, z: number, points: Polygon): number {
  let distance = Infinity
  for (let i = 0; i < points.length; i++)
    distance = Math.min(
      distance,
      distanceToSegment(x, z, points[i]!, points[(i + 1) % points.length]!),
    )
  return distance
}

/** 有符号距离：多边形外为正、内为负。 */
export function signedDistance(x: number, z: number, points: Polygon): number {
  const distance = distanceToPolygon(x, z, points)
  return containsPoint(x, z, points) ? -distance : distance
}

/** 鞋带公式面积；正负号给出点列的绕向。 */
export function signedArea(points: Polygon): number {
  let area = 0
  for (let i = 0; i < points.length; i++) {
    const [ax, az] = points[i]!,
      [bx, bz] = points[(i + 1) % points.length]!
    area += ax! * bz! - bx! * az!
  }
  return area / 2
}

/**
 * 每个顶点的**外**法线（两条邻边法线的平均，单位长度），用来沿岸线向外扫断面。
 *
 * 取平均而不是斜接（miter）：斜接在尖角处会无限拉长，扫出来的崖面会在岬角尖上
 * 刺出一根长钉。平均法线在尖角处偏短，代价只是尖角的崖面略薄。
 */
export function outwardNormals(points: Polygon): Array<[number, number]> {
  // 面积为正（x 右、z 向下时是顺时针）的点列，左手边是内侧。
  const sign = signedArea(points) > 0 ? 1 : -1
  const count = points.length
  const edge: Array<[number, number]> = []
  for (let i = 0; i < count; i++) {
    const [ax, az] = points[i]!,
      [bx, bz] = points[(i + 1) % count]!
    const dx = bx! - ax!,
      dz = bz! - az!
    const length = Math.hypot(dx, dz) || 1
    edge.push([(sign * dz) / length, (-sign * dx) / length])
  }
  return points.map((_, i) => {
    const [px, pz] = edge[(i - 1 + count) % count]!
    const [nx, nz] = edge[i]!
    const x = px + nx,
      z = pz + nz
    const length = Math.hypot(x, z) || 1
    return [x / length, z / length]
  })
}

/**
 * 沿闭合多边形按弧长近似等距重采样，间距不超过 `spacing`。原有顶点全部保留
 * （轮廓的拐点不能丢），只在过长的边上插点。
 */
export function resamplePolygon(points: Polygon, spacing: number): Array<[number, number]> {
  const result: Array<[number, number]> = []
  for (let i = 0; i < points.length; i++) {
    const [ax, az] = points[i]!,
      [bx, bz] = points[(i + 1) % points.length]!
    const steps = Math.max(1, Math.ceil(Math.hypot(bx! - ax!, bz! - az!) / spacing))
    for (let step = 0; step < steps; step++) {
      const t = step / steps
      result.push([ax! + (bx! - ax!) * t, az! + (bz! - az!) * t])
    }
  }
  return result
}

/**
 * 点到**开放**折线的最近点：距离与按弧长归一化的位置 `t`（0 = 起点，1 = 终点）。
 * 沿一条岸线做"越往中间越怎样"的渐变时用 `t`。
 */
export function nearestOnPolyline(
  x: number,
  z: number,
  line: Polygon,
): { distance: number; t: number } {
  let total = 0
  const lengths: number[] = []
  for (let i = 0; i < line.length - 1; i++) {
    const length = Math.hypot(line[i + 1]![0]! - line[i]![0]!, line[i + 1]![1]! - line[i]![1]!)
    lengths.push(length)
    total += length
  }
  let best = { distance: Infinity, t: 0 }
  let travelled = 0
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i]!,
      [bx, bz] = line[i + 1]!
    const dx = bx! - ax!,
      dz = bz! - az!
    const length = lengths[i]!
    const u =
      length === 0
        ? 0
        : Math.max(0, Math.min(1, ((x - ax!) * dx + (z - az!) * dz) / (length * length)))
    const distance = Math.hypot(x - ax! - u * dx, z - az! - u * dz)
    if (distance < best.distance)
      best = { distance, t: total === 0 ? 0 : (travelled + u * length) / total }
    travelled += length
  }
  return best
}
