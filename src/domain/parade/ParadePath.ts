import type { WorldCoordinate } from '../world/MapGrid'
type Point = WorldCoordinate
type Segment = {
  a: Point
  b: Point
  length: number
  end: number
  arc?: { center: Point; incoming: Point; outgoing: Point; radius: number }
}
/** Exact line/quarter-circle arc lengths, with continuous tangents at each join. */
export class ParadePath {
  readonly segments: Segment[] = []
  readonly length: number
  constructor(points: readonly Point[], cellSize: number) {
    if (points.length < 4) throw new RangeError('巡游路径需要闭合道路')
    const radius = cellSize * 0.4
    const corners = points.map((p, i) => {
      const prev = points[(i + points.length - 1) % points.length]!,
        next = points[(i + 1) % points.length]!
      const incoming = { x: (p.x - prev.x) / cellSize, z: (p.z - prev.z) / cellSize },
        outgoing = { x: (next.x - p.x) / cellSize, z: (next.z - p.z) / cellSize }
      if (incoming.x === outgoing.x && incoming.z === outgoing.z)
        return { a: p, b: p, arc: undefined }
      const a = { x: p.x - incoming.x * radius, z: p.z - incoming.z * radius },
        b = { x: p.x + outgoing.x * radius, z: p.z + outgoing.z * radius }
      return {
        a,
        b,
        arc: {
          center: { x: a.x + outgoing.x * radius, z: a.z + outgoing.z * radius },
          incoming,
          outgoing,
          radius,
        },
      }
    })
    let total = 0
    for (let i = 0; i < corners.length; i++) {
      const corner = corners[i]!,
        next = corners[(i + 1) % corners.length]!
      if (corner.arc) {
        const length = (radius * Math.PI) / 2
        total += length
        this.segments.push({ ...corner, length, end: total })
      }
      const length = Math.hypot(next.a.x - corner.b.x, next.a.z - corner.b.z)
      if (length > 1e-8) {
        total += length
        this.segments.push({ a: corner.b, b: next.a, length, end: total })
      }
    }
    this.length = total
  }
  sample(distance: number) {
    const d = ((distance % this.length) + this.length) % this.length
    let lo = 0,
      hi = this.segments.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (this.segments[mid]!.end > d) hi = mid
      else lo = mid + 1
    }
    const s = this.segments[lo]!,
      t = (d - (s.end - s.length)) / s.length
    if (s.arc) {
      const { center, incoming, outgoing, radius } = s.arc,
        angle = (t * Math.PI) / 2,
        sin = Math.sin(angle),
        cos = Math.cos(angle)
      return {
        x: center.x - outgoing.x * radius * cos + incoming.x * radius * sin,
        z: center.z - outgoing.z * radius * cos + incoming.z * radius * sin,
        angle: Math.atan2(outgoing.x * sin + incoming.x * cos, outgoing.z * sin + incoming.z * cos),
      }
    }
    return {
      x: s.a.x + (s.b.x - s.a.x) * t,
      z: s.a.z + (s.b.z - s.a.z) * t,
      angle: Math.atan2(s.b.x - s.a.x, s.b.z - s.a.z),
    }
  }
}
