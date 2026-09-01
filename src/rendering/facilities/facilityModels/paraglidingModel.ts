import * as THREE from 'three'

import { WATER_RIDE_PATH_MARGIN } from '../motionProfiles'
import {
  addMesh,
  addQueueRailing,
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
 * 滑翔伞 — a 6×6 ride whose glider circles the pad on an `orbit-path`.
 *
 * Geometry is a verbatim move. Two changes: `worldWidth`/`worldDepth` come
 * from the build input, and `followTarget` is now set explicitly — the
 * renderer's `??=` fallback only covers the inline builders, so a migrated
 * ride that forgets it silently loses camera follow (see the plan §0).
 */
/**
 * M11 ride: a paraglider that loops around an elliptical flight path
 * above the footprint, reusing the water ride's `orbit-path` motion
 * (`waterRideBoatPose`/`WATER_RIDE_PATH_MARGIN`) with `baseY` raised well
 * above ground instead of new flight-path math — the ellipse-plus-heading
 * math is identical, only the altitude differs. A static launch platform
 * (rock outcrop + wooden deck + queue railing) sits on the entrance side
 * (+Z), matching the water ride dock convention. See
 * docs/planning/milestones/M11-热气球滑翔伞与仙人掌驿站.md §3.2.
 */
export function createParaglidingModel({
  worldWidth,
  worldDepth,
}: Pick<FacilityModelBuildInput, 'worldWidth' | 'worldDepth'>): FacilityModelParts {
  const parts = createFacilityModelParts('Paragliding')
  const width = worldWidth
  const depth = worldDepth
  const rock = createMaterial(parts, 0x8a7a63)
  const deckWood = createMaterial(parts, 0xb5854a)
  const rail = createMaterial(parts, 0x3f5b68)
  const canopyA = createMaterial(parts, 0x5c9e5a)
  const canopyB = createMaterial(parts, 0xdfe7ee)
  const harness = createMaterial(parts, 0x6b503a)
  const lines = createMaterial(parts, 0xd9d2c1)

  const semiAxisX = width * 0.58
  const semiAxisZ = depth * 0.58
  const platformZ = semiAxisZ * WATER_RIDE_PATH_MARGIN + 0.6

  addMesh(parts, new THREE.CylinderGeometry(1.6, 2.1, 1.4, 8), rock, 0, 0.7, platformZ)
  const deck = createFeatureGroup(parts, 'Paragliding Launch Deck')
  addMesh(parts, new THREE.BoxGeometry(2.6, 0.16, 1.8), deckWood, 0, 1.46, platformZ, deck)
  addQueueRailing(parts, 0, platformZ + 1, 2.4, 0.55, rail, 4, deck, 1.5)

  const glider = new THREE.Group()
  glider.name = 'Paragliding Glider'
  parts.animatedRoot = glider
  // Equivalence with the pre-migration `animatedRoot ?? …` fallback in
  // `getFollowWorldPosition`: the camera followed the animated root, so it
  // keeps following the same node. See the plan's §2.3.
  parts.followTarget = glider
  parts.animation = {
    kind: 'orbit-path',
    semiAxisX,
    semiAxisZ,
    baseY: Math.max(width, depth) * 0.62,
  }
  parts.group.add(glider)

  // Wing-shaped canopy: a shallow arc of alternating-colour segments
  // instead of one flat rectangle. Sized to clear a visitor figure
  // (~1.34 world units tall, see VisitorRenderer.ts) by several times
  // over — this is meant to read as a prominent flying landmark, not a
  // bird-sized silhouette.
  const canopySpan = 5.6
  const segmentCount = 8
  for (let index = 0; index < segmentCount; index += 1) {
    const t = (index / (segmentCount - 1)) * 2 - 1
    const segX = t * (canopySpan / 2)
    const arcDrop = (1 - t * t) * 0.5
    addMesh(
      parts,
      new THREE.BoxGeometry(canopySpan / segmentCount + 0.08, 0.12, 1.4),
      index % 2 === 0 ? canopyA : canopyB,
      segX,
      2.0 + arcDrop,
      0,
      glider,
      new THREE.Euler(-0.12, 0, 0),
    )
  }

  for (const x of [-1.9, -1.1, -0.35, 0.35, 1.1, 1.9]) {
    addMesh(parts, new THREE.CylinderGeometry(0.022, 0.022, 1.9, 4), lines, x, 1.15, 0, glider)
  }
  addMesh(parts, new THREE.BoxGeometry(0.64, 0.2, 0.85), harness, 0, 0.16, 0, glider)
  addMesh(parts, new THREE.SphereGeometry(0.26, 8, 6), harness, 0, 0.5, -0.16, glider)

  return parts
}

export const PARAGLIDING_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'paragliding-low-poly': createParaglidingModel,
}
