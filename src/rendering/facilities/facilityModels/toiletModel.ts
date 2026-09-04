import * as THREE from 'three'

import {
  addMesh,
  createFacilityModelParts,
  createFeatureGroup,
  createMaterial,
} from './facilityModelCtx'
import type {
  FacilityModelBuildInput,
  FacilityModelBuilder,
  FacilityModelParts,
} from './facilityModelTypes'

/**
 * 考拉洗手间 — a static 2×2 public facility, and the simplest of the eight
 * phase-two migrations (see docs/planning/milestones/L2-设施模型注册表化-实施计划.md §5):
 * no animation, no running lights, no shared kit helpers.
 *
 * Geometry is a verbatim move; the only change is reading `worldWidth` from
 * the build input instead of recomputing `footprint.width × grid.cellSize`.
 */
export function createToiletModel({
  worldWidth,
}: Pick<FacilityModelBuildInput, 'worldWidth'>): FacilityModelParts {
  const parts = createFacilityModelParts('Toilet')
  const size = worldWidth
  const blue = createMaterial(parts, 0x75b9d1)
  const cream = createMaterial(parts, 0xf7f1df)
  const dark = createMaterial(parts, 0x315a69)
  const koalaGrey = createMaterial(parts, 0x7c8587)
  addMesh(parts, new THREE.BoxGeometry(size * 0.82, 2.4, size * 0.72), blue, 0, 1.2, 0)
  addMesh(parts, new THREE.BoxGeometry(size * 0.92, 0.25, size * 0.82), cream, 0, 2.5, 0)
  const facade = createFeatureGroup(parts, 'Toilet koala face and cubicles')
  for (const x of [-size * 0.23, size * 0.23]) {
    addMesh(parts, new THREE.BoxGeometry(size * 0.28, 1.42, 0.1), dark, x, 0.8, size * 0.38, facade)
    addMesh(parts, new THREE.SphereGeometry(size * 0.1, 8, 6), cream, x, 1.85, size * 0.43, facade)
  }
  addMesh(parts, new THREE.SphereGeometry(size * 0.19, 10, 8), cream, 0, 2.2, size * 0.45, facade)
  addMesh(parts, new THREE.SphereGeometry(size * 0.07, 8, 6), dark, 0, 2.21, size * 0.58, facade)
  for (const x of [-size * 0.3, size * 0.3]) {
    addMesh(
      parts,
      new THREE.SphereGeometry(size * 0.14, 8, 6),
      koalaGrey,
      x,
      2.72,
      size * 0.02,
      facade,
    )
  }

  return parts
}

export const TOILET_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'toilet-koala-low-poly': createToiletModel,
}
