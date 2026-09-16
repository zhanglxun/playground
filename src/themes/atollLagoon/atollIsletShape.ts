/** Local XZ silhouettes in world units. Shapes share their coast with terrain protection,
 * shore effects and asset grounding; placements stay in atollLagoonLandmarks.ts. */
export const ATOLL_ISLET_SHAPES = {
  // Existing rendered land came from 79/71/61 protected cells × 4 world².
  // In particular the old north circle was clipped by the deep-sea boundary.
  'atoll-islet-north': { baselineArea: 316, aspect: 1.6, phase: 0.4, height: 2.7 },
  'atoll-islet-east': { baselineArea: 284, aspect: 0.75, phase: 1.7, height: 1.8 },
  'atoll-islet-southwest': { baselineArea: 244, aspect: 1.1, phase: 3.3, height: 2.35 },
} as const

export type AtollIsletId = keyof typeof ATOLL_ISLET_SHAPES
export const ISLET_AREA_MULTIPLIER = 1.15

function shapeRadius(id: AtollIsletId, angle: number): number {
  const shape = ATOLL_ISLET_SHAPES[id]
  const ellipse = 1 / Math.hypot(Math.cos(angle) / shape.aspect, Math.sin(angle) * shape.aspect)
  return (
    ellipse *
    (1 + 0.1 * Math.sin(3 * angle + shape.phase) + 0.045 * Math.cos(5 * angle - shape.phase))
  )
}

// Normalize the polar-area integral, so +15% refers to AREA, not radius.
const areaNormalization = Object.fromEntries(
  Object.keys(ATOLL_ISLET_SHAPES).map((key) => {
    const id = key as AtollIsletId
    let sum = 0
    for (let i = 0; i < 1024; i++) sum += shapeRadius(id, (i / 1024) * Math.PI * 2) ** 2
    return [id, Math.sqrt(1024 / sum)]
  }),
) as Record<AtollIsletId, number>

export function isletRadiusAt(id: string, angle: number): number {
  const key = id as AtollIsletId
  const shape = ATOLL_ISLET_SHAPES[key]
  if (!shape) throw new Error(`Unknown atoll islet: ${id}`)
  return (
    Math.sqrt((shape.baselineArea * ISLET_AREA_MULTIPLIER) / Math.PI) *
    areaNormalization[key] *
    shapeRadius(key, angle)
  )
}

/** Signed distance approximation: negative inland, positive offshore. */
export function isletCoastDistance(id: string, localX: number, localZ: number): number {
  return Math.hypot(localX, localZ) - isletRadiusAt(id, Math.atan2(localZ, localX))
}

/** Relative to water level: one smooth profile, never a stack of concentric plates. */
export function isletHeightAt(id: string, localX: number, localZ: number): number {
  const shape = ATOLL_ISLET_SHAPES[id as AtollIsletId]
  const radius = isletRadiusAt(id, Math.atan2(localZ, localX))
  const t = Math.hypot(localX, localZ) / radius
  if (t >= 1) return -Math.min(4, (t - 1) * 5)
  const rise = Math.min(1, (1 - t) / 0.58)
  const smooth = rise * rise * (3 - 2 * rise)
  const relief = 0.9 + 0.1 * Math.sin(localX * 0.25 + shape.phase) * Math.cos(localZ * 0.22)
  return shape.height * smooth * relief
}
