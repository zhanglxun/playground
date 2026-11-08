import { createLoopRoute } from '../boatNavigation'

export function buildLoopRoute(
  allowed: readonly (readonly number[])[],
  options: {
    center: { x: number; z: number }
    preferredRadius: number
    minimumDirections?: number
  },
): { length: number; poseAt(distance: number): { x: number; z: number; heading: number } } & {
  waypoints: readonly (readonly [number, number])[]
  /** 每个方向用的半径；没放航点的方向是 undefined。 */
  radii: readonly (number | undefined)[]
} {
  const DIRECTIONS = allowed.length
  const PREFERRED_RADIUS = options.preferredRadius
  const SEA_CENTRE = options.center
  // 只在放得下的方向上放航点。
  const directions = allowed.flatMap((radii, k) => (radii.length ? [k] : []))
  if (directions.length < (options.minimumDirections ?? 8))
    throw new Error('货轮环线：放得下货轮的方向太少')
  // 动态规划（首尾相接）：代价 = 离理想半径多远 + 相邻变化（按角度间隔折算）的平方。
  const cost = (radius: number) => Math.abs(radius - PREFERRED_RADIUS)
  const step = (from: number, to: number, gap: number) => ((to - from) / (4 * gap)) ** 2 * gap
  const gapOf = (a: number, b: number) => (b - a + DIRECTIONS) % DIRECTIONS || DIRECTIONS
  let best: { total: number; radii: number[] } | null = null
  for (const start of allowed[directions[0]!]!) {
    let layer = new Map<number, { total: number; radii: number[] }>([
      [start, { total: cost(start), radii: [start] }],
    ])
    for (let i = 1; i < directions.length; i++) {
      const gap = gapOf(directions[i - 1]!, directions[i]!)
      const next = new Map<number, { total: number; radii: number[] }>()
      for (const radius of allowed[directions[i]!]!) {
        let chosen: { total: number; radii: number[] } | null = null
        for (const [previous, path] of layer) {
          const total = path.total + cost(radius) + step(previous, radius, gap)
          if (!chosen || total < chosen.total) chosen = { total, radii: [...path.radii, radius] }
        }
        if (chosen) next.set(radius, chosen)
      }
      layer = next
    }
    const closing = gapOf(directions[directions.length - 1]!, directions[0]!)
    for (const [last, path] of layer) {
      const total = path.total + step(last, start, closing)
      if (!best || total < best.total) best = { total, radii: path.radii }
    }
  }
  const radii: (number | undefined)[] = Array.from({ length: DIRECTIONS }, () => undefined)
  directions.forEach((k, i) => (radii[k] = best!.radii[i]))
  const waypoints = directions.map((k, i): readonly [number, number] => {
    const angle = (k / DIRECTIONS) * Math.PI * 2
    const radius = best!.radii[i]!
    return [SEA_CENTRE.x + Math.cos(angle) * radius, SEA_CENTRE.z + Math.sin(angle) * radius]
  })
  const loop = createLoopRoute(waypoints, 2)
  return {
    waypoints,
    radii,
    length: loop.length,
    poseAt(distance) {
      const pose = loop.poseAt(distance, 1)
      return { x: pose.x, z: pose.z, heading: pose.heading }
    },
  }
}

/** Generate and validate a closed route. `fits` owns all map-specific clearance rules. */
export function deriveConstrainedLoopRoute(options: {
  center: { x: number; z: number }
  directions: number
  radii: readonly number[]
  preferredRadius: number
  fits: (pose: { x: number; z: number; heading: number }) => boolean
}) {
  const { center, directions, radii, preferredRadius, fits } = options
  const allowed = Array.from({ length: directions }, (_, k) => {
    const angle = (k / directions) * Math.PI * 2
    return radii.filter((radius) =>
      fits({
        x: center.x + Math.cos(angle) * radius,
        z: center.z + Math.sin(angle) * radius,
        heading: Math.atan2(-Math.sin(angle), Math.cos(angle)),
      }),
    )
  })
  for (let attempt = 0; attempt < 60; attempt++) {
    const route = buildLoopRoute(allowed, { center, preferredRadius })
    const bad = new Set<number>()
    for (let d = 0; d < route.length; d += 2) {
      const pose = route.poseAt(d)
      if (fits(pose)) continue
      const angle = Math.atan2(pose.z - center.z, pose.x - center.x)
      const k = Math.round(((((angle / (Math.PI * 2)) % 1) + 1) % 1) * directions) % directions
      for (const near of [k, (k + 1) % directions, (k + directions - 1) % directions])
        if (route.radii[near] !== undefined) bad.add(near)
    }
    if (!bad.size) return route
    for (const k of bad) allowed[k] = allowed[k]!.filter((radius) => radius !== route.radii[k])
    if (allowed.filter((r) => r.length > 0).length < directions * 0.6) break
  }
  throw new Error('货轮环线：找不到一圈都放得下货轮的路线')
}
