import * as THREE from 'three'

import {
  addMesh,
  createFacilityModelParts,
  createFeatureGroup,
  createMaterial,
} from './facilityModelCtx'
import type { FacilityModelBuilder, FacilityModelParts } from './facilityModelTypes'

/**
 * 环保垃圾桶 — a 1×1 public facility, and the smallest model in the park.
 *
 * Deliberately the first builder migrated out of `PlacedFacilityRenderer`
 * (see docs/planning/milestones/L2-设施模型注册表化-实施计划.md §5): it is the only one
 * that reads nothing from its `FacilityDefinition`, so it exercises the
 * registry lookup and the parts contract with nothing else in the way.
 *
 * Geometry is a verbatim move — every dimension, colour and offset is
 * unchanged from the inline version.
 */
export function createTrashBinModel(): FacilityModelParts {
  const parts = createFacilityModelParts('Trash bin')
  const green = createMaterial(parts, 0x3f9b68)
  const dark = createMaterial(parts, 0x254f46)
  const cream = createMaterial(parts, 0xfff6df)
  addMesh(parts, new THREE.CylinderGeometry(0.46, 0.4, 1.05, 8), green, 0, 0.55, 0)
  addMesh(parts, new THREE.CylinderGeometry(0.52, 0.52, 0.16, 8), dark, 0, 1.12, 0)
  const details = createFeatureGroup(parts, 'Trash bin face, slot and pedal')
  addMesh(parts, new THREE.BoxGeometry(0.34, 0.11, 0.08), dark, 0, 0.92, 0.49, details)
  for (const x of [-0.17, 0.17]) {
    addMesh(parts, new THREE.SphereGeometry(0.11, 8, 6), cream, x, 0.75, 0.46, details)
    addMesh(parts, new THREE.SphereGeometry(0.045, 6, 5), dark, x, 0.75, 0.55, details)
    addMesh(parts, new THREE.BoxGeometry(0.1, 0.26, 0.1), dark, x, 0.18, 0, details)
  }
  addMesh(parts, new THREE.BoxGeometry(0.38, 0.08, 0.25), green, 0, 0.1, 0.47, details)
  for (const x of [-0.48, 0.48]) {
    addMesh(
      parts,
      new THREE.TorusGeometry(0.14, 0.035, 6, 10, Math.PI),
      dark,
      x,
      0.88,
      0,
      details,
      new THREE.Euler(0, Math.PI / 2, 0),
    )
  }
  return parts
}

export const TRASH_BIN_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'trash-bin-low-poly': () => createTrashBinModel(),
}
