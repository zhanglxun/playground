import { COVE_ISLANDS } from './coveGeometry'

/** A smooth figure eight aligned with the two island centres, crossing in the channel. */
export function coveCruisePose(time: number) {
  const a = COVE_ISLANDS[0].center,
    b = COVE_ISLANDS[1].center
  const distance = Math.hypot(b[0] - a[0], b[1] - a[1])
  const ux = (a[0] - b[0]) / distance,
    uz = (a[1] - b[1]) / distance
  const phase = time * 0.045
  const along = 43 * Math.cos(phase),
    across = 26 * Math.sin(2 * phase)
  const dx = -43 * Math.sin(phase) * ux - 52 * Math.cos(2 * phase) * uz
  const dz = -43 * Math.sin(phase) * uz + 52 * Math.cos(2 * phase) * ux
  return {
    x: (a[0] + b[0]) / 2 + along * ux - across * uz,
    z: (a[1] + b[1]) / 2 + along * uz + across * ux,
    heading: Math.atan2(dx, dz),
    speed: Math.hypot(dx, dz) * 0.045,
  }
}

export const COVE_CRUISE_ROUTE = Array.from({ length: 240 }, (_, i) =>
  coveCruisePose(((i / 240) * Math.PI * 2) / 0.045),
)

/** Bounded water-only search reconnects manual sailing to the cruise without teleporting. */
export function findCruiseJoin(
  start: { x: number; z: number },
  navigable: (x: number, z: number) => boolean,
) {
  const nodes = [{ x: start.x, z: start.z, parent: -1 }]
  const seen = new Set(['0:0'])
  const clear = (a: typeof start, b: typeof start) => {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.3)
    for (let i = 1; i <= steps; i++)
      if (!navigable(a.x + ((b.x - a.x) * i) / steps, a.z + ((b.z - a.z) * i) / steps)) return false
    return true
  }
  for (let head = 0; head < nodes.length && head < 6000; head++) {
    const node = nodes[head]!
    let target = -1,
      best = 2
    COVE_CRUISE_ROUTE.forEach((p, i) => {
      const distance = Math.hypot(p.x - node.x, p.z - node.z)
      if (distance < best && clear(node, p)) {
        target = i
        best = distance
      }
    })
    if (target >= 0) {
      const path = [COVE_CRUISE_ROUTE[target]! as typeof start]
      let current = head
      while (current > 0) {
        path.unshift(nodes[current]!)
        current = nodes[current]!.parent
      }
      return { path, target }
    }
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const next = { x: node.x + dx! * 1.5, z: node.z + dz! * 1.5, parent: head }
      const key = `${Math.round((next.x - start.x) / 1.5)}:${Math.round((next.z - start.z) / 1.5)}`
      if (seen.has(key)) continue
      seen.add(key)
      if (Math.hypot(next.x, next.z) < 66 && clear(node, next)) nodes.push(next)
    }
  }
  return null
}
