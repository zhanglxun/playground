import type { MeshKit } from '../meshKit'
import { FACTION_EMBLEMS, type Faction } from '../toyCatalog'

export const DARK = '#252c39'
export const GLASS = '#8cd8f4'
export const SILVER = '#c5cdd4'
export const GUNMETAL = '#414957'
export const TIRE = '#22252b'
export const LIGHT = '#fff0b3'
export const TAIL_LIGHT = '#e95043'
export const EYE_RED = '#ef5555'
export const EYE_BLUE = '#6ad4ff'
export const CHROME = '#dce2e8'

export type Profile2D = readonly (readonly [number, number])[]

/** Extrude a 2D side silhouette (z, y) symmetrically along X by `width`. */
export function sideProfile(kit: MeshKit, profile: Profile2D, width: number, color: string): void {
  kit.prism([0, 0, 0], profile, width, color, [0, -Math.PI / 2, 0])
}

/** Standard toy wheels resting on y = 0, centered at ±x and each z axle. */
export function toyWheels(
  kit: MeshKit,
  xs: readonly number[],
  zs: readonly number[],
  radius: number,
  width: number,
  hub: string,
): void {
  for (const x of xs) {
    const sign = Math.sign(x) || 1
    for (const z of zs) {
      kit.cylinder([x, radius, z], radius, radius, width, 10, TIRE, { axis: 'x', cap: TIRE, bottomCap: true })
      kit.cylinder([x + sign * (width / 2 + 0.003), radius, z], radius * 0.56, radius * 0.56, 0.008, 10, hub, {
        axis: 'x',
        cap: hub,
        bottomCap: true,
      })
      kit.cylinder([x + sign * (width / 2 + 0.008), radius, z], radius * 0.22, radius * 0.22, 0.006, 8, SILVER, {
        axis: 'x',
        cap: SILVER,
        bottomCap: true,
      })
    }
  }
}

/** Place a crisp faction emblem plate at `center`. */
export function chestEmblem(kit: MeshKit, faction: Faction, center: readonly [number, number, number]): void {
  kit.box(center, [0.055, 0.055, 0.015], FACTION_EMBLEMS[faction])
}

/** Standard eye color by faction (can be overridden for signature optics like Shockwave). */
export function factionEye(faction: Faction): string {
  return faction === 'autobot' ? GLASS : EYE_RED
}
