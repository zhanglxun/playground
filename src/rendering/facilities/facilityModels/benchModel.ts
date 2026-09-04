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
 * 彩色长椅 — a static 2×1 public facility.
 *
 * The second builder migrated (see
 * docs/planning/milestones/L2-设施模型注册表化-实施计划.md §5), chosen for the one thing
 * the trash bin didn't exercise: sizing from the reserved world-space
 * footprint rather than fixed numbers. Geometry is a verbatim move; the only
 * change is reading `worldWidth`/`worldDepth` from the build input instead
 * of recomputing `footprint × grid.cellSize` inside the builder.
 */
export function createBenchModel({
  worldWidth,
  worldDepth,
}: Pick<FacilityModelBuildInput, 'worldWidth' | 'worldDepth'>): FacilityModelParts {
  const parts = createFacilityModelParts('Bench')
  const width = worldWidth
  const depth = worldDepth
  const wood = createMaterial(parts, 0xf1a457)
  const steel = createMaterial(parts, 0x426b78)
  const accent = createMaterial(parts, 0xf7d36d)
  const seatWidth = width * 0.78
  const details = createFeatureGroup(parts, 'Bench slats and armrests')

  for (const z of [-0.18, -0.06, 0.06, 0.18]) {
    addMesh(parts, new THREE.BoxGeometry(seatWidth, 0.1, depth * 0.095), wood, 0, 0.66, z, details)
  }
  for (const y of [0.98, 1.19, 1.4]) {
    addMesh(
      parts,
      new THREE.BoxGeometry(seatWidth, 0.13, 0.12),
      wood,
      0,
      y,
      depth * 0.23,
      details,
      new THREE.Euler(-0.12, 0, 0),
    )
  }
  for (const x of [-seatWidth * 0.36, seatWidth * 0.36]) {
    addMesh(parts, new THREE.BoxGeometry(0.16, 0.62, 0.18), steel, x, 0.31, 0, details)
    addMesh(parts, new THREE.BoxGeometry(0.12, 0.5, 0.12), steel, x, 0.98, 0.02, details)
    addMesh(parts, new THREE.BoxGeometry(0.32, 0.1, 0.12), accent, x, 1.22, 0.02, details)
  }
  addMesh(parts, new THREE.BoxGeometry(seatWidth * 0.72, 0.1, 0.1), steel, 0, 0.32, 0, details)
  return parts
}

export const BENCH_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'bench-colorful-low-poly': createBenchModel,
}
