import type * as THREE from 'three'
import { islandHeight } from './coveGeometry'
import { COVE_CRUISE_ROUTE } from './coveCruise'
import {
  attachBoatNavigation,
  createBoatNavigation,
  getBoatNavigation,
  type BoatInput,
  type BoatNavigation,
  type BoatPose,
} from '../shared/boatNavigation'

/** 航行模型已提升到 `themes/shared/boatNavigation.ts`；这里只注入珊瑚秘湾的水域与航线。 */
export type CoveBoatPose = BoatPose
export type CoveBoatInput = BoatInput
export type CoveNavigation = BoatNavigation

/** 回巡游寻路的范围：珊瑚秘湾双岛之外的一圈海面。 */
export const COVE_SEARCH_RADIUS = 66

export function isCoveNavigable(x: number, z: number): boolean {
  if (!Number.isFinite(x + z) || Math.hypot(x, z) > COVE_SEARCH_RADIUS) return false
  // Hull clearance samples prevent the bow clipping a beach when its centre is wet.
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    if (islandHeight(x + Math.cos(a) * 1.05, z + Math.sin(a) * 1.05) > -0.12) return false
  }
  return true
}

export function createCoveNavigation(
  options: {
    isNavigable?: (x: number, z: number) => boolean
    initial?: Partial<CoveBoatPose>
  } = {},
): CoveNavigation {
  return createBoatNavigation({
    isNavigable: options.isNavigable ?? isCoveNavigable,
    initial: { x: 9.5, z: 14, heading: Math.PI / 2, speed: 0, ...options.initial },
    route: COVE_CRUISE_ROUTE,
    withinSearch: (x, z) => Math.hypot(x, z) < COVE_SEARCH_RADIUS,
    metricPrefix: 'cove',
  })
}

export function attachCoveNavigation(root: THREE.Object3D, navigation: CoveNavigation): void {
  attachBoatNavigation(root, navigation)
}
export function getCoveNavigation(root: THREE.Object3D): CoveNavigation | undefined {
  return getBoatNavigation(root)
}
