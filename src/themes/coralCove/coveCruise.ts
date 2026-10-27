import { COVE_ISLANDS } from './coveGeometry'
import { findRouteJoin } from '../shared/boatNavigation'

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
  return findRouteJoin(start, COVE_CRUISE_ROUTE, navigable, (x, z) => Math.hypot(x, z) < 66)
}
