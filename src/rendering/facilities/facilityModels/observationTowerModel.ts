import * as THREE from 'three'

import { observationTowerHeightFraction } from '../motionProfiles'
import {
  addMesh,
  addQueueRailing,
  addRunningLight,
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
 * 观景塔 — a 4×4 ride whose deck rides up and down the mast on a
 * `vertical-bob`, with two `runningLights` groups that only brighten while
 * a visitor is actually aboard.
 *
 * Geometry is a verbatim move; `worldWidth` now comes from the build input
 * and `followTarget` is set explicitly (see the plan §0).
 */
/**
 * P3-direction observation tower: a layered shaft, a glazed observation
 * pod (deck + open-ended glass ring + frame rings) instead of a bare gold
 * disc, a top beacon, a base plaza, and queue railing. The beacon and
 * deck-ring lights double as the plan's "夜景轮廓光" — they only brighten
 * while the ride is running.
 */
export function createObservationTowerModel({
  worldWidth,
}: Pick<FacilityModelBuildInput, 'worldWidth'>): FacilityModelParts {
  const parts = createFacilityModelParts('Observation tower')
  const size = worldWidth
  const cream = createMaterial(parts, 0xe8e4d5)
  const creamDark = createMaterial(parts, 0xd0c9ae)
  const gold = createMaterial(parts, 0xe5b94f)
  const glass = createMaterial(parts, 0x8fc3d6)
  const steel = createMaterial(parts, 0x3f5b68)
  const plaza = createMaterial(parts, 0xdcd3bd)
  const mastHeight = size * 2.2

  addMesh(parts, new THREE.CylinderGeometry(size * 0.66, size * 0.66, 0.1, 16), plaza, 0, 0.05, 0)

  const segments = [
    { height: mastHeight * 0.34, rBottom: 0.7, rTop: 0.58, material: cream },
    { height: mastHeight * 0.34, rBottom: 0.58, rTop: 0.48, material: creamDark },
    { height: mastHeight * 0.32, rBottom: 0.48, rTop: 0.4, material: cream },
  ]
  let mastTop = 0
  for (const segment of segments) {
    addMesh(
      parts,
      new THREE.CylinderGeometry(segment.rTop, segment.rBottom, segment.height, 10),
      segment.material,
      0,
      mastTop + segment.height / 2,
      0,
    )
    mastTop += segment.height
  }

  addRunningLight(parts, new THREE.SphereGeometry(0.18, 10, 8), 0xfff0b0, 1.7, 0, mastTop + 0.22, 0)
  addMesh(parts, new THREE.ConeGeometry(0.22, 0.4, 8), steel, 0, mastTop + 0.5, 0)

  const deck = new THREE.Group()
  deck.name = 'Observation Tower Deck'
  parts.animatedRoot = deck
  // Explicit because the renderer's `??=` fallback only covers the inline
  // builders — see the plan §0. The camera followed the rising deck before
  // the migration, so it keeps following the same node.
  parts.followTarget = deck
  const minY = size * 0.55
  const maxY = size * 1.65
  parts.animation = {
    kind: 'vertical-bob',
    baseY: minY,
    travel: maxY - minY,
    heightFraction: observationTowerHeightFraction,
  }
  deck.position.y = minY
  parts.group.add(deck)

  addMesh(parts, new THREE.CylinderGeometry(2.1, 1.8, 0.5, 14), gold, 0, 0, 0, deck)
  addMesh(parts, new THREE.CylinderGeometry(2.05, 1.75, 0.9, 14, 1, true), glass, 0, 0.62, 0, deck)
  for (const y of [0.2, 1.05]) {
    addMesh(
      parts,
      new THREE.TorusGeometry(2.05, 0.05, 6, 14),
      steel,
      0,
      y,
      0,
      deck,
      new THREE.Euler(Math.PI / 2, 0, 0),
    )
  }
  for (let index = 0; index < 10; index += 1) {
    const angle = (index / 10) * Math.PI * 2
    addRunningLight(
      parts,
      new THREE.SphereGeometry(0.05, 6, 4),
      0xfff0b0,
      1,
      Math.cos(angle) * 2,
      1,
      Math.sin(angle) * 2,
      deck,
    )
  }

  const queue = createFeatureGroup(parts, 'Observation Tower Queue Railing')
  addQueueRailing(parts, 0, size * 0.62, size * 0.7, 0.6, steel, 4, queue)

  return parts
}

export const OBSERVATION_TOWER_FACILITY_MODELS: Record<string, FacilityModelBuilder> = {
  'observation-tower-low-poly': createObservationTowerModel,
}
